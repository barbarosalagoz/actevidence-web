#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::config::TurnstileMode;
use axum::{body::Body, http::Request, http::StatusCode};
use common::*;
use serde_json::json;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use uuid::Uuid;

async fn lead(t: &TestApp) -> Uuid {
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.50",
        ),
    )
    .await;
    res.body["requestId"].as_str().unwrap().parse().unwrap()
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_endpoints_require_the_token(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let none = send(
        &t.staff,
        Request::get("/staff/v1/leads").body(Body::empty()).unwrap(),
    )
    .await;
    assert_eq!(none.status, StatusCode::UNAUTHORIZED);
    let wrong = send(
        &t.staff,
        Request::get("/staff/v1/leads")
            .header("authorization", "Bearer not-the-token")
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(wrong.status, StatusCode::UNAUTHORIZED);
    let ok = send(&t.staff, staff_req("GET", "/staff/v1/leads", None)).await;
    assert_eq!(ok.status, StatusCode::OK);
    // Staff routes do not exist on the public listener.
    let public = send(&t.public, staff_req("GET", "/staff/v1/leads", None)).await;
    assert_eq!(public.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_reads_leads_and_updates_status(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let id = lead(&t).await;
    let list = send(
        &t.staff,
        staff_req("GET", "/staff/v1/leads?status=new", None),
    )
    .await;
    assert_eq!(list.body[0]["email"], "ada@example.com");
    let res = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/leads/{id}/status"),
            Some(json!({ "status": "contacted" })),
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::NO_CONTENT);
    let bad = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/leads/{id}/status"),
            Some(json!({ "status": "deleted" })),
        ),
    )
    .await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);
    let audit: i64 = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM app.audit_log WHERE action = 'lead.status' AND entity_id = $1"#, id)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(audit, 1);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn scan_approval_gate(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let body = json!({ "url": "example.com", "email": "owner@example.com", "consent": true, "dwellToken": s.dwell_token });
    let created = send(
        &t.public,
        post_json("/v1/scan-requests", &body, &s.csrf_token, "203.0.113.60"),
    )
    .await;
    let id = created.body["requestId"].as_str().unwrap();

    let pending = send(
        &t.staff,
        staff_req(
            "GET",
            "/staff/v1/scan-requests?status=pending_approval",
            None,
        ),
    )
    .await;
    assert_eq!(pending.body.as_array().unwrap().len(), 1);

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
    let jobs = sqlx::query!("SELECT status FROM app.scan_jobs")
        .fetch_all(&t.admin)
        .await
        .unwrap();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].status, "queued");

    let again = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/scan-requests/{id}/decision"),
            Some(json!({ "decision": "reject" })),
        ),
    )
    .await;
    assert_eq!(again.status, StatusCode::CONFLICT, "a decision is final");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn engagements_mark_clients(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let lead_id = lead(&t).await;
    let res = send(
        &t.staff,
        staff_req("POST", "/staff/v1/engagements", Some(json!({ "leadId": lead_id, "clientName": "Example Ltd", "contractStart": "2026-10-01" }))),
    )
    .await;
    assert_eq!(res.status, StatusCode::CREATED, "{:?}", res.body);
    let eng = res.body["id"].as_str().unwrap().to_owned();
    let dup = send(
        &t.staff,
        staff_req(
            "POST",
            "/staff/v1/engagements",
            Some(
                json!({ "leadId": lead_id, "clientName": "Again", "contractStart": "2026-10-01" }),
            ),
        ),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "one engagement per lead");
    let before_start = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/engagements/{eng}/end"),
            Some(json!({ "contractEnd": "2026-09-01" })),
        ),
    )
    .await;
    assert_eq!(before_start.status, StatusCode::UNPROCESSABLE_ENTITY);
    let end = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/engagements/{eng}/end"),
            Some(json!({ "contractEnd": "2027-03-31" })),
        ),
    )
    .await;
    assert_eq!(end.status, StatusCode::NO_CONTENT);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn findings_need_human_review(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let (req_id, job_id, finding_id) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    sqlx::query!(
        "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash, status)
         VALUES ($1, 'https://example.com/', 'example.com', 'o@example.com', now(), $2, 'in_review')",
        req_id,
        &[1u8; 32][..]
    )
    .execute(&t.admin)
    .await
    .unwrap();
    sqlx::query!(
        "INSERT INTO app.scan_jobs (id, scan_request_id, status) VALUES ($1, $2, 'succeeded')",
        job_id,
        req_id
    )
    .execute(&t.admin)
    .await
    .unwrap();
    sqlx::query!(
        "INSERT INTO app.findings (id, scan_job_id, scan_request_id, control_id, engine_version, ai_likely, disclosure, confidence, name_detection)
         VALUES ($1, $2, $3, 'trn_01', 'test', 'yes', 'absent', 7, 'needs_review')",
        finding_id,
        job_id,
        req_id
    )
    .execute(&t.admin)
    .await
    .unwrap();

    let queue = send(&t.staff, staff_req("GET", "/staff/v1/review-queue", None)).await;
    assert_eq!(queue.body[0]["id"], finding_id.to_string());
    assert_eq!(queue.body[0]["nameDetection"], "needs_review");
    let res = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/findings/{finding_id}/review"),
            Some(json!({ "status": "approved", "note": "checked" })),
        ),
    )
    .await;
    assert_eq!(res.status, StatusCode::NO_CONTENT);
    let queue = send(&t.staff, staff_req("GET", "/staff/v1/review-queue", None)).await;
    assert_eq!(queue.body, json!([]));

    let missing = send(
        &t.staff,
        staff_req(
            "GET",
            &format!("/staff/v1/reports/{}", Uuid::now_v7()),
            None,
        ),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_listener_refuses_requests_that_came_through_cloudflare(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    for header in ["cf-ray", "cf-connecting-ip", "cf-visitor", "cdn-loop"] {
        let mut req = staff_req("GET", "/staff/v1/leads", None);
        req.headers_mut().insert(header, "x".parse().unwrap());
        assert_eq!(
            send(&t.staff, req).await.status,
            StatusCode::NOT_FOUND,
            "{header}"
        );
    }
    assert_eq!(
        send(&t.staff, staff_req("GET", "/staff/v1/leads", None))
            .await
            .status,
        StatusCode::OK
    );
}
