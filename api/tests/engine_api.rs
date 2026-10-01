#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Engine routes: token authentication, the queue (claim, heartbeat, navigation slots, complete, fail,
//! lease reaping) and the engine role's privileges. Tokens are minted with a real Ed25519 key, the
//! same format the Python engine produces (see `interop_vector_from_the_engine_verifies`).
mod common;

use actevidence_api::{
    config::TurnstileMode,
    engine_auth::{self, Expected, Rejection, Scope},
};
use axum::{body::Body, http::Request, http::StatusCode};
use base64::{
    Engine as _, engine::general_purpose::STANDARD, engine::general_purpose::URL_SAFE_NO_PAD,
};
use common::*;
use pasetors::{
    keys::{AsymmetricKeyPair, Generate},
    version4::{PublicToken, V4},
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

/// A 1x1 PNG.
const PNG: &[u8] = &[
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
    0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
    0x42, 0x60, 0x82,
];

struct Eng {
    kp: AsymmetricKeyPair<V4>,
    id: Uuid,
}

impl Eng {
    fn token_at(
        &self,
        scope: &str,
        method: &str,
        path: &str,
        now: OffsetDateTime,
        lifetime: i64,
    ) -> String {
        let iso = |t: OffsetDateTime| t.format(&Rfc3339).unwrap();
        let claims = json!({
            "iss": "actevidence-engine", "aud": ENGINE_AUDIENCE, "iat": iso(now), "nbf": iso(now),
            "exp": iso(now + Duration::seconds(lifetime)), "jti": URL_SAFE_NO_PAD.encode(Uuid::new_v4().as_bytes()),
            "scope": scope, "htm": method, "htu": path,
        });
        let footer = json!({ "kid": self.id }).to_string();
        PublicToken::sign(
            &self.kp.secret,
            claims.to_string().as_bytes(),
            Some(footer.as_bytes()),
            None,
        )
        .unwrap()
    }

    fn token(&self, scope: &str, path: &str) -> String {
        self.token_at(scope, "POST", path, OffsetDateTime::now_utc(), 60)
    }
}

fn scope_for(path: &str) -> &'static str {
    if path.ends_with("/claim") {
        "jobs:claim"
    } else if path.ends_with("/heartbeat") {
        "jobs:heartbeat"
    } else if path.ends_with("/complete") {
        "jobs:complete"
    } else {
        "jobs:fail"
    }
}

fn engine_req(token: &str, path: &str, body: &Value) -> Request<Body> {
    Request::post(path)
        .header("authorization", format!("Bearer {token}"))
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap()
}

async fn call(t: &TestApp, eng: &Eng, path: &str, body: Value) -> Response {
    send(
        &t.public,
        engine_req(&eng.token(scope_for(path), path), path, &body),
    )
    .await
}

async fn register(t: &TestApp) -> Eng {
    let kp = AsymmetricKeyPair::<V4>::generate().unwrap();
    let res = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/engine-credentials",
            Some(json!({ "label": "laptop", "publicKey": format!("k4.public.{}", URL_SAFE_NO_PAD.encode(kp.public.as_bytes())) })),
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED, "{:?}", res.body);
    Eng {
        id: res.body["id"].as_str().unwrap().parse().unwrap(),
        kp,
    }
}

/// A scan request for `host`, approved by staff (which creates its job). Returns the request id.
async fn approved(t: &TestApp, host: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash)
         VALUES ($1, $2, $3, 'r@example.com', now(), $4)",
    )
    .bind(id)
    .bind(format!("https://{host}/"))
    .bind(host)
    .bind(Sha256::digest(id.as_bytes()).to_vec())
    .execute(&t.admin)
    .await
    .unwrap();
    let res = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/scan-requests/{id}/decision"),
            Some(json!({ "decision": "approve" })),
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::NO_CONTENT);
    id
}

async fn claim(t: &TestApp, eng: &Eng, worker: &str) -> Response {
    call(
        t,
        eng,
        "/v1/engine/jobs/claim",
        json!({ "workerId": worker }),
    )
    .await
}

fn job_id(res: &Response) -> String {
    res.body["jobId"].as_str().unwrap().to_owned()
}

async fn scalar_text(t: &TestApp, sql: &'static str, id: &str) -> String {
    sqlx::query_scalar::<_, String>(sql)
        .bind(id.parse::<Uuid>().unwrap())
        .fetch_one(&t.admin)
        .await
        .unwrap()
}

