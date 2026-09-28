//! ActEvidence Verified, database level: role boundaries, the issued-report lifecycle, the anchor
//! state machine (one transaction in flight, lease takeover, expiry before any rebuild), immutability
//! and retention. Every call runs as the real role.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use actevidence_api::{config::TurnstileMode, crypto::sha256};
use common::*;
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use uuid::Uuid;

const NETWORK: &str = "testnet";
const ISSUER: &str = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const W1: &str = "anchor-1:host-a";
const W2: &str = "anchor-2:host-b";
const ENVELOPE: &str = "AAAAAgAAAAA=";

struct V {
    t: TestApp,
    worker: PgPool,
}

async fn setup(opts: PgPoolOptions, conn: PgConnectOptions) -> V {
    let worker = role_pool(&opts, &conn, "ae_anchor_worker").await;
    V {
        t: app(opts, conn, TurnstileMode::Disabled).await,
        worker,
    }
}

fn sqlstate(r: &Result<impl Sized, sqlx::Error>) -> Option<String> {
    match r {
        Err(sqlx::Error::Database(e)) => e.code().map(|c| c.into_owned()),
        _ => None,
    }
}

fn denied<T>(r: Result<T, sqlx::Error>) -> bool {
    sqlstate(&r).as_deref() == Some("42501")
}

fn pdf(tag: &str) -> Vec<u8> {
    format!("%PDF-1.7\n% ActEvidence test report {tag}\n%%EOF\n").into_bytes()
}

fn public_id(n: u8) -> String {
    format!("7k2m9x4p0q{n:02}")
}

fn tx(n: u8) -> String {
    hex::encode(sha256(&[n]))
}

async fn reserve(v: &V, pid: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "SELECT app.reserve_issued_report($1, $2, 'Article 50 review', 'ref-1', NULL, 'staff')",
    )
    .bind(id)
    .bind(pid)
    .execute(&v.t.state.staff_db)
    .await
    .unwrap();
    id
}

async fn issue(v: &V, pid: &str, content: &[u8], confirmed: bool) -> Result<(), sqlx::Error> {
    sqlx::query("SELECT app.issue_report_pdf($1, 'staff', $2, $3, $4, true, $5, $6, $7, 2)")
        .bind(pid)
        .bind(content)
        .bind(&sha256(content)[..])
        .bind(confirmed)
        .bind(Uuid::now_v7())
        .bind(NETWORK)
        .bind(ISSUER)
        .execute(&v.t.state.staff_db)
        .await
        .map(|_| ())
}

/// Reserve and issue in one step; returns the anchor id.
async fn issued(v: &V, n: u8) -> Uuid {
    let pid = public_id(n);
    reserve(v, &pid).await;
    issue(v, &pid, &pdf(&pid), true).await.unwrap();
    sqlx::query_scalar("SELECT a.id FROM app.anchors a JOIN app.issued_reports r ON r.id = a.issued_report_id WHERE r.public_id = $1")
        .bind(&pid)
        .fetch_one(&v.t.admin)
        .await
        .unwrap()
}

#[derive(sqlx::FromRow, Debug)]
struct Claim {
    anchor_id: Uuid,
    public_id: String,
    sha256: Vec<u8>,
    state: String,
    attempts: i32,
    tx_hash: Option<String>,
}

async fn claim(v: &V, worker: &str) -> Option<Claim> {
    sqlx::query_as("SELECT anchor_id, public_id, sha256, state, attempts, tx_hash FROM app.claim_anchor_job($1, $2, $3, 60)")
        .bind(worker)
        .bind(NETWORK)
        .bind(ISSUER)
        .fetch_optional(&v.worker)
        .await
        .unwrap()
}

async fn record(v: &V, anchor: Uuid, worker: &str, tx_hash: &str) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT app.record_anchor_tx($1, $2, $3, 1234567, 100, now() + interval '120 seconds', $4)",
    )
    .bind(anchor)
    .bind(worker)
    .bind(tx_hash)
    .bind(ENVELOPE)
    .fetch_one(&v.worker)
    .await
}

async fn worker_call(
    v: &V,
    sql: &'static str,
    anchor: Uuid,
    worker: &str,
    tx_hash: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(sql)
        .bind(anchor)
        .bind(worker)
        .bind(tx_hash)
        .execute(&v.worker)
        .await
        .map(|_| ())
}

const SUBMITTED: &str = "SELECT app.mark_anchor_submitted($1, $2, $3)";
const CONFIRM: &str = "SELECT app.confirm_anchor($1, $2, $3, 424242, now())";
const EXPIRE: &str = "SELECT app.expire_anchor_tx($1, $2, $3, 'tx_expired')";

