#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::config::TurnstileMode;
use axum::{body::Body, http::Request, http::StatusCode};
use common::*;
use serde_json::json;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{body_string_contains, method},
};

#[sqlx::test(migrations = "../db/migrations")]
async fn review_request_is_stored_with_audit_and_notification(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.1",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED, "{:?}", res.body);
    assert_eq!(res.body["status"], "received");
    let id: uuid::Uuid = res.body["requestId"].as_str().unwrap().parse().unwrap();

    let lead = sqlx::query!(
        "SELECT website, ip_hash, consent_version FROM app.leads WHERE id = $1",
        id
    )
    .fetch_one(&t.admin)
    .await
    .unwrap();
    assert_eq!(lead.website, "https://example.com/");
    assert_eq!(
        lead.ip_hash.map(|h| h.len()),
        Some(32),
        "IP stored only as a 32-byte keyed hash"
    );
    assert!(!lead.consent_version.is_empty());
    let audit: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.audit_log WHERE entity_id = $1 AND action = 'lead.received'"#, id)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(audit, 1);
    let notes: i64 = sqlx::query_scalar!(
        r#"SELECT count(*) AS "n!" FROM app.notifications WHERE entity_id = $1"#,
        id
    )
    .fetch_one(&t.admin)
    .await
    .unwrap();
    assert_eq!(notes, 1);
    // Security headers on API responses.
    assert_eq!(res.headers["x-content-type-options"], "nosniff");
    assert_eq!(res.headers["cache-control"], "no-store");
    assert!(
        res.headers["content-security-policy"]
            .to_str()
            .unwrap()
            .contains("default-src 'none'")
    );
    assert!(res.headers.contains_key("x-request-id"));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn form_session_issues_tokens(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let res = send(
        &t.public,
        Request::get("/v1/form-session")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(res.status, StatusCode::OK);
    assert!(res.body["dwellToken"].as_str().unwrap().contains('.'));
    assert!(!res.body["csrfToken"].as_str().unwrap().is_empty());
    assert!(res.body["turnstileSiteKey"].is_null());
}

#[sqlx::test(migrations = "../db/migrations")]
async fn rejections_are_generic(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let body = review_body(&s);

    // Wrong origin
    let mut req = post_json("/v1/review-requests", &body, &s.csrf_token, "203.0.113.2");
    req.headers_mut()
        .insert("origin", "https://evil.example".parse().unwrap());
    assert_eq!(send(&t.public, req).await.status, StatusCode::FORBIDDEN);

    // Not JSON
    let req = Request::post("/v1/review-requests")
        .header("origin", ORIGIN)
        .body(Body::from("a=b"))
        .unwrap();
    assert_eq!(
        send(&t.public, req).await.status,
        StatusCode::UNSUPPORTED_MEDIA_TYPE
    );

    // Oversized
    let mut big = body.clone();
    big["message"] = json!("x".repeat(20_000));
    assert_eq!(
        send(
            &t.public,
            post_json("/v1/review-requests", &big, &s.csrf_token, "203.0.113.3")
        )
        .await
        .status,
        StatusCode::PAYLOAD_TOO_LARGE
    );

    // Malformed JSON: no parser detail in the response
    let req = Request::post("/v1/review-requests")
        .header("origin", ORIGIN)
        .header("content-type", "application/json")
        .body(Body::from("{not json"))
        .unwrap();
    let res = send(&t.public, req).await;
    assert_eq!(res.status, StatusCode::BAD_REQUEST);
    assert_eq!(res.body, json!({ "status": "rejected" }));

    // Honeypot
    let mut hp = body.clone();
    hp["fax"] = json!("+1 555 0100");
    assert_eq!(
        send(
            &t.public,
            post_json("/v1/review-requests", &hp, &s.csrf_token, "203.0.113.4")
        )
        .await
        .status,
        StatusCode::BAD_REQUEST
    );

    // Missing or wrong CSRF header
    let res = send(
        &t.public,
        post_json("/v1/review-requests", &body, "", "203.0.113.5"),
    )
    .await;
    assert_eq!(
        (res.status, res.body["status"].as_str()),
        (StatusCode::FORBIDDEN, Some("verification_failed"))
    );
    let other = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &body,
            &other.csrf_token,
            "203.0.113.5",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::FORBIDDEN);

    // Too fast
    let fresh = actevidence_api::crypto::issue_form_session(
        &*SIGNING_KEY,
        u64::try_from(time::OffsetDateTime::now_utc().unix_timestamp() * 1000).unwrap(),
    );
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&fresh),
            &fresh.csrf_token,
            "203.0.113.6",
        ),
    )
    .await;
    assert_eq!(res.body["status"], "too_fast");

    let leads: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.leads"#)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(leads, 0, "no rejected request may store anything");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn validation_errors_use_shared_codes(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let mut body = review_body(&s);
    body["email"] = json!("not-an-email");
    body["consent"] = json!(false);
    body["system"] = json!("");
    let res = send(
        &t.public,
        post_json("/v1/review-requests", &body, &s.csrf_token, "203.0.113.7"),
    )
    .await;
    assert_eq!(res.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        res.body,
        json!({ "status": "invalid", "errors": { "consent": "consent_required", "email": "invalid_email", "system": "required" } })
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn form_sessions_are_single_use(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let first = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.8",
        ),
    )
    .await;
    assert_eq!(first.status, StatusCode::CREATED);
    let replay = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.8",
        ),
    )
    .await;
    assert_eq!(
        (replay.status, replay.body["status"].as_str()),
        (StatusCode::FORBIDDEN, Some("verification_failed"))
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn review_requests_are_rate_limited_per_ip(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    for i in 0..5 {
        let s = aged_session();
        let res = send(
            &t.public,
            post_json(
                "/v1/review-requests",
                &review_body(&s),
                &s.csrf_token,
                "198.51.100.10",
            ),
        )
        .await;
        assert_eq!(res.status, StatusCode::CREATED, "request {i}");
    }
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "198.51.100.10",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(res.headers["retry-after"], "60");
    // Another IP is unaffected.
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "198.51.100.11",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED);
}