fn complete_body(worker: &str) -> Value {
    json!({
        "workerId": worker,
        "engineVersion": "actevidence-engine 0.1.0",
        "outcome": "ok",
        "findings": [{
            "controlId": "trn_01", "aiLikely": "yes", "disclosure": "absent", "obviousAi": false, "confidence": 8,
            "widgetVendor": "intercom",
            "findingSentence": "The chat assistant on example.com greets visitors with 'Hi, I'm [name]!' and does not say it is an AI.",
            "disclosurePhrase": "", "greetingRedacted": "Hi, I'm [name]!", "nameDetection": "masked"
        }],
        "evidence": [
            { "kind": "screenshot", "finding": 0, "contentType": "image/png", "masked": true,
              "content": STANDARD.encode(PNG), "sha256": hex::encode(Sha256::digest(PNG)) },
            { "kind": "page_url", "finding": 0, "metadata": { "url": "https://example.com/" } },
            { "kind": "signals", "finding": 0, "metadata": { "vendor_signals": { "intercom": ["script widget.intercom.io"] } } }
        ]
    })
}

// ---- tokens ----------------------------------------------------------------------------------

#[test]
fn interop_vector_from_the_engine_verifies() {
    let v: Value =
        serde_json::from_str(include_str!("../../shared/engine-token-vector.json")).unwrap();
    let key = engine_auth::parse_public_key(v["public_key"].as_str().unwrap()).unwrap();
    let now = OffsetDateTime::parse(v["now"].as_str().unwrap(), &Rfc3339).unwrap();
    let token = v["token"].as_str().unwrap();
    let expected = Expected {
        audience: "api.actevidence.tech",
        scope: Scope::Claim,
        method: "POST",
        path: "/v1/engine/jobs/claim",
    };
    let scopes = vec!["jobs:claim".to_owned()];
    let ok =
        engine_auth::verify(token, &key, &scopes, &expected, now + Duration::seconds(1)).unwrap();
    assert_eq!(
        ok.credential_id.to_string(),
        v["credential_id"].as_str().unwrap()
    );
    assert_eq!(ok.jti, [0u8; 16]);
    assert_eq!(
        engine_auth::verify(token, &key, &scopes, &expected, now + Duration::seconds(60)).err(),
        Some(Rejection::Expired)
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn engine_requests_need_a_valid_token(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    let path = "/v1/engine/jobs/claim";
    let body = json!({ "workerId": "w1" });

    let none = send(
        &t.public,
        Request::post(path)
            .header("content-type", "application/json")
            .body(Body::from(body.to_string()))
            .unwrap(),
    )
    .await;
    assert_eq!(none.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        send(&t.public, engine_req("not-a-token", path, &body))
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );

    let token = eng.token("jobs:claim", path);
    assert_eq!(
        send(&t.public, engine_req(&token, path, &body))
            .await
            .status,
        StatusCode::NO_CONTENT
    );
    // Replay of the same token.
    assert_eq!(
        send(&t.public, engine_req(&token, path, &body))
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    // Wrong scope, wrong path binding, wrong method binding, too long a lifetime.
    for token in [
        eng.token("jobs:heartbeat", path),
        eng.token("jobs:claim", "/v1/engine/jobs/other"),
        eng.token_at("jobs:claim", "GET", path, OffsetDateTime::now_utc(), 60),
        eng.token_at("jobs:claim", "POST", path, OffsetDateTime::now_utc(), 3600),
        eng.token_at(
            "jobs:claim",
            "POST",
            path,
            OffsetDateTime::now_utc() - Duration::seconds(120),
            60,
        ),
    ] {
        assert_eq!(
            send(&t.public, engine_req(&token, path, &body))
                .await
                .status,
            StatusCode::UNAUTHORIZED
        );
    }
    // A key nobody registered, using a registered credential id.
    let impostor = Eng {
        kp: AsymmetricKeyPair::<V4>::generate().unwrap(),
        id: eng.id,
    };
    assert_eq!(
        claim(&t, &impostor, "w1").await.status,
        StatusCode::UNAUTHORIZED
    );
    // An unknown credential id.
    let unknown = Eng {
        kp: AsymmetricKeyPair::<V4>::generate().unwrap(),
        id: Uuid::now_v7(),
    };
    assert_eq!(
        claim(&t, &unknown, "w1").await.status,
        StatusCode::UNAUTHORIZED
    );

    // Expired, then revoked credentials stop working on the next request.
    sqlx::query(
        "UPDATE app.engine_credentials SET not_after = now() - interval '1 second' WHERE id = $1",
    )
    .bind(eng.id)
    .execute(&t.admin)
    .await
    .unwrap();
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::UNAUTHORIZED);
    sqlx::query(
        "UPDATE app.engine_credentials SET not_after = now() + interval '1 day' WHERE id = $1",
    )
    .bind(eng.id)
    .execute(&t.admin)
    .await
    .unwrap();
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::NO_CONTENT);
    let revoke = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/engine-credentials/{}/revoke", eng.id),
            None,
        ),
    )
    .await;
    assert_eq!(revoke.status, StatusCode::NO_CONTENT);
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::UNAUTHORIZED);

    // Engine routes are not on the staff listener, and an engine token is not a staff token.
    assert_eq!(
        send(
            &t.staff,
            engine_req(&eng.token("jobs:claim", path), path, &body)
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );
    let as_staff = send(
        &t.staff,
        Request::get("/staff/v1/leads")
            .header(
                "authorization",
                format!("Bearer {}", eng.token("jobs:claim", path)),
            )
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(as_staff.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn a_credential_limited_to_some_scopes_cannot_use_the_others(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    sqlx::query("UPDATE app.engine_credentials SET scopes = ARRAY['jobs:heartbeat'] WHERE id = $1")
        .bind(eng.id)
        .execute(&t.admin)
        .await
        .unwrap();
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::UNAUTHORIZED);
}

// ---- queue ------------------------------------------------------------------------------------

#[sqlx::test(migrations = "../db/migrations")]
async fn only_approved_jobs_are_claimed_and_one_host_at_a_time(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    // Pending approval: no job exists, so nothing can be claimed.
    let s = aged_session();
    let pending = send(&t.public, post_json("/v1/scan-requests", &json!({ "url": "example.com", "email": "a@example.com", "consent": true, "dwellToken": s.dwell_token }), &s.csrf_token, "203.0.113.9")).await;
    assert_eq!(pending.status, StatusCode::CREATED);
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::NO_CONTENT);

    let first = approved(&t, "shop.example").await;
    let _second_same_host = approved(&t, "shop.example").await;
    let other = approved(&t, "other.example").await;

    let a = claim(&t, &eng, "w1").await;
    assert_eq!(a.status, StatusCode::OK);
    assert_eq!(a.body["scanRequestId"], first.to_string());
    assert_eq!(
        (a.body["targetHost"].as_str(), a.body["attempt"].as_i64()),
        (Some("shop.example"), Some(1))
    );
    // The second job for shop.example waits: that host is being scanned.
    let b = claim(&t, &eng, "w2").await;
    assert_eq!(b.body["scanRequestId"], other.to_string());
    assert_eq!(claim(&t, &eng, "w3").await.status, StatusCode::NO_CONTENT);

    let status =
        sqlx::query_scalar::<_, String>("SELECT status FROM app.scan_requests WHERE id = $1")
            .bind(first)
            .fetch_one(&t.admin)
            .await
            .unwrap();
    assert_eq!(status, "running");
    let audits: i64 = sqlx::query_scalar("SELECT count(*) FROM app.audit_log WHERE action = 'scan_job.claimed' AND actor_type = 'engine'").fetch_one(&t.admin).await.unwrap();
    assert_eq!(audits, 2);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn leases_belong_to_one_worker(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    let other = register(&t).await;
    approved(&t, "shop.example").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    let hb = format!("/v1/engine/jobs/{job}/heartbeat");

    let ok = call(&t, &eng, &hb, json!({ "workerId": "w1" })).await;
    assert_eq!(
        (
            ok.status,
            ok.body["navigation"].as_str(),
            ok.body["cancelled"].as_bool()
        ),
        (StatusCode::OK, Some("not_requested"), Some(false))
    );
    // Another worker on the same credential, and another credential: neither can touch the job.
    for (e, w) in [(&eng, "w2"), (&other, "w1")] {
        assert_eq!(
            call(&t, e, &hb, json!({ "workerId": w })).await.status,
            StatusCode::CONFLICT
        );
        assert_eq!(
            call(
                &t,
                e,
                &format!("/v1/engine/jobs/{job}/complete"),
                complete_body(w)
            )
            .await
            .status,
            StatusCode::CONFLICT
        );
        assert_eq!(
            call(
                &t,
                e,
                &format!("/v1/engine/jobs/{job}/fail"),
                json!({ "workerId": w, "errorCode": "timeout", "retryable": true })
            )
            .await
            .status,
            StatusCode::CONFLICT
        );
    }
    assert_eq!(
        call(&t, &eng, &hb, json!({ "workerId": "bad id!" }))
            .await
            .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn navigation_slots_are_shared_by_every_worker(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    approved(&t, "shop.example").await;
    approved(&t, "www.shop.example").await; // a different host string, the same site
    let j1 = job_id(&claim(&t, &eng, "w1").await);
    let j2 = job_id(&claim(&t, &eng, "w2").await);
    let nav = |job: &str, w: &str| {
        let (path, body) = (
            format!("/v1/engine/jobs/{job}/heartbeat"),
            json!({ "workerId": w, "navigation": true }),
        );
        let (t, eng) = (&t, &eng);
        async move { call(t, eng, &path, body).await }
    };
    assert_eq!(nav(&j1, "w1").await.body["navigation"], "granted");
    // The other worker, on the same site within the second, must wait.
    let wait = nav(&j2, "w2").await;
    assert_eq!(wait.body["navigation"], "wait");
    let ms = wait.body["retryAfterMs"].as_i64().unwrap();
    assert!((1..=1000).contains(&ms), "{ms}");
    assert_eq!(nav(&j1, "w1").await.body["navigation"], "wait");
    tokio::time::sleep(std::time::Duration::from_millis(1100)).await;
    assert_eq!(nav(&j2, "w2").await.body["navigation"], "granted");
    // Slots are only for the caller's own job.
    assert_eq!(nav(&j1, "w2").await.status, StatusCode::CONFLICT);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn complete_stores_findings_for_human_review(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    let request = approved(&t, "example.com").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    let path = format!("/v1/engine/jobs/{job}/complete");

    let res = call(&t, &eng, &path, complete_body("w1")).await;
    assert_eq!(
        (res.status, res.body["findings"].as_i64()),
        (StatusCode::OK, Some(1)),
        "{:?}",
        res.body
    );
    let f = sqlx::query_as::<_, (String, String, String, String)>(
        "SELECT review_status, greeting_redacted, name_detection, engine_version FROM app.findings WHERE scan_job_id = $1",
    )
    .bind(job.parse::<Uuid>().unwrap()).fetch_one(&t.admin).await.unwrap();
    assert_eq!(
        f,
        (
            "pending_review".into(),
            "Hi, I'm [name]!".into(),
            "masked".into(),
            "actevidence-engine 0.1.0".into()
        )
    );
    let ev = sqlx::query_as::<_, (String, Vec<u8>, bool, Option<Vec<u8>>)>(
        "SELECT kind, sha256, masked, content FROM app.evidence WHERE scan_job_id = $1 ORDER BY kind",
    )
    .bind(job.parse::<Uuid>().unwrap()).fetch_all(&t.admin).await.unwrap();
    assert_eq!(
        ev.iter().map(|e| e.0.as_str()).collect::<Vec<_>>(),
        ["page_url", "screenshot", "signals"]
    );
    let shot = &ev[1];
    assert_eq!(
        (shot.1.as_slice(), shot.2, shot.3.as_deref()),
        (Sha256::digest(PNG).as_slice(), true, Some(PNG))
    );
    assert_eq!(
        scalar_text(
            &t,
            "SELECT status FROM app.scan_requests WHERE id = $1",
            &request.to_string()
        )
        .await,
        "in_review"
    );
    assert_eq!(
        scalar_text(&t, "SELECT status FROM app.scan_jobs WHERE id = $1", &job).await,
        "succeeded"
    );

    // The review gate is unchanged: the finding waits in the staff queue; nothing was released.
    let queue = send(&t.staff, staff_req("GET", "/staff/v1/review-queue", None)).await;
    assert_eq!(queue.body[0]["greetingRedacted"], "Hi, I'm [name]!");
    let reports: i64 = sqlx::query_scalar("SELECT count(*) FROM app.reports")
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(reports, 0);
    // A completed job cannot be completed again.
    assert_eq!(
        call(&t, &eng, &path, complete_body("w1")).await.status,
        StatusCode::CONFLICT
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn completions_are_validated(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    approved(&t, "example.com").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    let path = format!("/v1/engine/jobs/{job}/complete");
    let with = |f: &dyn Fn(&mut Value)| {
        let mut b = complete_body("w1");
        f(&mut b);
        b
    };
    let cases: Vec<(&str, Value)> = vec![
        (
            "unmasked screenshot",
            with(&|b| b["evidence"][0]["masked"] = json!(false)),
        ),
        (
            "sha256 mismatch",
            with(&|b| b["evidence"][0]["sha256"] = json!(hex::encode([0u8; 32]))),
        ),
        (
            "not a PNG",
            with(&|b| {
                b["evidence"][0]["content"] = json!(STANDARD.encode(b"GIF89a"));
                b["evidence"][0]["sha256"] = json!(hex::encode(Sha256::digest(b"GIF89a")));
            }),
        ),
        (
            "absent without screenshot",
            with(&|b| {
                b["evidence"].as_array_mut().unwrap().remove(0);
            }),
        ),
        (
            "legal conclusion",
            with(&|b| {
                b["findings"][0]["findingSentence"] =
                    json!("The assistant on example.com violates Article 50.")
            }),
        ),
        (
            "sentence without absent",
            with(&|b| b["findings"][0]["disclosure"] = json!("present")),
        ),
        (
            "unknown enum",
            with(&|b| b["findings"][0]["nameDetection"] = json!("ignored")),
        ),
        (
            "unknown field",
            with(&|b| b["findings"][0]["reviewStatus"] = json!("approved")),
        ),
        (
            "robots-blocked with findings",
            with(&|b| b["outcome"] = json!("blocked_by_robots")),
        ),
        (
            "evidence for a missing finding",
            with(&|b| b["evidence"][1]["finding"] = json!(3)),
        ),
        (
            "page url scheme",
            with(&|b| b["evidence"][1]["metadata"] = json!({ "url": "file:///etc/passwd" })),
        ),
        (
            "more than five findings",
            with(&|b| {
                // Otherwise valid: each extra finding has its own screenshot (8 evidence items, under 10).
                let f = b["findings"][0].clone();
                b["findings"] = json!(vec![f; 6]);
                for i in 1..6 {
                    let mut shot = b["evidence"][0].clone();
                    shot["finding"] = json!(i);
                    b["evidence"].as_array_mut().unwrap().push(shot);
                }
            }),
        ),
        (
            "more than ten evidence items",
            with(&|b| {
                let e = b["evidence"][0].clone();
                b["evidence"] = json!(vec![e; 11]);
            }),
        ),
        (
            "control characters",
            with(&|b| b["findings"][0]["greetingRedacted"] = json!("Hi\u{0007}")),
        ),
    ];
    for (name, body) in cases {
        let res = call(&t, &eng, &path, body).await;
        assert_eq!(res.status, StatusCode::UNPROCESSABLE_ENTITY, "{name}");
    }
    let huge =
        with(&|b| b["evidence"][2]["metadata"] = json!({ "x": "y".repeat(4 * 1024 * 1024) }));
    assert_eq!(
        call(&t, &eng, &path, huge).await.status,
        StatusCode::PAYLOAD_TOO_LARGE
    );
    // Every refusal left the job running and wrote nothing.
    assert_eq!(
        scalar_text(&t, "SELECT status FROM app.scan_jobs WHERE id = $1", &job).await,
        "running"
    );
    let n: i64 = sqlx::query_scalar("SELECT count(*) FROM app.findings")
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(n, 0);
    // A robots-blocked scan completes with evidence and no findings.
    let blocked = json!({ "workerId": "w1", "engineVersion": "e", "outcome": "blocked_by_robots", "findings": [],
                          "evidence": [{ "kind": "signals", "finding": null, "metadata": { "robots": "disallowed by robots.txt" } }] });
    let res = call(&t, &eng, &path, blocked).await;
    assert_eq!(
        (res.status, res.body["findings"].as_i64()),
        (StatusCode::OK, Some(0))
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn failures_retry_with_backoff_then_stop(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    let request = approved(&t, "example.com").await;
    for attempt in 1..=3 {
        let res = claim(&t, &eng, "w1").await;
        assert_eq!(res.body["attempt"].as_i64(), Some(attempt));
        let job = job_id(&res);
        let fail = call(
            &t,
            &eng,
            &format!("/v1/engine/jobs/{job}/fail"),
            json!({ "workerId": "w1", "errorCode": "timeout", "retryable": true }),
        )
        .await;
        let expected = if attempt < 3 { "queued" } else { "failed" };
        assert_eq!(fail.body["status"], expected);
        if attempt < 3 {
            // Backoff: not claimable until run_after.
            assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::NO_CONTENT);
            assert_eq!(
                scalar_text(
                    &t,
                    "SELECT status FROM app.scan_requests WHERE id = $1",
                    &request.to_string()
                )
                .await,
                "queued"
            );
            sqlx::query("UPDATE app.scan_jobs SET run_after = now()")
                .execute(&t.admin)
                .await
                .unwrap();
        }
    }
    // Failed for good: staff see the request in review; nothing goes to the requester.
    assert_eq!(
        scalar_text(
            &t,
            "SELECT status FROM app.scan_requests WHERE id = $1",
            &request.to_string()
        )
        .await,
        "in_review"
    );
    assert_eq!(claim(&t, &eng, "w1").await.status, StatusCode::NO_CONTENT);

    approved(&t, "other.example").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    let res = call(
        &t,
        &eng,
        &format!("/v1/engine/jobs/{job}/fail"),
        json!({ "workerId": "w1", "errorCode": "redirected_off_site", "retryable": false }),
    )
    .await;
    assert_eq!(res.body["status"], "failed");
    let bad = call(
        &t,
        &eng,
        &format!("/v1/engine/jobs/{job}/fail"),
        json!({ "workerId": "w1", "errorCode": "Free text from the page", "retryable": false }),
    )
    .await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn expired_leases_are_reaped(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    approved(&t, "example.com").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    sqlx::query("UPDATE app.scan_jobs SET lease_expires_at = now() - interval '1 second'")
        .execute(&t.admin)
        .await
        .unwrap();
    // The next claim reaps it: back in the queue, with backoff, so not claimable right away.
    assert_eq!(claim(&t, &eng, "w2").await.status, StatusCode::NO_CONTENT);
    assert_eq!(
        scalar_text(&t, "SELECT status FROM app.scan_jobs WHERE id = $1", &job).await,
        "queued"
    );
    assert_eq!(
        scalar_text(
            &t,
            "SELECT error_code FROM app.scan_jobs WHERE id = $1",
            &job
        )
        .await,
        "lease_expired"
    );
    // The worker that lost the lease can no longer report on it.
    assert_eq!(
        call(
            &t,
            &eng,
            &format!("/v1/engine/jobs/{job}/heartbeat"),
            json!({ "workerId": "w1" })
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
    assert_eq!(
        call(
            &t,
            &eng,
            &format!("/v1/engine/jobs/{job}/complete"),
            complete_body("w1")
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
}

// ---- privileges ---------------------------------------------------------------------------

async fn denied(db: &sqlx::PgPool, sql: &'static str) -> bool {
    match sqlx::query(sql).execute(db).await {
        Err(sqlx::Error::Database(e)) => e.code().as_deref() == Some("42501"),
        _ => false,
    }
}

#[sqlx::test(migrations = "../db/migrations")]
async fn the_engine_role_can_only_run_the_queue_functions(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let db = &t.state.engine_db;
    for sql in [
        "SELECT * FROM app.leads",
        "SELECT * FROM app.scan_requests",
        "SELECT * FROM app.scan_jobs",
        "SELECT * FROM app.findings",
        "SELECT * FROM app.evidence",
        "SELECT * FROM app.reports",
        "SELECT * FROM app.engine_credentials",
        "SELECT * FROM app.audit_log",
        "INSERT INTO app.findings (id) VALUES (gen_random_uuid())",
        "UPDATE app.scan_jobs SET status = 'queued'",
        "SELECT app.purge_expired(now())",
        "SELECT app.reap_scan_jobs()",
        "SELECT app.consume_rate_limit('x', '\\x00', 1, 1)",
    ] {
        assert!(denied(db, sql).await, "engine role must not run: {sql}");
    }
    // And the form's role cannot run the queue.
    assert!(
        denied(
            &t.state.public_db,
            "SELECT * FROM app.claim_scan_job('00000000-0000-0000-0000-000000000000:w', 60)"
        )
        .await
    );
    assert!(
        denied(
            &t.state.staff_db,
            "SELECT * FROM app.claim_scan_job('00000000-0000-0000-0000-000000000000:w', 60)"
        )
        .await
    );
}

// ---- staff: credentials and review order -------------------------------------------------------

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_register_list_and_revoke_engine_credentials(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let kp = AsymmetricKeyPair::<V4>::generate().unwrap();
    let key = format!("k4.public.{}", URL_SAFE_NO_PAD.encode(kp.public.as_bytes()));
    for bad in [
        json!({ "label": "x", "publicKey": "k4.public.AAAA" }),
        json!({ "label": "x", "publicKey": key, "validDays": 365 }),
        json!({ "label": "x", "publicKey": key, "scopes": ["leads:read"] }),
        json!({ "label": "", "publicKey": key }),
    ] {
        let res = send(
            &t.staff,
            staff_req("POST", "/staff/v1/engine-credentials", Some(bad)),
        )
        .await;
        assert_eq!(res.status, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let body = json!({ "label": "laptop", "publicKey": key, "validDays": 30, "scopes": ["jobs:claim", "jobs:heartbeat"] });
    let created = send(
        &t.staff,
        staff_req("POST", "/staff/v1/engine-credentials", Some(body.clone())),
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED);
    let dup = send(
        &t.staff,
        staff_req("POST", "/staff/v1/engine-credentials", Some(body)),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT);
    let list = send(
        &t.staff,
        staff_req("GET", "/staff/v1/engine-credentials", None),
    )
    .await;
    assert_eq!(
        list.body[0]["scopes"],
        json!(["jobs:claim", "jobs:heartbeat"])
    );
    assert!(list.body[0].get("publicKey").is_none());
    let id = created.body["id"].as_str().unwrap();
    let path = format!("/staff/v1/engine-credentials/{id}/revoke");
    assert_eq!(
        send(&t.staff, staff_req("POST", &path, None)).await.status,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        send(&t.staff, staff_req("POST", &path, None)).await.status,
        StatusCode::NOT_FOUND
    );
    let audits: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM app.audit_log WHERE entity_type = 'engine_credential' ORDER BY id",
    )
    .fetch_all(&t.admin)
    .await
    .unwrap();
    assert_eq!(
        audits,
        ["engine_credential.registered", "engine_credential.revoked"]
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn review_queue_shows_needs_review_first(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    for (host, detection) in [
        ("a.example", "masked"),
        ("b.example", "needs_review"),
        ("c.example", "none"),
    ] {
        approved(&t, host).await;
        let job = job_id(&claim(&t, &eng, "w1").await);
        let mut body = complete_body("w1");
        body["findings"][0]["nameDetection"] = json!(detection);
        let res = call(&t, &eng, &format!("/v1/engine/jobs/{job}/complete"), body).await;
        assert_eq!(res.status, StatusCode::OK);
    }
    let queue = send(&t.staff, staff_req("GET", "/staff/v1/review-queue", None)).await;
    let order: Vec<&str> = queue
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|f| f["nameDetection"].as_str().unwrap())
        .collect();
    assert_eq!(order, ["needs_review", "masked", "none"]);
}

// ---- staff: evidence access -------------------------------------------------------------------

async fn raw_get(
    router: &axum::Router,
    path: &str,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    use http_body_util::BodyExt;
    use tower::ServiceExt;
    let res = router
        .clone()
        .oneshot(staff_req("GET", path, None))
        .await
        .unwrap();
    let (status, headers) = (res.status(), res.headers().clone());
    (
        status,
        headers,
        res.into_body().collect().await.unwrap().to_bytes().to_vec(),
    )
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_see_masked_evidence_and_every_access_is_audited(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    approved(&t, "example.com").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    assert_eq!(
        call(
            &t,
            &eng,
            &format!("/v1/engine/jobs/{job}/complete"),
            complete_body("w1")
        )
        .await
        .status,
        StatusCode::OK
    );
    let finding: Uuid = sqlx::query_scalar("SELECT id FROM app.findings")
        .fetch_one(&t.admin)
        .await
        .unwrap();

    let list = send(
        &t.staff,
        staff_req(
            "GET",
            &format!("/staff/v1/findings/{finding}/evidence"),
            None,
        ),
    )
    .await;
    assert_eq!(list.status, StatusCode::OK);
    let items = list.body.as_array().unwrap();
    assert_eq!(items.len(), 3);
    let shot = items.iter().find(|e| e["kind"] == "screenshot").unwrap();
    assert_eq!(
        (shot["masked"].as_bool(), shot["size"].as_i64()),
        (Some(true), Some(PNG.len() as i64))
    );
    assert_eq!(shot["sha256"], hex::encode(Sha256::digest(PNG)));
    let signals = items.iter().find(|e| e["kind"] == "signals").unwrap();
    assert!(signals["metadata"]["vendor_signals"].is_object());

    let shot_id = shot["id"].as_str().unwrap();
    let (status, headers, bytes) =
        raw_get(&t.staff, &format!("/staff/v1/evidence/{shot_id}/content")).await;
    assert_eq!((status, bytes.as_slice()), (StatusCode::OK, PNG));
    assert_eq!(headers["content-type"], "image/png");
    assert_eq!(headers["x-content-type-options"], "nosniff");
    assert_eq!(headers["cache-control"], "no-store");
    // Only screenshots have content; metadata evidence is read through the list.
    let signals_id = signals["id"].as_str().unwrap();
    assert_eq!(
        raw_get(
            &t.staff,
            &format!("/staff/v1/evidence/{signals_id}/content")
        )
        .await
        .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        raw_get(
            &t.staff,
            &format!("/staff/v1/evidence/{}/content", Uuid::now_v7())
        )
        .await
        .0,
        StatusCode::NOT_FOUND
    );

    let audits: Vec<(String, String)> = sqlx::query_as(
        "SELECT action, entity_type FROM app.audit_log WHERE action LIKE 'evidence.%' ORDER BY id",
    )
    .fetch_all(&t.admin)
    .await
    .unwrap();
    assert_eq!(
        audits,
        [
            ("evidence.listed".into(), "finding".into()),
            ("evidence.viewed".into(), "evidence".into())
        ]
    );

    // Staff token required; not on the public listener; no engine token works either.
    let anon = send(
        &t.staff,
        Request::get(format!("/staff/v1/evidence/{shot_id}/content"))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(anon.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        send(
            &t.public,
            staff_req(
                "GET",
                &format!("/staff/v1/evidence/{shot_id}/content"),
                None
            )
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn unmasked_or_tampered_screenshots_are_never_served(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let eng = register(&t).await;
    approved(&t, "example.com").await;
    let job = job_id(&claim(&t, &eng, "w1").await);
    call(
        &t,
        &eng,
        &format!("/v1/engine/jobs/{job}/complete"),
        complete_body("w1"),
    )
    .await;
    let shot: Uuid = sqlx::query_scalar("SELECT id FROM app.evidence WHERE kind = 'screenshot'")
        .fetch_one(&t.admin)
        .await
        .unwrap();

    // The database refuses an unmasked screenshot, even from a superuser.
    let unmask = sqlx::query("UPDATE app.evidence SET masked = false WHERE id = $1")
        .bind(shot)
        .execute(&t.admin)
        .await;
    assert!(matches!(unmask, Err(sqlx::Error::Database(e)) if e.is_check_violation()));
    let insert = sqlx::query(
        "INSERT INTO app.evidence (id, scan_job_id, kind, sha256, content_type, content, masked)
         SELECT gen_random_uuid(), scan_job_id, 'screenshot', sha256, 'image/png', content, false FROM app.evidence WHERE id = $1",
    )
    .bind(shot).execute(&t.admin).await;
    assert!(matches!(insert, Err(sqlx::Error::Database(e)) if e.is_check_violation()));

    // Bytes that no longer match their hash are refused, and the view is not audited as served.
    sqlx::query("UPDATE app.evidence SET content = content || '\\x00'::bytea WHERE id = $1")
        .bind(shot)
        .execute(&t.admin)
        .await
        .unwrap();
    assert_eq!(
        raw_get(&t.staff, &format!("/staff/v1/evidence/{shot}/content"))
            .await
            .0,
        StatusCode::INTERNAL_SERVER_ERROR
    );
    let viewed: i64 =
        sqlx::query_scalar("SELECT count(*) FROM app.audit_log WHERE action = 'evidence.viewed'")
            .fetch_one(&t.admin)
            .await
            .unwrap();
    assert_eq!(viewed, 0);
}