async fn anchor_state(v: &V, anchor: Uuid) -> (String, Option<String>, i32) {
    sqlx::query_as("SELECT state, tx_hash, attempts FROM app.anchors WHERE id = $1")
        .bind(anchor)
        .fetch_one(&v.t.admin)
        .await
        .unwrap()
}

/// Test-only clock control, as the superuser: the lease or the transaction's max_time is in the past.
async fn expire_lease(v: &V, anchor: Uuid) {
    sqlx::query(
        "UPDATE app.anchors SET lease_expires_at = now() - interval '1 second' WHERE id = $1",
    )
    .bind(anchor)
    .execute(&v.t.admin)
    .await
    .unwrap();
}

async fn pass_max_time(v: &V, anchor: Uuid) {
    sqlx::query("UPDATE app.anchors SET max_time = now() - interval '31 seconds', run_after = now() WHERE id = $1")
        .bind(anchor)
        .execute(&v.t.admin)
        .await
        .unwrap();
}

#[derive(sqlx::FromRow)]
struct Lookup {
    public_id: String,
    status: String,
    revoked_reason: Option<String>,
    anchor_state: String,
    tx_hash: Option<String>,
    ledger: Option<i64>,
}

async fn lookup_id(v: &V, pid: &str) -> Option<Lookup> {
    sqlx::query_as("SELECT public_id, status, revoked_reason, anchor_state, tx_hash, ledger FROM app.verification_lookup($1, NULL)")
        .bind(pid)
        .fetch_optional(&v.t.state.public_db)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "../db/migrations")]
