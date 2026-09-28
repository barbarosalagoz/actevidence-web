//! The anchor worker end to end, against a simulated Stellar RPC and a real signer on a Unix socket, with
//! the real database roles: the happy path, the fee cap, recovery after a worker stops (found on chain:
//! confirmed without resubmitting; not found after max_time: rebuilt with a fresh sequence number),
//! a signer refusal, and one transaction in flight under concurrency.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use std::{
    collections::HashMap,
    os::unix::fs::PermissionsExt,
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering},
    },
    time::Duration,
};

use actevidence_api::{
    anchor::worker::{Outcome, Worker, WorkerConfig},
    chain::rpc::Rpc,
};
use actevidence_stellar::{AccountId, Keypair, Network, TESTNET_PASSPHRASE, hex_lower};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use common::*;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use stellar_xdr::{LedgerEntryData, LedgerHeader, Limits, ReadXdr, TransactionEnvelope, WriteXdr};
use uuid::Uuid;
use wiremock::{Mock, MockServer, Request, Respond, ResponseTemplate, matchers::method};

fn now() -> i64 {
    time::OffsetDateTime::now_utc().unix_timestamp()
}

fn issuer_key() -> Keypair {
    Keypair::from_seed(&[1; 32])
}

fn anchor_key() -> Keypair {
    Keypair::from_seed(&[2; 32])
}

fn network() -> Network {
    Network::new(TESTNET_PASSPHRASE).unwrap()
}

/// What happens to a submitted transaction.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum OnSend {
    Apply,
    /// Accepted (PENDING) but lost: it never reaches a ledger.
    Lose,
}

/// A simulated chain behind the RPC endpoint.
struct Chain {
    fee_p90: AtomicU32,
    on_send: Mutex<OnSend>,
    sequence: Mutex<i64>,
    /// tx hash -> (envelope, ledger, close time, success)
    applied: Mutex<HashMap<String, (String, u32, i64)>>,
    sends: AtomicUsize,
    /// Latest ledger close time override (None: now).
    close_time: Mutex<Option<i64>>,
}

impl Chain {
    fn new() -> Arc<Self> {
        Arc::new(Self {
            fee_p90: AtomicU32::new(100),
            on_send: Mutex::new(OnSend::Apply),
            sequence: Mutex::new(1_000),
            applied: Mutex::new(HashMap::new()),
            sends: AtomicUsize::new(0),
            close_time: Mutex::new(None),
        })
    }
    fn close(&self) -> i64 {
        self.close_time.lock().unwrap().unwrap_or_else(now)
    }
}

struct Rpcsim(Arc<Chain>);

