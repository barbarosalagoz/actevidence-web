//! Report lifecycle: build from approved findings only -> approve the exact content -> separate,
//! explicitly confirmed release. Enforced by database functions and a trigger; tested as the real roles.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::config::TurnstileMode;
use axum::http::StatusCode;
use common::*;
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use uuid::Uuid;

struct Fixture {
    request: Uuid,
    approved: Uuid,
    rejected: Uuid,
}

async fn scan_with_findings(t: &TestApp, statuses: &[&str]) -> (Uuid, Vec<Uuid>) {
    let (request, job) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query(
        "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash, status)
         VALUES ($1, 'https://example.com/', 'example.com', 'requester@example.org', now(), $2, 'in_review')",
    )
    .bind(request)
    .bind(&actevidence_api::crypto::sha256(request.as_bytes())[..])
    .execute(&t.admin)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO app.scan_jobs (id, scan_request_id, status) VALUES ($1, $2, 'succeeded')",
    )
    .bind(job)
    .bind(request)
    .execute(&t.admin)
    .await
    .unwrap();
    let mut ids = Vec::new();
    for status in statuses {
        let id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO app.findings (id, scan_job_id, scan_request_id, control_id, engine_version, ai_likely, disclosure,
                                       confidence, finding_sentence, greeting_redacted, name_detection, review_status, reviewer_note)
             VALUES ($1, $2, $3, 'trn_01', 'test', 'yes', 'absent', 7, 'The chat assistant does not say it is an AI.',
                     'Hi, I am [name]. How can I help?', 'masked', $4, 'internal note: do not publish')",
        )
        .bind(id)
        .bind(job)
        .bind(request)
        .bind(status)
        .execute(&t.admin)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO app.evidence (id, scan_job_id, finding_id, kind, sha256, metadata)
             VALUES ($1, $2, $3, 'page_url', $4, '{}')",
        )
        .bind(Uuid::now_v7())
        .bind(job)
        .bind(id)
        .bind(&[7u8; 32][..])
        .execute(&t.admin)
        .await
        .unwrap();
        ids.push(id);
    }
    (request, ids)
}

async fn fixture(t: &TestApp) -> Fixture {
    let (request, ids) = scan_with_findings(t, &["approved", "rejected"]).await;
    Fixture {
        request,
        approved: ids[0],
        rejected: ids[1],
    }
}

async fn build(t: &TestApp, request: Uuid) -> Response {
    send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/scan-requests/{request}/reports"),
            None,
        ),
    )
    .await
}

async fn release(t: &TestApp, id: &str, sha: &str, confirm: &str) -> Response {
    send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/release"),
            Some(json!({ "contentSha256": sha, "confirm": confirm })),
        ),
    )
    .await
}

async fn audit_actions(t: &TestApp, report: &str) -> Vec<String> {
    sqlx::query_scalar("SELECT action FROM app.audit_log WHERE entity_type = 'report' AND entity_id = $1 ORDER BY id")
        .bind(report.parse::<Uuid>().unwrap())
        .fetch_all(&t.admin)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "../db/migrations")]