async fn roles_are_scoped(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    // (table, select, delete, update): static SQL only (sqlx refuses dynamic strings).
    let tables: [(&str, &str, &str, &str); 4] = [
        (
            "issued_reports",
            "SELECT * FROM app.issued_reports",
            "DELETE FROM app.issued_reports",
            "UPDATE app.issued_reports SET created_at = now()",
        ),
        (
            "report_files",
            "SELECT * FROM app.report_files",
            "DELETE FROM app.report_files",
            "UPDATE app.report_files SET created_at = now()",
        ),
        (
            "anchors",
            "SELECT * FROM app.anchors",
            "DELETE FROM app.anchors",
            "UPDATE app.anchors SET created_at = now()",
        ),
        (
            "anchor_attempts",
            "SELECT * FROM app.anchor_attempts",
            "DELETE FROM app.anchor_attempts",
            "UPDATE app.anchor_attempts SET created_at = now()",
        ),
    ];

    for (t, select, delete, update) in tables {
        for (role, db) in [
            ("public", &v.t.state.public_db),
            ("worker", &v.worker),
            ("maintenance", &v.t.state.maintenance_db),
            ("engine", &v.t.state.engine_db),
        ] {
            assert!(
                denied(sqlx::query(select).execute(db).await),
                "{role} must not read {t}"
            );
        }
        // Staff reads, but writes only through the functions.
        sqlx::query(select)
            .execute(&v.t.state.staff_db)
            .await
            .unwrap();
        for stmt in [delete, update] {
            assert!(
                denied(sqlx::query(stmt).execute(&v.t.state.staff_db).await),
                "staff: {stmt}"
            );
        }
    }
    assert!(denied(
        sqlx::query("INSERT INTO app.issued_reports (id, public_id, title, reserved_by) VALUES (gen_random_uuid(), '0000000000aa', 't', 's')")
            .execute(&v.t.state.staff_db)
            .await
    ));

    // The worker: queue functions only; no audit log, no staff functions, no lookup.
    assert!(denied(
        sqlx::query("SELECT * FROM app.audit_log")
            .execute(&v.worker)
            .await
    ));
    assert!(denied(
        sqlx::query("SELECT app.requeue_anchor('0000000000aa', 'x')")
            .execute(&v.worker)
            .await
    ));
    assert!(denied(
        sqlx::query("SELECT app.reserve_issued_report(gen_random_uuid(), '0000000000aa', 't', '', NULL, 'x')")
            .execute(&v.worker)
            .await
    ));
    assert!(claim(&v, W1).await.is_none());

    // Public: the lookup only.
    assert!(lookup_id(&v, "0000000000aa").await.is_none());
    assert!(denied(
        sqlx::query("SELECT * FROM app.claim_anchor_job('w', 'testnet', 'G', 60)")
            .execute(&v.t.state.public_db)
            .await
    ));
    assert!(denied(
        sqlx::query("SELECT app.revoke_issued_report('0000000000aa', 'x', 'reason')")
            .execute(&v.t.state.public_db)
            .await
    ));
    // Staff cannot drive the chain side.
    assert!(denied(
        sqlx::query("SELECT * FROM app.claim_anchor_job('w', 'testnet', 'G', 60)")
            .execute(&v.t.state.staff_db)
            .await
    ));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn reserve_issue_and_lookup(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    let pid = public_id(1);
    let id = reserve(&v, &pid).await;
    assert!(
        lookup_id(&v, &pid).await.is_none(),
        "a reservation is not public"
    );

    let content = pdf("one");
    // The staff checklist confirmation is required.
    assert_eq!(
        sqlstate(&issue(&v, &pid, &content, false).await).as_deref(),
        Some("AE422")
    );
    // The API's hash must match the bytes.
    let wrong =
        sqlx::query("SELECT app.issue_report_pdf($1, 'staff', $2, $3, true, NULL, $4, $5, $6, 2)")
            .bind(&pid)
            .bind(&content)
            .bind(&sha256(b"other")[..])
            .bind(Uuid::now_v7())
            .bind(NETWORK)
            .bind(ISSUER)
            .execute(&v.t.state.staff_db)
            .await;
    assert_eq!(sqlstate(&wrong).as_deref(), Some("AE422"));
    // Not a PDF.
    assert_eq!(
        sqlstate(&issue(&v, &pid, b"GIF89a not a pdf", true).await).as_deref(),
        Some("23514")
    );

    issue(&v, &pid, &content, true).await.unwrap();
    let l = lookup_id(&v, &pid).await.unwrap();
    assert_eq!(
        (
            l.public_id.as_str(),
            l.status.as_str(),
            l.anchor_state.as_str()
        ),
        (pid.as_str(), "active", "pending")
    );
    assert!(
        l.tx_hash.is_none() && l.ledger.is_none(),
        "no chain details before confirmation"
    );
    let by_hash: Option<String> =
        sqlx::query_scalar("SELECT public_id FROM app.verification_lookup(NULL, $1)")
            .bind(&sha256(&content)[..])
            .fetch_optional(&v.t.state.public_db)
            .await
            .unwrap();
    assert_eq!(by_hash.as_deref(), Some(pid.as_str()));
    // Exactly one of the two keys.
    let both: Option<String> =
        sqlx::query_scalar("SELECT public_id FROM app.verification_lookup($1, $2)")
            .bind(&pid)
            .bind(&sha256(&content)[..])
            .fetch_optional(&v.t.state.public_db)
            .await
            .unwrap();
    assert!(both.is_none());

    // Once issued, the reservation is spent; the same PDF cannot be issued under another ID.
    assert_eq!(
        sqlstate(&issue(&v, &pid, &pdf("two"), true).await).as_deref(),
        Some("AE409")
    );
    let other = public_id(2);
    reserve(&v, &other).await;
    assert_eq!(
        sqlstate(&issue(&v, &other, &content, true).await).as_deref(),
        Some("AE409")
    );

    // Stored bytes are the uploaded bytes, and the index row, file and queued anchor exist.
    let stored: Vec<u8> =
        sqlx::query_scalar("SELECT content FROM app.report_files WHERE issued_report_id = $1")
            .bind(id)
            .fetch_one(&v.t.state.staff_db)
            .await
            .unwrap();
    assert_eq!(stored, content);
    let actions: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM app.audit_log WHERE action LIKE 'issued_report.%' OR action LIKE 'anchor.%' ORDER BY id",
    )
    .fetch_all(&v.t.admin)
    .await
    .unwrap();
    assert_eq!(
        actions,
        [
            "issued_report.reserved",
            "issued_report.issued",
            "anchor.queued",
            "issued_report.reserved"
        ]
    );
    // A reserved public_id collision is a unique violation (the API draws again).
    let dup = sqlx::query(
        "SELECT app.reserve_issued_report(gen_random_uuid(), $1, 't', '', NULL, 'staff')",
    )
    .bind(&pid)
    .execute(&v.t.state.staff_db)
    .await;
    assert_eq!(sqlstate(&dup).as_deref(), Some("23505"));
    // Malformed IDs are refused by the table.
    let bad = sqlx::query("SELECT app.reserve_issued_report(gen_random_uuid(), 'ILOU00000000', 't', '', NULL, 'staff')")
        .execute(&v.t.state.staff_db)
        .await;
    assert_eq!(sqlstate(&bad).as_deref(), Some("23514"));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn files_and_index_are_immutable(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    issued(&v, 1).await;
    let pid = public_id(1);
    let admin = &v.t.admin;
    // Even the owner cannot change or delete the bytes, or the hash and ID of an issued report.
    for stmt in [
        "UPDATE app.report_files SET content = '\\x255044462d00'::bytea",
        "DELETE FROM app.report_files",
        "TRUNCATE app.report_files",
        "UPDATE app.issued_reports SET sha256 = sha256('x')",
        "UPDATE app.issued_reports SET public_id = '0000000000zz'",
        "UPDATE app.issued_reports SET title = 'changed'",
        "DELETE FROM app.issued_reports",
        "DELETE FROM app.anchors",
        "TRUNCATE app.anchors, app.issued_reports CASCADE",
    ] {
        assert!(
            sqlx::query(stmt).execute(admin).await.is_err(),
            "must fail: {stmt}"
        );
    }
    // An unused reservation can be deleted.
    let spare = public_id(9);
    reserve(&v, &spare).await;
    sqlx::query("DELETE FROM app.issued_reports WHERE public_id = $1")
        .bind(&spare)
        .execute(admin)
        .await
        .unwrap();

    // Revocation: a reason is required, it is shown publicly, and it is final.
    let revoke = |reason: &'static str| {
        sqlx::query("SELECT app.revoke_issued_report($1, 'staff', $2)")
            .bind(pid.clone())
            .bind(reason)
            .execute(&v.t.state.staff_db)
    };
    assert_eq!(sqlstate(&revoke("  ").await).as_deref(), Some("AE422"));
    revoke("Superseded by a corrected report").await.unwrap();
    assert_eq!(sqlstate(&revoke("again").await).as_deref(), Some("AE409"));
    let l = lookup_id(&v, &pid).await.unwrap();
    assert_eq!(l.status, "revoked");
    assert_eq!(
        l.revoked_reason.as_deref(),
        Some("Superseded by a corrected report")
    );
    assert!(sqlx::query("UPDATE app.issued_reports SET status = 'active', revoked_at = NULL, revoked_by = NULL, revoked_reason = NULL")
        .execute(admin)
        .await
        .is_err());
}