async fn turnstile_app(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
    server: &MockServer,
) -> TestApp {
    app(
        opts,
        conn,
        TurnstileMode::Enforce {
            site_key: "site-key".into(),
            secret: "turnstile-secret".into(),
            verify_url: format!("{}/siteverify", server.uri()).parse().unwrap(),
            accept_testing_keys: false,
        },
    )
    .await
}

#[sqlx::test(migrations = "../db/migrations")]
async fn turnstile_is_verified_server_side(opts: PgPoolOptions, conn: PgConnectOptions) {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(body_string_contains("secret=turnstile-secret"))
        .and(body_string_contains("remoteip=203.0.113.20"))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            json!({ "success": true, "action": "review_request", "hostname": "actevidence.tech" }),
        ))
        .expect(1)
        .mount(&server)
        .await;
    let t = turnstile_app(opts, conn, &server).await;
    let session = send(
        &t.public,
        Request::get("/v1/form-session")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(session.body["turnstileSiteKey"], "site-key");
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.20",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn turnstile_fails_closed(opts: PgPoolOptions, conn: PgConnectOptions) {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            json!({ "success": true, "action": "review_request", "hostname": "evil.example" }),
        ))
        .mount(&server)
        .await;
    let t = turnstile_app(opts.clone(), conn.clone(), &server).await;
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.21",
        ),
    )
    .await;
    assert_eq!(
        (res.status, res.body["status"].as_str()),
        (StatusCode::FORBIDDEN, Some("verification_failed")),
        "wrong hostname"
    );

    let mut no_token = review_body(&aged_session());
    no_token["turnstileToken"] = json!(null);
    let s2 = aged_session();
    no_token["dwellToken"] = json!(s2.dwell_token);
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &no_token,
            &s2.csrf_token,
            "203.0.113.22",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::FORBIDDEN, "missing token");

    server.reset().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(500))
        .mount(&server)
        .await;
    let s3 = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s3),
            &s3.csrf_token,
            "203.0.113.23",
        ),
    )
    .await;
    assert_eq!(
        (res.status, res.body["status"].as_str()),
        (StatusCode::SERVICE_UNAVAILABLE, Some("unavailable"))
    );

    let leads: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.leads"#)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(leads, 0);
}