async fn build_approve_release(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let f = fixture(&t).await;

    let built = build(&t, f.request).await;
    assert_eq!(built.status, StatusCode::CREATED, "{:?}", built.body);
    assert_eq!(built.body["version"], 1);
    assert_eq!(built.body["findings"], 1, "only approved findings");
    let id = built.body["id"].as_str().unwrap().to_owned();
    let sha = built.body["contentSha256"].as_str().unwrap().to_owned();

    // Review: the draft contains the approved finding only, and nothing internal or personal.
    let report = send(
        &t.staff,
        staff_req("GET", &format!("/staff/v1/reports/{id}"), None),
    )
    .await;
    assert_eq!(report.body["status"], "draft");
    assert_eq!(report.body["contentSha256"], sha);
    let content = report.body["content"].to_string();
    assert!(content.contains(&f.approved.to_string()));
    assert!(
        !content.contains(&f.rejected.to_string()),
        "rejected findings are excluded"
    );
    assert!(
        !content.contains("internal note"),
        "reviewer notes are excluded"
    );
    assert!(
        !content.contains("requester@example.org"),
        "requester contact is excluded"
    );
    assert!(content.contains("[name]"));
    assert_eq!(
        report.body["content"]["findings"][0]["evidence"][0]["sha256"],
        hex::encode([7u8; 32])
    );

    // Release before approval is refused.
    assert_eq!(
        release(&t, &id, &sha, &format!("RELEASE {id}"))
            .await
            .status,
        StatusCode::CONFLICT
    );

    // Approval needs the hash of what was reviewed.
    let wrong = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/approve"),
            Some(json!({ "contentSha256": hex::encode([0u8; 32]) })),
        ),
    )
    .await;
    assert_eq!(wrong.status, StatusCode::UNPROCESSABLE_ENTITY);
    let ok = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/approve"),
            Some(json!({ "contentSha256": sha, "note": "checked" })),
        ),
    )
    .await;
    assert_eq!(ok.status, StatusCode::NO_CONTENT);
    let again = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/approve"),
            Some(json!({ "contentSha256": sha })),
        ),
    )
    .await;
    assert_eq!(again.status, StatusCode::CONFLICT, "approval happens once");

    // Approval alone releases nothing.
    let status: String = sqlx::query_scalar("SELECT status FROM app.reports WHERE id = $1")
        .bind(id.parse::<Uuid>().unwrap())
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(status, "approved");

    // Release needs the exact confirmation phrase and the hash.
    assert_eq!(
        release(&t, &id, &sha, "RELEASE").await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        release(&t, &id, &sha, &format!("release {id}"))
            .await
            .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        release(&t, &id, &hex::encode([1u8; 32]), &format!("RELEASE {id}"))
            .await
            .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let missing = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/release"),
            Some(json!({ "contentSha256": sha })),
        ),
    )
    .await;
    assert_eq!(
        missing.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "confirmation is required"
    );
    let released = release(&t, &id, &sha, &format!("RELEASE {id}")).await;
    assert_eq!(released.status, StatusCode::OK, "{:?}", released.body);
    assert_eq!(released.body["status"], "released");

    let scan_status: String =
        sqlx::query_scalar("SELECT status FROM app.scan_requests WHERE id = $1")
            .bind(f.request)
            .fetch_one(&t.admin)
            .await
            .unwrap();
    assert_eq!(scan_status, "completed");
    assert_eq!(
        audit_actions(&t, &id).await,
        vec![
            "report.built",
            "report.viewed",
            "report.approved",
            "report.released"
        ]
    );

    // Released is final, and a later version cannot also be released.
    assert_eq!(
        release(&t, &id, &sha, &format!("RELEASE {id}"))
            .await
            .status,
        StatusCode::CONFLICT
    );
    let v2 = build(&t, f.request).await;
    assert_eq!(v2.body["version"], 2);
    let (v2_id, v2_sha) = (
        v2.body["id"].as_str().unwrap().to_owned(),
        v2.body["contentSha256"].as_str().unwrap().to_owned(),
    );
    send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{v2_id}/approve"),
            Some(json!({ "contentSha256": v2_sha })),
        ),
    )
    .await;
    assert_eq!(
        release(&t, &v2_id, &v2_sha, &format!("RELEASE {v2_id}"))
            .await
            .status,
        StatusCode::CONFLICT
    );

    let versions = send(
        &t.staff,
        staff_req(
            "GET",
            &format!("/staff/v1/scan-requests/{}/reports", f.request),
            None,
        ),
    )
    .await;
    let statuses: Vec<&str> = versions
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["status"].as_str().unwrap())
        .collect();
    assert_eq!(statuses, vec!["released", "approved"]);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn build_requires_every_finding_decided(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let (pending_request, _) = scan_with_findings(&t, &["approved", "pending_review"]).await;
    assert_eq!(
        build(&t, pending_request).await.status,
        StatusCode::CONFLICT
    );
    let (changes_request, _) = scan_with_findings(&t, &["approved", "needs_changes"]).await;
    assert_eq!(
        build(&t, changes_request).await.status,
        StatusCode::CONFLICT
    );
    let (none_approved, _) = scan_with_findings(&t, &["rejected"]).await;
    assert_eq!(
        build(&t, none_approved).await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        build(&t, Uuid::now_v7()).await.status,
        StatusCode::NOT_FOUND
    );
    let reports: i64 = sqlx::query_scalar("SELECT count(*) FROM app.reports")
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(reports, 0);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn only_staff_functions_change_reports(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let f = fixture(&t).await;
    let built = build(&t, f.request).await;
    let id: Uuid = built.body["id"].as_str().unwrap().parse().unwrap();
    let sha = hex::decode(built.body["contentSha256"].as_str().unwrap()).unwrap();

    let denied = |r: Result<sqlx::postgres::PgQueryResult, sqlx::Error>| matches!(r, Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("42501"));
    // Staff cannot bypass the functions.
    assert!(denied(
        sqlx::query("UPDATE app.reports SET status = 'released' WHERE id = $1")
            .bind(id)
            .execute(&t.state.staff_db)
            .await
    ));
    assert!(denied(
        sqlx::query("UPDATE app.reports SET content = '{}' WHERE id = $1")
            .bind(id)
            .execute(&t.state.staff_db)
            .await
    ));
    assert!(denied(
        sqlx::query("INSERT INTO app.reports (id, scan_request_id, version, created_by, content_sha256) VALUES (gen_random_uuid(), $1, 9, 'x', $2)")
            .bind(f.request)
            .bind(&sha)
            .execute(&t.state.staff_db)
            .await
    ));
    // No other role can build, approve or release.
    for pool in [
        &t.state.public_db,
        &t.state.maintenance_db,
        &t.state.engine_db,
    ] {
        assert!(denied(
            sqlx::query("SELECT app.build_report($1, 'x')")
                .bind(f.request)
                .execute(pool)
                .await
        ));
        assert!(denied(
            sqlx::query("SELECT app.release_report($1, 'x', $2, $3)")
                .bind(id)
                .bind(&sha)
                .bind(format!("RELEASE {id}"))
                .execute(pool)
                .await
        ));
    }
    // Even the owner cannot release directly or edit content: the trigger requires the confirmed path.
    sqlx::query("SELECT app.approve_report($1, 'staff', $2, NULL)")
        .bind(id)
        .bind(&sha)
        .execute(&t.admin)
        .await
        .unwrap();
    assert!(sqlx::query("UPDATE app.reports SET status = 'released', released_by = 'x', released_at = now() WHERE id = $1")
        .bind(id)
        .execute(&t.admin)
        .await
        .is_err());
    assert!(
        sqlx::query("UPDATE app.reports SET content = '{\"x\":1}' WHERE id = $1")
            .bind(id)
            .execute(&t.admin)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("UPDATE app.reports SET status = 'draft' WHERE id = $1")
            .bind(id)
            .execute(&t.admin)
            .await
            .is_err()
    );
    let status: String = sqlx::query_scalar("SELECT status FROM app.reports WHERE id = $1")
        .bind(id)
        .fetch_one(&t.admin)
        .await
        .unwrap();
    assert_eq!(status, "approved");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn release_body_is_strict(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let f = fixture(&t).await;
    let built = build(&t, f.request).await;
    let id = built.body["id"].as_str().unwrap().to_owned();
    let sha = built.body["contentSha256"].as_str().unwrap().to_owned();
    let extra: Value =
        json!({ "contentSha256": sha, "confirm": format!("RELEASE {id}"), "auto": true });
    let res = send(
        &t.staff,
        staff_req(
            "POST",
            &format!("/staff/v1/reports/{id}/release"),
            Some(extra),
        ),
    )
    .await;
    assert_eq!(
        res.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "unknown fields are refused"
    );
    let unauth = send(
        &t.staff,
        axum::http::Request::post(format!("/staff/v1/reports/{id}/release"))
            .header("content-type", "application/json")
            .body(axum::body::Body::from(
                json!({ "contentSha256": sha, "confirm": format!("RELEASE {id}") }).to_string(),
            ))
            .unwrap(),
    )
    .await;
    assert_eq!(unauth.status, StatusCode::UNAUTHORIZED);
    assert_eq!(
        send(
            &t.public,
            staff_req("POST", &format!("/staff/v1/reports/{id}/release"), None)
        )
        .await
        .status,
        StatusCode::NOT_FOUND,
        "not reachable on the public listener"
    );
}