#[sqlx::test(migrations = "../db/migrations")]
async fn anchor_happy_path(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    let anchor = issued(&v, 1).await;

    let c = claim(&v, W1).await.unwrap();
    assert_eq!(
        (c.anchor_id, c.state.as_str(), c.attempts),
        (anchor, "building", 0)
    );
    assert_eq!(c.public_id, public_id(1));
    assert_eq!(c.sha256, sha256(&pdf(&public_id(1))).to_vec());
    assert!(c.tx_hash.is_none());

    // Recorded before it is submitted.
    assert_eq!(record(&v, anchor, W1, &tx(1)).await.unwrap(), 1);
    assert_eq!(
        anchor_state(&v, anchor).await,
        ("building".into(), Some(tx(1)), 1)
    );
    // One transaction per job at a time.
    assert_eq!(
        sqlstate(&record(&v, anchor, W1, &tx(2)).await).as_deref(),
        Some("AE409")
    );
    // Not before max_time has passed.
    assert_eq!(
        sqlstate(&worker_call(&v, EXPIRE, anchor, W1, &tx(1)).await).as_deref(),
        Some("AE409")
    );

    worker_call(&v, SUBMITTED, anchor, W1, &tx(1))
        .await
        .unwrap();
    worker_call(&v, SUBMITTED, anchor, W1, &tx(1))
        .await
        .unwrap(); // idempotent
    assert_eq!(
        sqlstate(&worker_call(&v, CONFIRM, anchor, W1, &tx(9)).await).as_deref(),
        Some("AE409")
    );
    worker_call(&v, CONFIRM, anchor, W1, &tx(1)).await.unwrap();

    let l = lookup_id(&v, &public_id(1)).await.unwrap();
    assert_eq!(
        (l.anchor_state.as_str(), l.tx_hash.clone(), l.ledger),
        ("confirmed", Some(tx(1)), Some(424_242))
    );
    let outcome: String =
        sqlx::query_scalar("SELECT outcome FROM app.anchor_attempts WHERE anchor_id = $1")
            .bind(anchor)
            .fetch_one(&v.t.admin)
            .await
            .unwrap();
    assert_eq!(outcome, "confirmed");
    // Frozen once confirmed, even for the owner; attempts are append-only.
    assert!(
        sqlx::query("UPDATE app.anchors SET run_after = now()")
            .execute(&v.t.admin)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("UPDATE app.anchor_attempts SET tx_hash = repeat('0', 64)")
            .execute(&v.t.admin)
            .await
            .is_err()
    );
    assert!(
        sqlx::query("DELETE FROM app.anchor_attempts")
            .execute(&v.t.admin)
            .await
            .is_err()
    );
    // The lease is gone: the worker can do nothing more with it.
    assert_eq!(
        sqlstate(&worker_call(&v, SUBMITTED, anchor, W1, &tx(1)).await).as_deref(),
        Some("AE409")
    );
    assert!(claim(&v, W1).await.is_none());

    let actions: Vec<String> =
        sqlx::query_scalar("SELECT action FROM app.audit_log WHERE entity_id = $1 ORDER BY id")
            .bind(anchor)
            .fetch_all(&v.t.admin)
            .await
            .unwrap();
    assert_eq!(
        actions,
        [
            "anchor.queued",
            "anchor.claimed",
            "anchor.tx_recorded",
            "anchor.submitted",
            "anchor.confirmed"
        ]
    );
}