impl Respond for Rpcsim {
    fn respond(&self, req: &Request) -> ResponseTemplate {
        let body: Value = serde_json::from_slice(&req.body).unwrap();
        let c = &self.0;
        let ledger = 5_000u32;
        let result = match body["method"].as_str().unwrap() {
            "getNetwork" => json!({ "passphrase": TESTNET_PASSPHRASE, "protocolVersion": 28 }),
            "getLatestLedger" => {
                let h = LedgerHeader {
                    ledger_seq: ledger,
                    base_fee: 100,
                    ..Default::default()
                };
                json!({ "id": "00", "protocolVersion": 28, "sequence": ledger, "closeTime": c.close().to_string(),
                        "headerXdr": B64.encode(h.to_xdr(Limits::none()).unwrap()), "metadataXdr": "" })
            }
            "getFeeStats" => {
                json!({ "inclusionFee": { "p90": c.fee_p90.load(Ordering::SeqCst).to_string() }, "latestLedger": ledger })
            }
            "getLedgerEntries" => {
                let e = LedgerEntryData::Account(stellar_xdr::AccountEntry {
                    seq_num: stellar_xdr::SequenceNumber(*c.sequence.lock().unwrap()),
                    ..Default::default()
                });
                json!({ "latestLedger": ledger, "entries": [{ "key": "", "xdr": B64.encode(e.to_xdr(Limits::none()).unwrap()), "lastModifiedLedgerSeq": 1 }] })
            }
            "sendTransaction" => {
                c.sends.fetch_add(1, Ordering::SeqCst);
                let xdr = body["params"]["transaction"].as_str().unwrap().to_owned();
                let env = TransactionEnvelope::from_xdr(B64.decode(&xdr).unwrap(), Limits::none())
                    .unwrap();
                let hash = hex_lower(&env.hash(network().id()).unwrap());
                let TransactionEnvelope::Tx(v1) = &env else {
                    panic!("v1 only")
                };
                let mut seq = c.sequence.lock().unwrap();
                if *c.on_send.lock().unwrap() == OnSend::Apply && v1.tx.seq_num.0 == *seq + 1 {
                    *seq += 1;
                    c.applied
                        .lock()
                        .unwrap()
                        .insert(hash.clone(), (xdr, ledger + 1, now()));
                }
                json!({ "hash": hash, "status": "PENDING", "latestLedger": ledger, "latestLedgerCloseTime": c.close() })
            }
            "getTransaction" => {
                let hash = body["params"]["hash"].as_str().unwrap();
                match c.applied.lock().unwrap().get(hash) {
                    Some((xdr, l, closed)) => {
                        json!({ "status": "SUCCESS", "txHash": hash, "latestLedger": ledger + 2,
                        "latestLedgerCloseTime": c.close().to_string(), "oldestLedger": 1, "oldestLedgerCloseTime": "1",
                        "ledger": l, "createdAt": closed.to_string(), "applicationOrder": 1, "envelopeXdr": xdr })
                    }
                    None => json!({ "status": "NOT_FOUND", "txHash": hash, "latestLedger": ledger,
                        "latestLedgerCloseTime": c.close().to_string(), "oldestLedger": 1, "oldestLedgerCloseTime": "1" }),
                }
            }
            other => panic!("unexpected RPC method {other}"),
        };
        ResponseTemplate::new(200)
            .set_body_json(json!({ "jsonrpc": "2.0", "id": body["id"], "result": result }))
    }
}