/// Cloudflare's public testing keys pass for anyone. Their results are rejected unless a test stack
/// opted in (the setting is refused in production).
#[sqlx::test(migrations = "../db/migrations")]
async fn turnstile_testing_key_results_are_rejected_by_default(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "success": true, "hostname": "example.com",
            "metadata": { "result_with_testing_key": true }
        })))
        .mount(&server)
        .await;
    let t = turnstile_app(opts.clone(), conn.clone(), &server).await;
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.30",
        ),
    )
    .await;
    assert_eq!(
        (res.status, res.body["status"].as_str()),
        (StatusCode::FORBIDDEN, Some("verification_failed"))
    );

    let accepting = app(
        opts,
        conn,
        TurnstileMode::Enforce {
            site_key: "1x00000000000000000000AA".into(),
            secret: "1x0000000000000000000000000000000AA".into(),
            verify_url: format!("{}/siteverify", server.uri()).parse().unwrap(),
            accept_testing_keys: true,
        },
    )
    .await;
    let s = aged_session();
    let res = send(
        &accepting.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.31",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED);
}

fn scan_body(session: &actevidence_api::crypto::FormSession, url: &str) -> serde_json::Value {
    json!({ "url": url, "email": "owner@example.com", "consent": true, "dwellToken": session.dwell_token, "fax": "" })
}

#[sqlx::test(migrations = "../db/migrations")]
async fn scan_requests_wait_for_approval_and_expose_only_coarse_status(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/scan-requests",
            &scan_body(&s, "https://example.com/help"),
            &s.csrf_token,
            "203.0.113.30",
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED, "{:?}", res.body);
    let token = res.body["statusToken"].as_str().unwrap().to_owned();

    let row = sqlx::query!("SELECT status, target_host FROM app.scan_requests")
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(
        (row.status.as_str(), row.target_host.as_str()),
        ("pending_approval", "example.com")
    );
    let jobs: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.scan_jobs"#)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(jobs, 0, "nothing is queued before a staff approval");

    let status = send(
        &t.public,
        Request::get(format!("/v1/scan-requests/{token}/status"))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(status.body, json!({ "status": "received" }));
    let missing = send(
        &t.public,
        Request::get("/v1/scan-requests/not-a-real-token/status")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn scan_targets_are_checked_for_ssrf(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    for (i, url) in [
        "http://169.254.169.254/latest/meta-data",
        "http://127.0.0.1/",
        "http://localhost/",
        "https://internal.example/",
        "https://example.com:8443/",
        "file:///etc/passwd",
        "https://user:pw@example.com/",
    ]
    .iter()
    .enumerate()
    {
        let s = aged_session();
        let ip = format!("203.0.113.{}", 40 + i);
        let res = send(
            &t.public,
            post_json("/v1/scan-requests", &scan_body(&s, url), &s.csrf_token, &ip),
        )
        .await;
        assert_eq!(res.status, StatusCode::UNPROCESSABLE_ENTITY, "{url}");
        assert_eq!(res.body["errors"]["url"], "invalid_url", "{url}");
    }
    let n: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.scan_requests"#)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(n, 0);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn scan_requests_are_rate_limited_per_domain(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    for i in 0..3 {
        let s = aged_session();
        let res = send(
            &t.public,
            post_json(
                "/v1/scan-requests",
                &scan_body(&s, "example.com"),
                &s.csrf_token,
                &format!("192.0.2.{}", 10 + i),
            ),
        )
        .await;
        assert_eq!(res.status, StatusCode::CREATED);
    }
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/scan-requests",
            &scan_body(&s, "https://example.com/other"),
            &s.csrf_token,
            "192.0.2.99",
        ),
    )
    .await;
    assert_eq!(
        res.status,
        StatusCode::TOO_MANY_REQUESTS,
        "fourth request for the same host from a new IP"
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn cors_allows_only_our_origin(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let preflight = |origin: &str| {
        Request::builder()
            .method("OPTIONS")
            .uri("/v1/review-requests")
            .header("origin", origin)
            .header("access-control-request-method", "POST")
            .header(
                "access-control-request-headers",
                "content-type,x-csrf-token",
            )
            .body(Body::empty())
            .unwrap()
    };
    let ok = send(&t.public, preflight(ORIGIN)).await;
    assert_eq!(ok.headers["access-control-allow-origin"], ORIGIN);
    assert!(!ok.headers.contains_key("access-control-allow-credentials"));
    let evil = send(&t.public, preflight("https://evil.example")).await;
    assert!(!evil.headers.contains_key("access-control-allow-origin"));
}
