//! Database-level guarantees: least privilege per role, append-only audit log, retention rules.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::config::TurnstileMode;
use axum::http::StatusCode;
use common::*;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use uuid::Uuid;

fn denied(result: Result<sqlx::postgres::PgQueryResult, sqlx::Error>) -> bool {
    matches!(result, Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("42501"))
}

#[sqlx::test(migrations = "../db/migrations")]
async fn public_role_is_write_only(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let db = &t.state.public_db;
    assert!(
        denied(sqlx::query("SELECT * FROM app.leads").execute(db).await),
        "public role must not read leads"
    );
    assert!(denied(
        sqlx::query("SELECT * FROM app.scan_requests")
            .execute(db)
            .await
    ));
    assert!(denied(
        sqlx::query("SELECT * FROM app.findings").execute(db).await
    ));
    assert!(denied(
        sqlx::query("SELECT * FROM app.audit_log").execute(db).await
    ));
    assert!(denied(
        sqlx::query("DELETE FROM app.leads").execute(db).await
    ));
    assert!(
        denied(
            sqlx::query("SELECT app.purge_expired(now())")
                .execute(db)
                .await
        ),
        "public role cannot purge"
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn staff_and_maintenance_roles_are_scoped(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let staff = &t.state.staff_db;
    assert!(
        denied(sqlx::query("DELETE FROM app.leads").execute(staff).await),
        "staff cannot delete leads"
    );
    assert!(
        denied(
            sqlx::query("UPDATE app.leads SET email = 'x@y.z'")
                .execute(staff)
                .await
        ),
        "staff cannot edit submitted data"
    );
    assert!(denied(
        sqlx::query("SELECT app.purge_expired(now())")
            .execute(staff)
            .await
    ));
    assert!(
        denied(
            sqlx::query("INSERT INTO app.findings (id) VALUES (gen_random_uuid())")
                .execute(staff)
                .await
        ),
        "only the engine path writes findings"
    );
    let maint = &t.state.maintenance_db;
    assert!(
        denied(sqlx::query("SELECT * FROM app.leads").execute(maint).await),
        "maintenance cannot read leads"
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn audit_log_is_append_only(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    sqlx::query(
        "INSERT INTO app.audit_log (actor_type, actor_id, action) VALUES ('system', 't', 'x')",
    )
    .execute(&t.admin)
    .await
    .unwrap();
    // Even the table owner / superuser is stopped by the trigger.
    assert!(
        sqlx::query("UPDATE app.audit_log SET action = 'y'")
            .execute(&t.admin)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("DELETE FROM app.audit_log")
            .execute(&t.admin)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("TRUNCATE app.audit_log")
            .execute(&t.admin)
            .await
            .is_err()
    );
    assert!(denied(
        sqlx::query("DELETE FROM app.audit_log")
            .execute(&t.state.staff_db)
            .await
    ));
}

async fn insert_lead(t: &TestApp, age_days: i32) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query!(
        "INSERT INTO app.leads (id, created_at, last_activity_at, topic, name, email, company, message, consent_version, consent_at)
         VALUES ($1, now() - make_interval(days => $2), now() - make_interval(days => $2), 'review', 'Test Person', 't@example.com',
                 'Co', 'long enough message', 'v', now())",
        id,
        age_days
    )
    .execute(&t.admin)
    .await
    .unwrap();
    id
}

async fn insert_scan(t: &TestApp, age_days: i32, engagement: Option<Uuid>) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query!(
        "INSERT INTO app.scan_requests (id, created_at, target_url, target_host, contact_email, consent_at, status_token_hash, engagement_id)
         VALUES ($1, now() - make_interval(days => $2), 'https://example.com/', 'example.com', 'o@example.com', now(), $3, $4)",
        id,
        age_days,
        &sha(id)[..],
        engagement
    )
    .execute(&t.admin)
    .await
    .unwrap();
    id
}

fn sha(id: Uuid) -> [u8; 32] {
    actevidence_api::crypto::sha256(id.as_bytes())
}

async fn exists(t: &TestApp, table: &str, id: Uuid) -> bool {
    let q: &'static str = match table {
        "leads" => "SELECT count(*) FROM app.leads WHERE id = $1",
        "scan_requests" => "SELECT count(*) FROM app.scan_requests WHERE id = $1",
        "engagements" => "SELECT count(*) FROM app.engagements WHERE id = $1",
        other => panic!("unknown table {other}"),
    };
    sqlx::query_scalar::<_, i64>(q)
        .bind(id)
        .fetch_one(&t.admin)
        .await
        .unwrap()
        == 1
}

async fn engagement(t: &TestApp, lead: Uuid, end_days_ago: Option<i32>) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query!(
        "INSERT INTO app.engagements (id, created_by, lead_id, client_name, contract_start, contract_end)
         VALUES ($1, 'test', $2, 'Client', (now() - interval '3 years')::date, (now() - make_interval(days => $3))::date)",
        id,
        lead,
        end_days_ago
    )
    .execute(&t.admin)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrations = "../db/migrations")]