#[sqlx::test(migrations = "../db/migrations")]
async fn one_transaction_in_flight_and_lease_takeover(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    let first = issued(&v, 1).await;
    let second = issued(&v, 2).await;

    let c = claim(&v, W1).await.unwrap();
    assert_eq!(c.anchor_id, first);
    record(&v, first, W1, &tx(1)).await.unwrap();
    worker_call(&v, SUBMITTED, first, W1, &tx(1)).await.unwrap();
    // While it is in flight with a live lease, nobody gets any job, not even the queued one.
    assert!(claim(&v, W2).await.is_none());
    assert!(claim(&v, W1).await.is_none());

    // The holder stops; its lease expires. The next claim hands over the job in flight (not the queued
    // one), with its tx_hash, so the new holder checks the chain first.
    expire_lease(&v, first).await;
    let c = claim(&v, W2).await.unwrap();
    assert_eq!(
        (c.anchor_id, c.state.as_str(), c.tx_hash.clone()),
        (first, "submitted", Some(tx(1)))
    );
    // The old holder is locked out.
    assert_eq!(
        sqlstate(&worker_call(&v, CONFIRM, first, W1, &tx(1)).await).as_deref(),
        Some("AE409")
    );
    let hb = sqlx::query("SELECT app.heartbeat_anchor_job($1, $2, 60)")
        .bind(first)
        .bind(W1)
        .execute(&v.worker)
        .await;
    assert_eq!(sqlstate(&hb).as_deref(), Some("AE409"));
    // The new holder cannot build a second transaction for it, or fail it, while one is in flight.
    assert_eq!(
        sqlstate(&record(&v, first, W2, &tx(2)).await).as_deref(),
        Some("AE409")
    );
    let fail = sqlx::query("SELECT app.fail_anchor($1, $2, 'fee_above_cap')")
        .bind(first)
        .bind(W2)
        .execute(&v.worker)
        .await;
    assert_eq!(sqlstate(&fail).as_deref(), Some("AE409"));

    // Found on chain: confirmed. Only then does the queued job move.
    worker_call(&v, CONFIRM, first, W2, &tx(1)).await.unwrap();
    let c = claim(&v, W2).await.unwrap();
    assert_eq!(c.anchor_id, second);
    let takeover: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM app.audit_log WHERE action = 'anchor.lease_taken_over'",
    )
    .fetch_one(&v.t.admin)
    .await
    .unwrap();
    assert_eq!(takeover, 1);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn rebuild_only_after_expiry_then_fail_and_requeue(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let v = setup(opts, conn).await; // max_attempts = 2 (see issue())
    let anchor = issued(&v, 1).await;

    claim(&v, W1).await.unwrap();
    record(&v, anchor, W1, &tx(1)).await.unwrap();
    worker_call(&v, SUBMITTED, anchor, W1, &tx(1))
        .await
        .unwrap();
    // Not found on chain, and max_time (plus the margin) has passed: released for a rebuild.
    pass_max_time(&v, anchor).await;
    let state: String = sqlx::query_scalar("SELECT app.expire_anchor_tx($1, $2, $3, 'tx_expired')")
        .bind(anchor)
        .bind(W1)
        .bind(tx(1))
        .fetch_one(&v.worker)
        .await
        .unwrap();
    assert_eq!(state, "queued");
    assert_eq!(anchor_state(&v, anchor).await, ("queued".into(), None, 1));

    // Backoff: not claimable yet.
    assert!(claim(&v, W1).await.is_none());
    sqlx::query("UPDATE app.anchors SET run_after = now() WHERE id = $1")
        .bind(anchor)
        .execute(&v.t.admin)
        .await
        .unwrap();
    claim(&v, W1).await.unwrap();
    // A fresh transaction (new hash); the expired one can never come back.
    assert_eq!(
        sqlstate(&record(&v, anchor, W1, &tx(1)).await).as_deref(),
        Some("23505")
    );
    assert_eq!(record(&v, anchor, W1, &tx(2)).await.unwrap(), 2);
    pass_max_time(&v, anchor).await;
    worker_call(&v, EXPIRE, anchor, W1, &tx(2)).await.unwrap();
    assert_eq!(anchor_state(&v, anchor).await, ("failed".into(), None, 2));
    let outcomes: Vec<(i32, String)> = sqlx::query_as(
        "SELECT attempt, outcome FROM app.anchor_attempts WHERE anchor_id = $1 ORDER BY attempt",
    )
    .bind(anchor)
    .fetch_all(&v.t.admin)
    .await
    .unwrap();
    assert_eq!(
        outcomes,
        [(1, "expired".to_owned()), (2, "expired".to_owned())]
    );

    // Staff requeue with a fresh budget; attempt numbers keep counting.
    sqlx::query("SELECT app.requeue_anchor($1, 'staff')")
        .bind(public_id(1))
        .execute(&v.t.state.staff_db)
        .await
        .unwrap();
    claim(&v, W1).await.unwrap();
    assert_eq!(record(&v, anchor, W1, &tx(3)).await.unwrap(), 1);
    let n: i32 =
        sqlx::query_scalar("SELECT max(attempt) FROM app.anchor_attempts WHERE anchor_id = $1")
            .bind(anchor)
            .fetch_one(&v.t.admin)
            .await
            .unwrap();
    assert_eq!(n, 3);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn worker_input_is_checked(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    let anchor = issued(&v, 1).await;
    claim(&v, W1).await.unwrap();
    // max_time must be within the next 10 minutes.
    for sql in [
        "SELECT app.record_anchor_tx($1, $2, $3, 1, 100, now() - interval '1 second', $4)",
        "SELECT app.record_anchor_tx($1, $2, $3, 1, 100, now() + interval '11 minutes', $4)",
    ] {
        let r = sqlx::query(sql)
            .bind(anchor)
            .bind(W1)
            .bind(tx(1))
            .bind(ENVELOPE)
            .execute(&v.worker)
            .await;
        assert_eq!(sqlstate(&r).as_deref(), Some("AE422"), "{sql}");
    }
    // Malformed hash and envelope are refused by the table.
    assert_eq!(
        sqlstate(&record(&v, anchor, W1, "ABC").await).as_deref(),
        Some("23514")
    );
    let r = sqlx::query("SELECT app.record_anchor_tx($1, $2, $3, 1, 100, now() + interval '2 minutes', 'not base64!')")
        .bind(anchor)
        .bind(W1)
        .bind(tx(1))
        .execute(&v.worker)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("23514"));
    // Error codes are machine codes only.
    let r = sqlx::query("SELECT app.fail_anchor($1, $2, 'Fee was 5000 stroops')")
        .bind(anchor)
        .bind(W1)
        .execute(&v.worker)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("23514"));
    let r = sqlx::query("SELECT * FROM app.claim_anchor_job('bad worker id', 'testnet', $1, 60)")
        .bind(ISSUER)
        .execute(&v.worker)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("AE422"));
    // With nothing in flight, a job can be failed (fee above the cap), and staff can requeue it.
    sqlx::query("SELECT app.fail_anchor($1, $2, 'fee_above_cap')")
        .bind(anchor)
        .bind(W1)
        .execute(&v.worker)
        .await
        .unwrap();
    assert_eq!(anchor_state(&v, anchor).await.0, "failed");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn concurrent_claims_and_issues_do_not_double_anchor(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let v = setup(opts.clone(), conn.clone()).await;
    for n in 1..=3 {
        issued(&v, n).await;
    }
    // Eight workers race: exactly one gets a job.
    let mut race = tokio::task::JoinSet::new();
    for i in 0..8 {
        let db = role_pool(&opts, &conn, "ae_anchor_worker").await;
        race.spawn(async move {
            sqlx::query_scalar::<_, Uuid>(
                "SELECT anchor_id FROM app.claim_anchor_job($1, $2, $3, 60)",
            )
            .bind(format!("w{i}:race"))
            .bind(NETWORK)
            .bind(ISSUER)
            .fetch_optional(&db)
            .await
            .unwrap()
        });
    }
    let claims = race.join_all().await;
    assert_eq!(claims.iter().flatten().count(), 1);
    let in_flight: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM app.anchors WHERE state IN ('building', 'submitted')",
    )
    .fetch_one(&v.t.admin)
    .await
    .unwrap();
    assert_eq!(in_flight, 1);

    // The same PDF uploaded concurrently under several reservations: exactly one report, one anchor.
    let content = pdf("concurrent");
    let mut uploads = tokio::task::JoinSet::new();
    for n in 10..16 {
        let pid = public_id(n);
        reserve(&v, &pid).await;
        let db = role_pool(&opts, &conn, "ae_api_staff").await;
        let content = content.clone();
        uploads.spawn(async move {
            sqlx::query(
                "SELECT app.issue_report_pdf($1, 'staff', $2, $3, true, NULL, $4, $5, $6, 2)",
            )
            .bind(pid)
            .bind(&content)
            .bind(&sha256(&content)[..])
            .bind(Uuid::now_v7())
            .bind(NETWORK)
            .bind(ISSUER)
            .execute(&db)
            .await
        });
    }
    let results = uploads.join_all().await;
    assert_eq!(results.iter().filter(|r| r.is_ok()).count(), 1);
    assert!(
        results
            .iter()
            .filter(|r| r.is_err())
            .all(|r| sqlstate(r).as_deref() == Some("AE409"))
    );
    let (reports, anchors): (i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM app.issued_reports WHERE sha256 = $1), (SELECT count(*) FROM app.anchors a JOIN app.issued_reports r ON r.id = a.issued_report_id WHERE r.sha256 = $1)",
    )
    .bind(&sha256(&content)[..])
    .fetch_one(&v.t.admin)
    .await
    .unwrap();
    assert_eq!((reports, anchors), (1, 1));
}