/// A mode-700 temp directory, removed on drop.
struct TempDir(PathBuf);
impl TempDir {
    fn new() -> Self {
        static N: AtomicU32 = AtomicU32::new(0);
        let p = std::env::temp_dir().join(format!(
            "ae-worker-test-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        std::fs::create_dir_all(&p).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o700)).unwrap();
        Self(p)
    }
}
impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// A real signer on a Unix socket, in a thread, with its own log.
struct SignerProcess {
    dir: TempDir,
    stop: Arc<AtomicBool>,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl SignerProcess {
    fn start(max_per_hour: usize) -> Self {
        Self::start_with(issuer_key().public(), anchor_key(), max_per_hour)
    }

    fn start_with(issuer: AccountId, key: Keypair, max_per_hour: usize) -> Self {
        use actevidence_anchor_signer::{Limits, Signer, log::SigningLog, server};
        let dir = TempDir::new();
        let listener = server::bind(&dir.0, "signer.sock").unwrap();
        let log = SigningLog::open(&dir.0.join("signing-log.jsonl")).unwrap();
        let limits = Limits {
            max_fee: 10_000,
            max_time_window_secs: 300,
            max_per_hour,
        };
        let mut signer = Signer::new(network(), issuer, key, limits, log);
        let stop = Arc::new(AtomicBool::new(false));
        let s = stop.clone();
        let thread = std::thread::spawn(move || {
            server::serve(&listener, &mut signer, &|| s.load(Ordering::SeqCst)).unwrap()
        });
        Self {
            dir,
            stop,
            thread: Some(thread),
        }
    }
    fn socket(&self) -> PathBuf {
        self.dir.0.join("signer.sock")
    }
    fn signatures(&self) -> usize {
        std::fs::read_to_string(self.dir.0.join("signing-log.jsonl"))
            .unwrap()
            .lines()
            .count()
    }
}

impl Drop for SignerProcess {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        let _ = std::os::unix::net::UnixStream::connect(self.socket());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

struct Setup {
    t: TestApp,
    chain: Arc<Chain>,
    _server: MockServer,
    rpc: Rpc,
    worker_db: PgPool,
}

async fn setup(opts: PgPoolOptions, conn: PgConnectOptions) -> Setup {
    let worker_db = role_pool(&opts, &conn, "ae_anchor_worker").await;
    let t = app(opts, conn, actevidence_api::config::TurnstileMode::Disabled).await;
    let chain = Chain::new();
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(Rpcsim(chain.clone()))
        .mount(&server)
        .await;
    let rpc = Rpc::new(reqwest::Client::new(), server.uri().parse().unwrap());
    Setup {
        t,
        chain,
        _server: server,
        rpc,
        worker_db,
    }
}

fn worker(s: &Setup, signer: &SignerProcess, id: &str) -> Worker {
    Worker::new(
        s.worker_db.clone(),
        s.rpc.clone(),
        WorkerConfig {
            network: network(),
            issuer: issuer_key().public(),
            signer_public: anchor_key().public(),
            signer_socket: signer.socket(),
            max_fee: 10_000,
            worker_id: id.into(),
            lease_secs: 60,
            max_time_offset_secs: 2,
            poll: Duration::from_millis(50),
            confirm_wait: Duration::from_millis(800),
        },
    )
}

/// An issued report with a queued anchor job; returns the anchor id.
async fn queued(s: &Setup, n: u8) -> Uuid {
    queued_for(&s.t, n, &issuer_key().public()).await
}

async fn queued_for(t: &TestApp, n: u8, issuer: &AccountId) -> Uuid {
    let pid = format!("7k2m9x4p0q{n:02}");
    let pdf = format!("%PDF-1.7 worker test {n}").into_bytes();
    sqlx::query(
        "SELECT app.reserve_issued_report(gen_random_uuid(), $1, 'Report', '', NULL, 'staff')",
    )
    .bind(&pid)
    .execute(&t.state.staff_db)
    .await
    .unwrap();
    let anchor = Uuid::now_v7();
    sqlx::query(
        "SELECT app.issue_report_pdf($1, 'staff', $2, $3, true, true, $4, 'testnet', $5, 3)",
    )
    .bind(&pid)
    .bind(&pdf)
    .bind(&Sha256::digest(&pdf)[..])
    .bind(anchor)
    .bind(issuer.to_strkey())
    .execute(&t.state.staff_db)
    .await
    .unwrap();
    anchor
}

async fn state(s: &Setup, anchor: Uuid) -> (String, Option<String>, i32, Option<i64>) {
    sqlx::query_as("SELECT state, tx_hash, attempts, ledger FROM app.anchors WHERE id = $1")
        .bind(anchor)
        .fetch_one(&s.t.admin)
        .await
        .unwrap()
}

#[sqlx::test(migrations = "../db/migrations")]
async fn anchors_a_queued_job(opts: PgPoolOptions, conn: PgConnectOptions) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let anchor = queued(&s, 1).await;
    let w = worker(&s, &signer, "worker-a:1");
    let out = w.process_one().await.unwrap();
    let Outcome::Confirmed { anchor_id, tx_hash } = out else {
        panic!("{out:?}")
    };
    assert_eq!(anchor_id, anchor);
    let (st, hash, attempts, ledger) = state(&s, anchor).await;
    assert_eq!(
        (st.as_str(), hash.as_deref(), attempts, ledger),
        ("confirmed", Some(tx_hash.as_str()), 1, Some(5_001))
    );
    assert_eq!(s.chain.sends.load(Ordering::SeqCst), 1);
    assert_eq!(signer.signatures(), 1);
    // Nothing more to do.
    assert_eq!(w.process_one().await.unwrap(), Outcome::Idle);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn fails_the_job_when_the_fee_is_above_the_cap(opts: PgPoolOptions, conn: PgConnectOptions) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let anchor = queued(&s, 1).await;
    s.chain.fee_p90.store(20_000, Ordering::SeqCst);
    let out = worker(&s, &signer, "worker-a:1")
        .process_one()
        .await
        .unwrap();
    assert_eq!(
        out,
        Outcome::Failed {
            anchor_id: anchor,
            error: "fee_above_cap".into()
        }
    );
    assert_eq!(state(&s, anchor).await.0, "failed");
    assert_eq!(signer.signatures(), 0, "nothing is signed above the cap");
    assert_eq!(s.chain.sends.load(Ordering::SeqCst), 0);
}

async fn expire_lease(s: &Setup, anchor: Uuid) {
    sqlx::query(
        "UPDATE app.anchors SET lease_expires_at = now() - interval '1 second' WHERE id = $1",
    )
    .bind(anchor)
    .execute(&s.t.admin)
    .await
    .unwrap();
}

#[sqlx::test(migrations = "../db/migrations")]
async fn recovery_finds_the_transaction_on_chain_and_never_resubmits(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let anchor = queued(&s, 1).await;
    // Worker A submits, but the transaction is not visible before A gives up (A then "crashes").
    *s.chain.on_send.lock().unwrap() = OnSend::Lose;
    let out = worker(&s, &signer, "worker-a:1")
        .process_one()
        .await
        .unwrap();
    assert_eq!(out, Outcome::Waiting { anchor_id: anchor });
    let (st, hash, _, _) = state(&s, anchor).await;
    assert_eq!(st, "submitted");
    let hash = hash.unwrap();
    // The transaction did land after all (the network applied it late).
    let xdr = {
        // Re-submit the recorded envelope into the simulation only (not through the worker).
        let env: String =
            sqlx::query_scalar("SELECT envelope_xdr FROM app.anchor_attempts WHERE tx_hash = $1")
                .bind(&hash)
                .fetch_one(&s.t.admin)
                .await
                .unwrap();
        env
    };
    s.chain
        .applied
        .lock()
        .unwrap()
        .insert(hash.clone(), (xdr, 5_001, now()));
    let sends = s.chain.sends.load(Ordering::SeqCst);
    // A's lease expires; B takes over and looks the hash up first.
    expire_lease(&s, anchor).await;
    let out = worker(&s, &signer, "worker-b:2")
        .process_one()
        .await
        .unwrap();
    assert_eq!(
        out,
        Outcome::Confirmed {
            anchor_id: anchor,
            tx_hash: hash.clone()
        }
    );
    assert_eq!(
        s.chain.sends.load(Ordering::SeqCst),
        sends,
        "B did not resubmit"
    );
    assert_eq!(signer.signatures(), 1, "B did not sign again");
    assert_eq!(state(&s, anchor).await.0, "confirmed");
}

#[sqlx::test(migrations = "../db/migrations")]
async fn recovery_rebuilds_only_after_the_lost_transaction_expired(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let anchor = queued(&s, 1).await;
    *s.chain.on_send.lock().unwrap() = OnSend::Lose;
    assert_eq!(
        worker(&s, &signer, "worker-a:1")
            .process_one()
            .await
            .unwrap(),
        Outcome::Waiting { anchor_id: anchor }
    );
    let first = state(&s, anchor).await.1.unwrap();

    // B takes over before max_time: not found, but it may still land, so B only waits.
    expire_lease(&s, anchor).await;
    assert_eq!(
        worker(&s, &signer, "worker-b:2")
            .process_one()
            .await
            .unwrap(),
        Outcome::Waiting { anchor_id: anchor }
    );
    assert_eq!(state(&s, anchor).await.1.as_deref(), Some(first.as_str()));

    // Time passes: max_time (+ the database's margin) is over, and the chain's latest ledger closed
    // after it. The lost transaction can no longer be applied.
    tokio::time::sleep(Duration::from_secs(3)).await; // the signer's own clock passes max_time
    sqlx::query("UPDATE app.anchors SET max_time = now() - interval '31 seconds', lease_expires_at = now() - interval '1 second' WHERE id = $1")
        .bind(anchor)
        .execute(&s.t.admin)
        .await
        .unwrap();
    *s.chain.close_time.lock().unwrap() = Some(now() + 5);
    let out = worker(&s, &signer, "worker-b:2")
        .process_one()
        .await
        .unwrap();
    assert_eq!(out, Outcome::Requeued { anchor_id: anchor });
    sqlx::query("UPDATE app.anchors SET run_after = now() WHERE id = $1")
        .bind(anchor)
        .execute(&s.t.admin)
        .await
        .unwrap();

    // Rebuilt with a fresh sequence number and applied: exactly one anchor on chain.
    *s.chain.close_time.lock().unwrap() = None;
    *s.chain.on_send.lock().unwrap() = OnSend::Apply;
    let out = worker(&s, &signer, "worker-b:2")
        .process_one()
        .await
        .unwrap();
    let Outcome::Confirmed { tx_hash, .. } = out else {
        panic!("{out:?}")
    };
    assert_ne!(tx_hash, first);
    assert_eq!(
        s.chain.applied.lock().unwrap().len(),
        1,
        "one anchor on chain, never two"
    );
    assert_eq!(state(&s, anchor).await.2, 2);
    assert_eq!(signer.signatures(), 2);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn a_signer_refusal_leaves_the_job_for_a_later_retry(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(0); // the hourly cap is reached
    let anchor = queued(&s, 1).await;
    let out = worker(&s, &signer, "worker-a:1")
        .process_one()
        .await
        .unwrap();
    assert_eq!(
        out,
        Outcome::SignerRefused {
            anchor_id: anchor,
            code: "rate_limited".into()
        }
    );
    let (st, hash, attempts, _) = state(&s, anchor).await;
    assert_eq!(
        (st.as_str(), hash, attempts),
        ("building", None, 0),
        "not failed; retried once the lease expires"
    );
    assert_eq!(s.chain.sends.load(Ordering::SeqCst), 0);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn concurrent_workers_keep_one_transaction_in_flight(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let a = queued(&s, 1).await;
    let b = queued(&s, 2).await;
    *s.chain.on_send.lock().unwrap() = OnSend::Lose; // keep the first one in flight
    let w1 = worker(&s, &signer, "worker-a:1");
    let w2 = worker(&s, &signer, "worker-b:2");
    let (o1, o2) = tokio::join!(w1.process_one(), w2.process_one());
    let outs = [o1.unwrap(), o2.unwrap()];
    assert_eq!(
        outs.iter().filter(|o| **o == Outcome::Idle).count(),
        1,
        "{outs:?}"
    );
    let in_flight: i64 =
        sqlx::query_scalar("SELECT count(*) FROM app.anchors WHERE tx_hash IS NOT NULL")
            .fetch_one(&s.t.admin)
            .await
            .unwrap();
    assert_eq!(in_flight, 1);
    assert_eq!(signer.signatures(), 1);
    let _ = (a, b);
}

#[test]
fn only_testnet() {
    assert!(
        actevidence_stellar::testnet_only(
            "mainnet",
            "Public Global Stellar Network ; September 2015"
        )
        .is_err()
    );
    let _: AccountId = issuer_key().public();
}

/// A signer that answers with a valid anchor envelope for another report (a compromised or buggy
/// signer): the worker must not record or submit it.
fn fake_signer_with_wrong_memo() -> (TempDir, std::thread::JoinHandle<()>) {
    use std::io::{BufRead, BufReader, Write};
    let dir = TempDir::new();
    let listener = std::os::unix::net::UnixListener::bind(dir.0.join("signer.sock")).unwrap();
    let handle = std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut line = String::new();
        BufReader::new(&stream).read_line(&mut line).unwrap();
        let req: Value = serde_json::from_str(&line).unwrap();
        let params = actevidence_stellar::AnchorParams {
            source: issuer_key().public(),
            sequence: req["sequence"].as_i64().unwrap(),
            fee: u32::try_from(req["fee"].as_u64().unwrap()).unwrap(),
            max_time: req["max_time"].as_u64().unwrap(),
            memo_hash: [0xee; 32], // not the report's hash
        };
        let s = actevidence_stellar::sign_anchor(&network(), &params, &anchor_key()).unwrap();
        let reply = json!({ "ok": true, "tx_hash": s.hash_hex(), "envelope_xdr": s.envelope_xdr })
            .to_string();
        (&stream)
            .write_all(format!("{reply}\n").as_bytes())
            .unwrap();
    });
    (dir, handle)
}

#[sqlx::test(migrations = "../db/migrations")]
async fn a_wrong_signature_is_never_recorded_or_submitted(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let anchor = queued(&s, 1).await;
    let (dir, handle) = fake_signer_with_wrong_memo();
    let mut w = worker(&s, &SignerProcess::start(60), "worker-a:1");
    w = Worker::new(
        s.worker_db.clone(),
        s.rpc.clone(),
        WorkerConfig {
            signer_socket: dir.0.join("signer.sock"),
            ..w.config().clone()
        },
    );
    assert!(w.process_one().await.is_err());
    handle.join().unwrap();
    let (st, hash, attempts, _) = state(&s, anchor).await;
    assert_eq!((st.as_str(), hash, attempts), ("building", None, 0));
    assert_eq!(s.chain.sends.load(Ordering::SeqCst), 0);
}

#[sqlx::test(migrations = "../db/migrations")]
async fn a_lying_rpc_cannot_confirm_another_transaction(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let s = setup(opts, conn).await;
    let signer = SignerProcess::start(60);
    let anchor = queued(&s, 1).await;
    *s.chain.on_send.lock().unwrap() = OnSend::Lose;
    assert_eq!(
        worker(&s, &signer, "worker-a:1")
            .process_one()
            .await
            .unwrap(),
        Outcome::Waiting { anchor_id: anchor }
    );
    let hash = state(&s, anchor).await.1.unwrap();
    // The RPC now claims success for our hash, but serves a different (validly signed) anchor.
    let params = actevidence_stellar::AnchorParams {
        source: issuer_key().public(),
        sequence: 1_001,
        fee: 100,
        max_time: u64::try_from(now()).unwrap() + 60,
        memo_hash: [0xee; 32],
    };
    let other = actevidence_stellar::sign_anchor(&network(), &params, &anchor_key()).unwrap();
    s.chain
        .applied
        .lock()
        .unwrap()
        .insert(hash.clone(), (other.envelope_xdr, 5_001, now()));
    expire_lease(&s, anchor).await;
    assert!(
        worker(&s, &signer, "worker-b:2")
            .process_one()
            .await
            .is_err()
    );
    assert_eq!(
        state(&s, anchor).await.0,
        "submitted",
        "never confirmed on a mismatch"
    );
}

/// Testnet end to end: a fresh Friendbot-funded issuer with the production key layout, the real signer on
/// a Unix socket, the real worker and database roles, and the real Stellar RPC.
///   STELLAR_TESTNET=1 cargo test --test anchor_worker -- --ignored --nocapture
#[sqlx::test(migrations = "../db/migrations")]
#[ignore = "testnet: STELLAR_TESTNET=1"]
async fn anchors_on_testnet_through_the_worker_and_the_signer(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    use stellar_xdr::{
        Memo, MuxedAccount, Operation, OperationBody, Preconditions, SequenceNumber, SetOptionsOp,
        Signer as XdrSigner, SignerKey, TimeBounds, TimePoint, Transaction, TransactionExt,
        TransactionV1Envelope, Uint256,
    };
    if std::env::var("STELLAR_TESTNET").as_deref() != Ok("1") {
        eprintln!("skipped: set STELLAR_TESTNET=1");
        return;
    }
    let worker_db = role_pool(&opts, &conn, "ae_anchor_worker").await;
    let t = app(opts, conn, actevidence_api::config::TurnstileMode::Disabled).await;
    let http = reqwest::Client::new();
    let rpc = Rpc::new(
        http.clone(),
        "https://soroban-testnet.stellar.org".parse().unwrap(),
    );
    assert_eq!(rpc.network_passphrase().await.unwrap(), TESTNET_PASSPHRASE);

    let issuer = Keypair::from_seed(&rand::random());
    let key = Keypair::from_seed(&rand::random());
    let (issuer_id, key_id) = (issuer.public(), key.public());
    eprintln!("issuer {issuer_id}, anchor key {key_id}");
    let status = http
        .get(format!("https://friendbot.stellar.org?addr={issuer_id}"))
        .send()
        .await
        .unwrap()
        .status();
    assert!(status.is_success(), "friendbot {status}");
    let mut seq = None;
    for _ in 0..30 {
        seq = rpc.account_sequence(&issuer_id).await.unwrap();
        if seq.is_some() {
            break;
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    // The production layout, signed by the master key: master 2, anchor key 1, thresholds 1/2/2.
    let close = rpc.latest_ledger().await.unwrap().close_time;
    let tx = Transaction {
        source_account: MuxedAccount::Ed25519(Uint256(issuer_id.0)),
        fee: 1_000,
        seq_num: SequenceNumber(seq.unwrap() + 1),
        cond: Preconditions::Time(TimeBounds {
            min_time: TimePoint(0),
            max_time: TimePoint(u64::try_from(close).unwrap() + 120),
        }),
        memo: Memo::None,
        operations: vec![Operation {
            source_account: None,
            body: OperationBody::SetOptions(SetOptionsOp {
                inflation_dest: None,
                clear_flags: None,
                set_flags: None,
                master_weight: Some(2),
                low_threshold: Some(1),
                med_threshold: Some(2),
                high_threshold: Some(2),
                home_domain: None,
                signer: Some(XdrSigner {
                    key: SignerKey::Ed25519(Uint256(key_id.0)),
                    weight: 1,
                }),
            }),
        }]
        .try_into()
        .unwrap(),
        ext: TransactionExt::V0,
    };
    let hash = actevidence_stellar::transaction_hash(&network(), &tx).unwrap();
    let env = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: vec![issuer.sign_hash(&hash).unwrap()].try_into().unwrap(),
    });
    let hash = hex_lower(&hash);
    rpc.send(&B64.encode(env.to_xdr(Limits::none()).unwrap()), &hash)
        .await
        .unwrap();
    assert!(matches!(
        rpc.wait_for(&hash, Duration::from_secs(60)).await.unwrap(),
        actevidence_api::chain::rpc::TxStatus::Success(_)
    ));

    let signer = SignerProcess::start_with(issuer_id, key, 60);
    let anchor = queued_for(&t, 1, &issuer_id).await;
    let w = Worker::new(
        worker_db,
        rpc,
        WorkerConfig {
            network: network(),
            issuer: issuer_id,
            signer_public: key_id,
            signer_socket: signer.socket(),
            max_fee: 10_000,
            worker_id: "testnet-worker:1".into(),
            lease_secs: 120,
            max_time_offset_secs: 120,
            poll: Duration::from_secs(2),
            confirm_wait: Duration::from_secs(55),
        },
    );
    let mut out = w.process_one().await.unwrap();
    for _ in 0..3 {
        if matches!(out, Outcome::Confirmed { .. }) {
            break;
        }
        out = w.process_one().await.unwrap();
    }
    let Outcome::Confirmed { anchor_id, tx_hash } = out else {
        panic!("{out:?}")
    };
    assert_eq!(anchor_id, anchor);
    let (st, ledger): (String, Option<i64>) =
        sqlx::query_as("SELECT state, ledger FROM app.anchors WHERE id = $1")
            .bind(anchor)
            .fetch_one(&t.admin)
            .await
            .unwrap();
    assert_eq!(st, "confirmed");
    assert_eq!(signer.signatures(), 1);
    eprintln!("anchored {tx_hash} in ledger {}", ledger.unwrap());
}
