//! ActEvidence Verified over HTTP (Phase 4): the public verify endpoints (validation before the
//! database, minimal responses, rate limits) and the staff endpoints on the tailnet listener (reserve,
//! upload with its checks, status, download with the hash re-checked, revoke, requeue, erase).
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::config::TurnstileMode;
use actevidence_stellar::{
    AnchorParams, Keypair, Network, TESTNET_PASSPHRASE, hex_lower, sign_anchor,
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use common::*;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use uuid::Uuid;

const ID_ALPHABET: &str = "0123456789abcdefghjkmnpqrstvwxyz";

fn get(path: &str) -> Request<Body> {
    Request::get(path)
        .header("origin", ORIGIN)
        .header("cf-connecting-ip", "203.0.113.7")
        .body(Body::empty())
        .unwrap()
}

fn upload(public_id: &str, pdf: &[u8], confirmed: bool) -> Request<Body> {
    let mut b = Request::put(format!("/staff/v1/verified-reports/{public_id}/pdf"))
        .header("authorization", format!("Bearer {STAFF_TOKEN}"))
        .header("content-type", "application/pdf");
    if confirmed {
        b = b.header("x-report-id-printed", "yes");
    }
    b.body(Body::from(pdf.to_vec())).unwrap()
}

fn pdf_with(text: &str) -> Vec<u8> {
    format!(
        "%PDF-1.7\n1 0 obj\n<< >>\nstream\nBT (Report ID: {text}) Tj ET\nendstream\nendobj\n%%EOF\n"
    )
    .into_bytes()
}

async fn reserve(t: &TestApp) -> String {
    let r = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/verified-reports",
            Some(json!({ "title": "Article 50 review", "customerRef": "C-1" })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    r.body["publicId"].as_str().unwrap().to_owned()
}

/// Reserve and upload a PDF that prints its ID; returns (public id, pdf).
async fn issued(t: &TestApp, tag: &str) -> (String, Vec<u8>) {
    let id = reserve(t).await;
    let pdf = pdf_with(&format!("{id} {tag}"));
    let r = send(&t.staff, upload(&id, &pdf, true)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    (id, pdf)
}

/// Drives the anchor to confirmed with the worker's database functions and a real signed envelope.
async fn confirm(t: &TestApp, public_id: &str, pdf: &[u8]) -> String {
    let (anchor, issuer): (Uuid, String) = sqlx::query_as(
        "SELECT a.id, a.issuer_account FROM app.anchors a JOIN app.issued_reports r ON r.id = a.issued_report_id WHERE r.public_id = $1",
    )
    .bind(public_id)
    .fetch_one(&t.admin)
    .await
    .unwrap();
    assert_eq!(issuer, test_issuer().public().to_strkey());
    let now = u64::try_from(time::OffsetDateTime::now_utc().unix_timestamp()).unwrap();
    let params = AnchorParams {
        source: test_issuer().public(),
        sequence: 42,
        fee: 100,
        max_time: now + 120,
        memo_hash: Sha256::digest(pdf).into(),
    };
    let s = sign_anchor(
        &Network::new(TESTNET_PASSPHRASE).unwrap(),
        &params,
        &test_issuer(),
    )
    .unwrap();
    sqlx::query("SELECT * FROM app.claim_anchor_job('w:1', 'testnet', $1, 60)")
        .bind(&issuer)
        .execute(&t.admin)
        .await
        .unwrap();
    sqlx::query(
        "SELECT app.record_anchor_tx($1, 'w:1', $2, 42, 100, now() + interval '100 seconds', $3)",
    )
    .bind(anchor)
    .bind(s.hash_hex())
    .bind(&s.envelope_xdr)
    .execute(&t.admin)
    .await
    .unwrap();
    sqlx::query("SELECT app.confirm_anchor($1, 'w:1', $2, 777, now())")
        .bind(anchor)
        .bind(s.hash_hex())
        .execute(&t.admin)
        .await
        .unwrap();
    s.envelope_xdr
}

// --- Public ---

#[sqlx::test(migrations = "../db/migrations")]
async fn public_input_is_validated_before_the_database(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    for path in [
        "/v1/verify/short",
        "/v1/verify/ILOU00000000",
        "/v1/verify/7k2m9x4p0q01x",
        "/v1/verify/7k2m9x4p0q0%20",
        "/v1/verify/by-hash/abc",
        &format!("/v1/verify/by-hash/{}", "g".repeat(64)),
        &format!("/v1/verify/by-hash/{}", "a".repeat(65)),
    ] {
        let r = send(&t.public, get(path)).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{path}");
        assert_eq!(r.body["status"], "rejected");
    }
    assert_eq!(
        send(&t.public, get("/v1/verify/7k2m9x4p0q01")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn public_lookup_is_minimal_and_follows_the_lifecycle(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    // A reservation is not public.
    let reserved = reserve(&t).await;
    assert_eq!(
        send(&t.public, get(&format!("/v1/verify/{reserved}")))
            .await
            .status,
        StatusCode::NOT_FOUND
    );

    let (id, pdf) = issued(&t, "one").await;
    let r = send(&t.public, get(&format!("/v1/verify/{id}"))).await;
    assert_eq!(r.status, StatusCode::OK);
    let keys: Vec<&str> = r
        .body
        .as_object()
        .unwrap()
        .keys()
        .map(String::as_str)
        .collect();
    let mut sorted = keys.clone();
    sorted.sort_unstable();
    assert_eq!(
        sorted,
        [
            "anchorState",
            "anchoredAt",
            "contentErasedAt",
            "envelopeXdr",
            "issuedAt",
            "issuerAccount",
            "ledger",
            "network",
            "publicId",
            "revokedAt",
            "revokedReason",
            "sha256",
            "status",
            "txHash"
        ],
        "no title, customer reference or internal fields"
    );
    assert_eq!(r.body["sha256"], hex_lower(&Sha256::digest(&pdf)));
    assert_eq!(
        (r.body["status"].as_str(), r.body["anchorState"].as_str()),
        (Some("active"), Some("pending"))
    );
    assert!(r.body["txHash"].is_null() && r.body["envelopeXdr"].is_null());
    assert_eq!(
        r.headers.get("access-control-allow-origin").unwrap(),
        ORIGIN
    );

    let envelope = confirm(&t, &id, &pdf).await;
    let by_id = send(&t.public, get(&format!("/v1/verify/{id}"))).await.body;
    assert_eq!(by_id["anchorState"], "confirmed");
    assert_eq!(by_id["ledger"], 777);
    assert_eq!(by_id["envelopeXdr"], envelope);
    assert_eq!(by_id["network"], "testnet");
    // By hash, in either case.
    let upper = hex_lower(&Sha256::digest(&pdf)).to_uppercase();
    let by_hash = send(&t.public, get(&format!("/v1/verify/by-hash/{upper}"))).await;
    assert_eq!(by_hash.status, StatusCode::OK);
    assert_eq!(by_hash.body, by_id);

    // Revoked: shown with its reason.
    let r = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/verified-reports/{id}/revoke"),
            Some(json!({ "reason": "Superseded by a corrected report" })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let v = send(&t.public, get(&format!("/v1/verify/{id}"))).await.body;
    assert_eq!(
        (v["status"].as_str(), v["revokedReason"].as_str()),
        (Some("revoked"), Some("Superseded by a corrected report"))
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn public_lookups_are_rate_limited(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let mut last = StatusCode::OK;
    for _ in 0..70 {
        last = send(&t.public, get("/v1/verify/7k2m9x4p0q01")).await.status;
        if last == StatusCode::TOO_MANY_REQUESTS {
            break;
        }
    }
    assert_eq!(last, StatusCode::TOO_MANY_REQUESTS);
    // Another visitor is not affected.
    let other = Request::get("/v1/verify/7k2m9x4p0q01")
        .header("cf-connecting-ip", "198.51.100.9")
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&t.public, other).await.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_routes_exist_only_on_the_staff_listener_and_need_the_token(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let r = send(
        &t.public,
        staff_req(
            "POST",
            "/staff/v1/verified-reports",
            Some(json!({ "title": "x" })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    for (method, path) in [
        ("POST", "/staff/v1/verified-reports"),
        ("GET", "/staff/v1/verified-reports/7k2m9x4p0q01"),
        ("GET", "/staff/v1/verified-reports/7k2m9x4p0q01/pdf"),
        ("POST", "/staff/v1/verified-reports/7k2m9x4p0q01/revoke"),
        ("POST", "/staff/v1/verified-reports/7k2m9x4p0q01/requeue"),
        ("POST", "/staff/v1/verified-reports/7k2m9x4p0q01/erase"),
    ] {
        let req = Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json")
            .body(Body::from("{}"))
            .unwrap();
        assert_eq!(
            send(&t.staff, req).await.status,
            StatusCode::UNAUTHORIZED,
            "{method} {path}"
        );
    }
    let mut req = upload("7k2m9x4p0q01", b"%PDF-1.7\n%%EOF\n", true);
    req.headers_mut().remove("authorization");
    assert_eq!(send(&t.staff, req).await.status, StatusCode::UNAUTHORIZED);
}

// --- Staff ---

#[sqlx::test(migrations = "../db/migrations")]
async fn reserve_draws_a_public_id(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let r = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/verified-reports",
            Some(json!({ "title": "Article 50 review" })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED);
    let id = r.body["publicId"].as_str().unwrap();
    assert!(
        id.len() == 12 && id.chars().all(|c| ID_ALPHABET.contains(c)),
        "{id}"
    );
    assert_eq!(
        r.body["verifyUrl"],
        format!("https://actevidence.tech/verify/{id}")
    );
    let other = reserve(&t).await;
    assert_ne!(other, id);
    for bad in [
        json!({}),
        json!({ "title": "" }),
        json!({ "title": "x".repeat(201) }),
        json!({ "title": "ok", "customerRef": "x".repeat(201) }),
        json!({ "title": "ok", "reportId": "not-a-uuid" }),
        json!({ "title": "ok", "extra": 1 }),
    ] {
        let r = send(
            &t.staff,
            staff_req("POST", "/staff/v1/verified-reports", Some(bad.clone())),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
    }
    let r = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/verified-reports",
            Some(json!({ "title": "ok", "reportId": Uuid::now_v7() })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "an unknown linked report");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn upload_checks_the_pdf_and_the_confirmation(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let id = reserve(&t).await;
    let good = pdf_with(&id);
    // The staff checklist confirmation is required.
    assert_eq!(
        send(&t.staff, upload(&id, &good, false)).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    // Not a PDF, empty, no end-of-file marker, a PDF header behind other bytes.
    for bad in [
        b"GIF89a %PDF-1.7".to_vec(),
        Vec::new(),
        b"%PDF-1.7\nno trailer".to_vec(),
        [b"MZ".as_slice(), &good].concat(),
    ] {
        assert_eq!(
            send(&t.staff, upload(&id, &bad, true)).await.status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    // Over the size limit (the test configuration allows 64 KB).
    let mut huge = b"%PDF-1.7\n".to_vec();
    huge.resize(65 * 1024, b' ');
    huge.extend_from_slice(b"\n%%EOF\n");
    assert_eq!(
        send(&t.staff, upload(&id, &huge, true)).await.status,
        StatusCode::PAYLOAD_TOO_LARGE
    );
    // Unknown and malformed IDs.
    assert_eq!(
        send(&t.staff, upload("7k2m9x4p0q01", &good, true))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        send(&t.staff, upload("NOTANID", &good, true)).await.status,
        StatusCode::BAD_REQUEST
    );

    let r = send(&t.staff, upload(&id, &good, true)).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["sha256"], hex_lower(&Sha256::digest(&good)));
    assert_eq!(
        (
            r.body["idFoundInText"].as_bool(),
            r.body["anchorState"].as_str()
        ),
        (Some(true), Some("queued"))
    );
    assert!(r.body["warning"].is_null());
    // Once only; and the same PDF cannot be issued under another ID.
    assert_eq!(
        send(&t.staff, upload(&id, &good, true)).await.status,
        StatusCode::CONFLICT
    );
    let other = reserve(&t).await;
    assert_eq!(
        send(&t.staff, upload(&other, &good, true)).await.status,
        StatusCode::CONFLICT
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn the_id_check_warns_but_never_blocks(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let id = reserve(&t).await;
    // The ID printed inside a compressed (FlateDecode) stream is found.
    let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
    std::io::Write::write_all(
        &mut z,
        format!("BT (Report ID: {id}) Tj ET\n")
            .repeat(40)
            .as_bytes(),
    )
    .unwrap();
    let stream = z.finish().unwrap();
    let pdf = [
        format!(
            "%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Length {} >>\nstream\n",
            stream.len()
        )
        .as_bytes(),
        &stream,
        b"\nendstream\nendobj\n%%EOF\n",
    ]
    .concat();
    assert!(
        !pdf.windows(12).any(|w| w == id.as_bytes()),
        "the ID is only in the compressed stream"
    );
    let r = send(&t.staff, upload(&id, &pdf, true)).await;
    assert_eq!(
        (r.status, r.body["idFoundInText"].as_bool()),
        (StatusCode::OK, Some(true))
    );

    // Not found: accepted, with a warning.
    let id2 = reserve(&t).await;
    let r = send(&t.staff, upload(&id2, &pdf_with("no id here"), true)).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["idFoundInText"], false);
    assert!(r.body["warning"].as_str().unwrap().contains(&id2));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn concurrent_uploads_of_one_pdf_issue_it_once(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let ids = [reserve(&t).await, reserve(&t).await, reserve(&t).await];
    let pdf = pdf_with("shared");
    let (a, b, c) = tokio::join!(
        send(&t.staff, upload(&ids[0], &pdf, true)),
        send(&t.staff, upload(&ids[1], &pdf, true)),
        send(&t.staff, upload(&ids[2], &pdf, true)),
    );
    let results = [a, b, c];
    let ok = results
        .iter()
        .filter(|r| r.status == StatusCode::OK)
        .count();
    let conflict = results
        .iter()
        .filter(|r| r.status == StatusCode::CONFLICT)
        .count();
    assert_eq!((ok, conflict), (1, 2));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn status_download_and_audit(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let (id, pdf) = issued(&t, "audit").await;
    let r = send(
        &t.staff,
        staff_req("GET", &format!("/staff/v1/verified-reports/{id}"), None),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(
        (r.body["title"].as_str(), r.body["customerRef"].as_str()),
        (Some("Article 50 review"), Some("C-1"))
    );
    assert_eq!(
        (
            r.body["status"].as_str(),
            r.body["anchor"]["state"].as_str()
        ),
        (Some("active"), Some("queued"))
    );
    assert_eq!(r.body["idFoundInText"], true);
    assert!(r.body["attempts"].as_array().unwrap().is_empty());

    let dl = send_bytes(
        &t.staff,
        staff_req("GET", &format!("/staff/v1/verified-reports/{id}/pdf"), None),
    )
    .await;
    assert_eq!(dl.0, StatusCode::OK);
    assert_eq!(dl.1.get("content-type").unwrap(), "application/pdf");
    assert_eq!(dl.2, pdf, "the exact bytes");

    confirm(&t, &id, &pdf).await;
    let r = send(
        &t.staff,
        staff_req("GET", &format!("/staff/v1/verified-reports/{id}"), None),
    )
    .await;
    assert_eq!(r.body["anchor"]["state"], "confirmed");
    assert_eq!(r.body["attempts"][0]["outcome"], "confirmed");

    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM app.audit_log WHERE action LIKE 'issued_report.%' ORDER BY id",
    )
    .fetch_all(&t.admin)
    .await
    .unwrap();
    for expected in [
        "issued_report.reserved",
        "issued_report.issued",
        "issued_report.viewed",
        "issued_report.pdf_downloaded",
    ] {
        assert!(
            actions.iter().any(|a| a == expected),
            "{expected} in {actions:?}"
        );
    }
}

#[sqlx::test(migrations = "../db/migrations")]
async fn revoke_requeue_and_erase(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let (id, _pdf) = issued(&t, "lifecycle").await;
    let post = |path: String, body: Value| staff_req("POST", &path, Some(body));
    // Revoke needs a reason.
    assert_eq!(
        send(
            &t.staff,
            post(
                format!("/staff/v1/verified-reports/{id}/revoke"),
                json!({ "reason": " " })
            )
        )
        .await
        .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    // Requeue only a failed anchor.
    assert_eq!(
        send(
            &t.staff,
            post(
                format!("/staff/v1/verified-reports/{id}/requeue"),
                json!({})
            )
        )
        .await
        .status,
        StatusCode::CONFLICT
    );
    // Erase needs a reason and the exact confirmation phrase.
    for body in [
        json!({ "reason": "Data subject erasure request" }),
        json!({ "reason": "Data subject erasure request", "confirmation": "ERASE" }),
    ] {
        assert_eq!(
            send(
                &t.staff,
                post(format!("/staff/v1/verified-reports/{id}/erase"), body)
            )
            .await
            .status,
            StatusCode::UNPROCESSABLE_ENTITY
        );
    }
    let r = send(&t.staff, post(format!("/staff/v1/verified-reports/{id}/erase"), json!({ "reason": "Data subject erasure request", "confirmation": format!("ERASE {id}") }))).await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    // The public lookup says so; the bytes are gone.
    let v = send(&t.public, get(&format!("/v1/verify/{id}"))).await.body;
    assert!(v["contentErasedAt"].is_string());
    let dl = send_bytes(
        &t.staff,
        staff_req("GET", &format!("/staff/v1/verified-reports/{id}/pdf"), None),
    )
    .await;
    assert_eq!(dl.0, StatusCode::GONE);
    // Once only.
    let r = send(
        &t.staff,
        post(
            format!("/staff/v1/verified-reports/{id}/erase"),
            json!({ "reason": "again", "confirmation": format!("ERASE {id}") }),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn without_verified_configuration_the_staff_routes_are_unavailable(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app_with(opts, conn, TurnstileMode::Disabled, |c| c.verified = None).await;
    let r = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/verified-reports",
            Some(json!({ "title": "x" })),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
}

fn test_issuer() -> Keypair {
    Keypair::from_seed(&[1; 32])
}