#[sqlx::test(migrations = "../db/migrations")]
async fn retention_keeps_the_verification_index(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    // A scan request old enough to be purged (6 months without an engagement), with a report.
    let scan = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO app.scan_requests (id, created_at, target_url, target_host, contact_email, consent_at, status_token_hash)
         VALUES ($1, now() - interval '400 days', 'https://example.com/', 'example.com', 'o@example.com', now(), $2)",
    )
    .bind(scan)
    .bind(&sha256(scan.as_bytes())[..])
    .execute(&v.t.admin)
    .await
    .unwrap();
    let report = Uuid::now_v7();
    sqlx::query("INSERT INTO app.reports (id, scan_request_id, version, created_by, content_sha256) VALUES ($1, $2, 1, 'staff', sha256('x'))")
        .bind(report)
        .bind(scan)
        .execute(&v.t.admin)
        .await
        .unwrap();
    let pid = public_id(1);
    let id = Uuid::now_v7();
    sqlx::query("SELECT app.reserve_issued_report($1, $2, 't', '', $3, 'staff')")
        .bind(id)
        .bind(&pid)
        .bind(report)
        .execute(&v.t.state.staff_db)
        .await
        .unwrap();
    issue(&v, &pid, &pdf("kept"), true).await.unwrap();
    let anchor =
        sqlx::query_scalar::<_, Uuid>("SELECT id FROM app.anchors WHERE issued_report_id = $1")
            .bind(id)
            .fetch_one(&v.t.admin)
            .await
            .unwrap();
    claim(&v, W1).await.unwrap();
    record(&v, anchor, W1, &tx(1)).await.unwrap();
    worker_call(&v, CONFIRM, anchor, W1, &tx(1)).await.unwrap();

    sqlx::query("SELECT app.purge_expired(now())")
        .execute(&v.t.state.maintenance_db)
        .await
        .unwrap();

    let gone: i64 = sqlx::query_scalar("SELECT count(*) FROM app.scan_requests WHERE id = $1")
        .bind(scan)
        .fetch_one(&v.t.admin)
        .await
        .unwrap();
    assert_eq!(gone, 0, "the scan request is purged");
    let (report_id, files): (Option<Uuid>, i64) = sqlx::query_as(
        "SELECT r.report_id, (SELECT count(*) FROM app.report_files f WHERE f.issued_report_id = r.id) FROM app.issued_reports r WHERE r.id = $1",
    )
    .bind(id)
    .fetch_one(&v.t.admin)
    .await
    .unwrap();
    assert_eq!(
        (report_id, files),
        (None, 1),
        "index and bytes stay; only the link is cleared"
    );
    let l = lookup_id(&v, &pid).await.unwrap();
    assert_eq!(
        (l.status.as_str(), l.anchor_state.as_str(), l.tx_hash),
        ("active", "confirmed", Some(tx(1)))
    );
}