async fn retention_applies_the_right_period_and_audits_every_purge(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    // Non-clients
    let old_lead = insert_lead(&t, 400).await; // > 12 months: purged
    let recent_lead = insert_lead(&t, 300).await; // < 12 months: kept
    let old_scan = insert_scan(&t, 200, None).await; // > 6 months: purged
    let recent_scan = insert_scan(&t, 150, None).await; // < 6 months: kept
    // Client whose contract ended 13 months ago: everything purged
    let ended_lead = insert_lead(&t, 1000).await;
    let ended_eng = engagement(&t, ended_lead, Some(400)).await;
    let ended_scan = insert_scan(&t, 900, Some(ended_eng)).await;
    // Client whose contract ended 11 months ago: kept, even though the data is old
    let recent_client_lead = insert_lead(&t, 1000).await;
    let recent_eng = engagement(&t, recent_client_lead, Some(330)).await;
    let recent_client_scan = insert_scan(&t, 900, Some(recent_eng)).await;
    // Active client (no end date): kept regardless of age
    let active_lead = insert_lead(&t, 2000).await;
    let active_eng = engagement(&t, active_lead, None).await;
    let active_scan = insert_scan(&t, 2000, Some(active_eng)).await;

    let res = send(&t.staff, staff_req("POST", "/staff/v1/retention/run", None)).await;
    assert_eq!(res.status, StatusCode::OK, "{:?}", res.body);
    assert_eq!(res.body["leads"], 1);
    assert_eq!(res.body["scan_requests"], 1);
    assert_eq!(res.body["engagements"], 1);
    assert_eq!(res.body["client_leads"], 1);
    assert_eq!(res.body["client_scan_requests"], 1);

    for (table, id) in [
        ("leads", old_lead),
        ("scan_requests", old_scan),
        ("leads", ended_lead),
        ("engagements", ended_eng),
        ("scan_requests", ended_scan),
    ] {
        assert!(
            !exists(&t, table, id).await,
            "{table} {id} should be purged"
        );
    }
    for (table, id) in [
        ("leads", recent_lead),
        ("scan_requests", recent_scan),
        ("leads", recent_client_lead),
        ("engagements", recent_eng),
        ("scan_requests", recent_client_scan),
        ("leads", active_lead),
        ("engagements", active_eng),
        ("scan_requests", active_scan),
    ] {
        assert!(exists(&t, table, id).await, "{table} {id} should be kept");
    }

    // One audit row per purged record, with the rule, plus a run summary.
    let purged: Vec<(Option<String>, Option<Uuid>)> =
        sqlx::query_as("SELECT entity_type, entity_id FROM app.audit_log WHERE action = 'retention.purge' ORDER BY id")
            .fetch_all(&t.admin)
            .await
            .unwrap();
    assert_eq!(purged.len(), 5);
    for id in [old_lead, old_scan, ended_lead, ended_eng, ended_scan] {
        assert!(
            purged.iter().any(|(_, e)| *e == Some(id)),
            "missing audit row for {id}"
        );
    }
    let runs: i64 = sqlx::query_scalar!(
        r#"SELECT count(*) AS "n!" FROM app.audit_log WHERE action = 'retention.run'"#
    )
    .fetch_one(&t.admin)
    .await
    .unwrap();
    assert_eq!(runs, 1);
    // Audit rows contain identifiers and rules only: no personal data.
    let details: Vec<serde_json::Value> = sqlx::query_scalar("SELECT details FROM app.audit_log")
        .fetch_all(&t.admin)
        .await
        .unwrap();
    for d in details {
        let text = d.to_string();
        assert!(
            !text.contains("example.com") && !text.contains('@'),
            "personal data in audit details: {text}"
        );
    }
}

#[sqlx::test(migrations = "../db/migrations")]
async fn notifications_carry_no_personal_data(opts: PgPoolOptions, conn: PgConnectOptions) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let s = aged_session();
    let res = send(
        &t.public,
        post_json(
            "/v1/review-requests",
            &review_body(&s),
            &s.csrf_token,
            "203.0.113.70",
        ),
    )
    .await;
    let id: Uuid = res.body["requestId"].as_str().unwrap().parse().unwrap();
    let (subject, body) =
        actevidence_api::jobs::notification_text("lead_received", id, "http://staff/queue");
    for text in [&subject, &body] {
        for pii in [
            "Ada",
            "Lovelace",
            "ada@example.com",
            "Example Ltd",
            "example.com",
        ] {
            assert!(!text.contains(pii), "notification contains {pii}");
        }
    }
    assert!(body.contains(&id.to_string()));
}