/// The issued report without the erasure fields and updated_at, the anchor and its attempts, as JSON:
/// everything erasure must leave untouched.
async fn index_snapshot(v: &V, pid: &str) -> serde_json::Value {
    sqlx::query_scalar(
        "SELECT jsonb_build_object(
           'report', to_jsonb(r) - ARRAY['content_erased_at', 'content_erased_by', 'content_erased_reason', 'updated_at'],
           'anchor', to_jsonb(a),
           'attempts', (SELECT jsonb_agg(to_jsonb(x) ORDER BY x.id) FROM app.anchor_attempts x WHERE x.anchor_id = a.id))
         FROM app.issued_reports r JOIN app.anchors a ON a.issued_report_id = r.id WHERE r.public_id = $1",
    )
    .bind(pid)
    .fetch_one(&v.t.admin)
    .await
    .unwrap()
}

#[sqlx::test(migrations = "../db/migrations")]
async fn erasure_removes_only_the_bytes(opts: PgPoolOptions, conn: PgConnectOptions) {
    let v = setup(opts, conn).await;
    let anchor = issued(&v, 1).await;
    let pid = public_id(1);
    claim(&v, W1).await.unwrap();
    record(&v, anchor, W1, &tx(1)).await.unwrap();
    worker_call(&v, CONFIRM, anchor, W1, &tx(1)).await.unwrap();
    let before = index_snapshot(&v, &pid).await;

    let erase = "SELECT app.erase_report_content($1, 'staff', $2)";
    // Only staff, and only through the function.
    for (role, db) in [
        ("public", &v.t.state.public_db),
        ("worker", &v.worker),
        ("maintenance", &v.t.state.maintenance_db),
    ] {
        let r = sqlx::query(erase)
            .bind(&pid)
            .bind("Erasure request")
            .execute(db)
            .await;
        assert!(denied(r), "{role} must not erase");
    }
    assert!(denied(
        sqlx::query("DELETE FROM app.report_files")
            .execute(&v.t.state.staff_db)
            .await
    ));
    assert!(denied(
        sqlx::query("UPDATE app.issued_reports SET content_erased_at = now(), content_erased_by = 's', content_erased_reason = 'xyz'")
            .execute(&v.t.state.staff_db)
            .await
    ));
    // The owner cannot delete the bytes directly either: not without the report marked as erased, and
    // not with the setting alone.
    assert!(
        sqlx::query("DELETE FROM app.report_files")
            .execute(&v.t.admin)
            .await
            .is_err()
    );
    let mut owner = v.t.admin.begin().await.unwrap();
    sqlx::query("SELECT set_config('app.erasing_report', id::text, true) FROM app.issued_reports WHERE public_id = $1")
        .bind(&pid)
        .execute(&mut *owner)
        .await
        .unwrap();
    assert!(
        sqlx::query("DELETE FROM app.report_files")
            .execute(&mut *owner)
            .await
            .is_err()
    );
    owner.rollback().await.unwrap();

    // A reason is required; nothing to erase on a reservation or an unknown ID.
    let r = sqlx::query(erase)
        .bind(&pid)
        .bind(" ")
        .execute(&v.t.state.staff_db)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("AE422"));
    let reserved = public_id(2);
    reserve(&v, &reserved).await;
    let r = sqlx::query(erase)
        .bind(&reserved)
        .bind("Erasure request")
        .execute(&v.t.state.staff_db)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("AE409"));
    let r = sqlx::query(erase)
        .bind("0000000000zz")
        .bind("Erasure request")
        .execute(&v.t.state.staff_db)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("AE404"));

    sqlx::query(erase)
        .bind(&pid)
        .bind("Data subject erasure request, ticket 42")
        .execute(&v.t.state.staff_db)
        .await
        .unwrap();

    // The bytes are gone; the index, the hash, the anchor and its history are untouched.
    let files: i64 = sqlx::query_scalar("SELECT count(*) FROM app.report_files")
        .fetch_one(&v.t.admin)
        .await
        .unwrap();
    assert_eq!(files, 0);
    assert_eq!(index_snapshot(&v, &pid).await, before);

    // The lookup still works, says the content was erased, and never shows the reason.
    let (status, anchor_state, tx_hash, erased): (String, String, Option<String>, Option<time::OffsetDateTime>) =
        sqlx::query_as("SELECT status, anchor_state, tx_hash, content_erased_at FROM app.verification_lookup($1, NULL)")
            .bind(&pid)
            .fetch_one(&v.t.state.public_db)
            .await
            .unwrap();
    assert_eq!(
        (status.as_str(), anchor_state.as_str(), tx_hash),
        ("active", "confirmed", Some(tx(1)))
    );
    assert!(erased.is_some());
    let by_hash: i64 = sqlx::query_scalar("SELECT count(*) FROM app.verification_lookup(NULL, $1)")
        .bind(&sha256(&pdf(&pid))[..])
        .fetch_one(&v.t.state.public_db)
        .await
        .unwrap();
    assert_eq!(by_hash, 1);
    let audit: serde_json::Value = sqlx::query_scalar(
        "SELECT details FROM app.audit_log WHERE action = 'issued_report.content_erased'",
    )
    .fetch_one(&v.t.admin)
    .await
    .unwrap();
    assert!(
        !audit.to_string().contains("ticket 42"),
        "the reason stays out of the audit log"
    );

    // Once only; the erasure record itself is immutable; revocation still works afterwards.
    let r = sqlx::query(erase)
        .bind(&pid)
        .bind("Again")
        .execute(&v.t.state.staff_db)
        .await;
    assert_eq!(sqlstate(&r).as_deref(), Some("AE409"));
    for stmt in [
        "UPDATE app.issued_reports SET content_erased_reason = 'changed' WHERE content_erased_at IS NOT NULL",
        "UPDATE app.issued_reports SET content_erased_at = NULL, content_erased_by = NULL, content_erased_reason = NULL WHERE content_erased_at IS NOT NULL",
    ] {
        assert!(
            sqlx::query(stmt).execute(&v.t.admin).await.is_err(),
            "must fail: {stmt}"
        );
    }
    sqlx::query("SELECT app.revoke_issued_report($1, 'staff', 'Erased at the client''s request')")
        .bind(&pid)
        .execute(&v.t.state.staff_db)
        .await
        .unwrap();
}
