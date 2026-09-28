#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::{
    fs,
    io::{BufRead, BufReader, Write},
    os::unix::{fs::PermissionsExt, net::UnixStream},
    path::{Path, PathBuf},
    sync::atomic::{AtomicU32, Ordering},
};

use actevidence_stellar::{AccountId, Keypair, Network, check_anchor_envelope, hex_lower};

use super::*;
use crate::keyfile::*;

const TESTNET: &str = "Test SDF Network ; September 2015";
const MAINNET: &str = "Public Global Stellar Network ; September 2015";
const NOW: u64 = 1_800_000_000;
const JOB: &str = "0192f0c4-6d1e-7cc3-9a4b-1f2e3d4c5b6a";

/// A fresh mode-700 directory under the system temp dir, removed on drop.
struct TempDir(PathBuf);

impl TempDir {
    fn new() -> Self {
        static N: AtomicU32 = AtomicU32::new(0);
        let p = std::env::temp_dir().join(format!(
            "ae-signer-test-{}-{}",
            std::process::id(),
            N.fetch_add(1, Ordering::SeqCst)
        ));
        fs::create_dir_all(&p).unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(0o700)).unwrap();
        Self(p)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn seed(n: u8) -> [u8; 32] {
    [n; 32]
}

fn issuer() -> AccountId {
    Keypair::from_seed(&seed(1)).public()
}

fn limits() -> Limits {
    Limits {
        max_fee: 10_000,
        max_time_window_secs: 300,
        max_per_hour: 3,
    }
}

fn signer(dir: &Path) -> Signer {
    let log = SigningLog::open(&dir.join("signing-log.jsonl")).unwrap();
    Signer::new(
        Network::new(TESTNET).unwrap(),
        issuer(),
        Keypair::from_seed(&seed(2)),
        limits(),
        log,
    )
}

fn req(job: &str, hash_byte: u8, sequence: i64, fee: u32, max_time: u64) -> Vec<u8> {
    format!(
        r#"{{"job_id":"{job}","sha256":"{}","sequence":{sequence},"fee":{fee},"max_time":{max_time}}}"#,
        hex_lower(&[hash_byte; 32])
    )
    .into_bytes()
}

// --- Parsing ---

#[test]
fn parses_exactly_the_five_fields() {
    let r = parse_request(&req(JOB, 7, 42, 100, NOW + 120)).unwrap();
    assert_eq!(
        r,
        Request {
            job_id: JOB.into(),
            sha256: [7; 32],
            sequence: 42,
            fee: 100,
            max_time: NOW + 120
        }
    );
}

#[test]
fn refuses_anything_else() {
    let good = String::from_utf8(req(JOB, 7, 42, 100, NOW + 120)).unwrap();
    for bad in [
        String::new(),
        "not json".into(),
        good.replace('}', r#","xdr":"AAAA"}"#), // an extra field (no arbitrary XDR)
        good.replace(r#""fee":100,"#, ""),      // a missing field
        good.replace(JOB, "not-a-uuid"),        // job id format
        good.replace(&hex_lower(&[7; 32]), &"G".repeat(64)), // hash not hex
        good.replace(&hex_lower(&[7; 32]), &hex_lower(&[7; 31])), // hash not 32 bytes
        good.replace(&hex_lower(&[7; 32]), &hex_lower(&[0xab; 32]).to_uppercase()), // upper-case hex
        good.replace("42", "0"), // sequence must be positive
        good.replace("42", "-5"),
        good.replace(r#""fee":100"#, r#""fee":0"#),
        good.replace(r#""fee":100"#, r#""fee":"100""#), // wrong type
    ] {
        assert_eq!(
            parse_request(bad.as_bytes()),
            Err(Refusal::BadRequest),
            "{bad}"
        );
    }
    let huge = format!("{}{}", good, " ".repeat(MAX_REQUEST_BYTES));
    assert_eq!(parse_request(huge.as_bytes()), Err(Refusal::BadRequest));
}

#[test]
fn only_testnet_until_the_owner_approves_mainnet() {
    assert!(check_network("testnet", TESTNET).is_ok());
    let err = check_network("mainnet", MAINNET).unwrap_err();
    assert!(err.contains("owner"), "{err}");
    // A mismatch between the name and the passphrase is refused too.
    assert!(check_network("testnet", MAINNET).is_err());
    assert!(check_network("mainnet", TESTNET).is_err());
}

// --- Signing and limits ---

fn signed(r: &Response) -> (String, String) {
    match r {
        Response::Signed {
            tx_hash,
            envelope_xdr,
        } => (tx_hash.clone(), envelope_xdr.clone()),
        Response::Refused(why) => panic!("refused: {why:?}"),
    }
}

#[test]
fn signs_the_anchor_shape_only() {
    let dir = TempDir::new();
    let mut s = signer(&dir.0);
    let (tx_hash, envelope) = signed(&s.handle(&req(JOB, 7, 42, 100, NOW + 120), NOW));
    let net = Network::new(TESTNET).unwrap();
    let checked = check_anchor_envelope(
        &net,
        &envelope,
        &issuer(),
        &[Keypair::from_seed(&seed(2)).public()],
    )
    .unwrap();
    assert_eq!(hex_lower(&checked.hash), tx_hash);
    assert_eq!(
        (
            checked.params.sequence,
            checked.params.fee,
            checked.params.max_time
        ),
        (42, 100, NOW + 120)
    );
    assert_eq!(checked.params.memo_hash, [7; 32]);
    // The log has the entry, without any signature or key material.
    assert_eq!(s.log.entries().len(), 1);
    assert_eq!(s.log.entries()[0].tx_hash, tx_hash);
}

#[test]
fn enforces_fee_cap_and_max_time_window() {
    let dir = TempDir::new();
    let mut s = signer(&dir.0);
    assert_eq!(
        s.handle(&req(JOB, 7, 42, 10_001, NOW + 120), NOW),
        Response::Refused(Refusal::FeeAboveCap)
    );
    assert_eq!(
        s.handle(&req(JOB, 7, 42, 100, NOW), NOW),
        Response::Refused(Refusal::MaxTimeOutOfWindow)
    );
    assert_eq!(
        s.handle(&req(JOB, 7, 42, 100, NOW + 301), NOW),
        Response::Refused(Refusal::MaxTimeOutOfWindow)
    );
    assert!(
        s.log.entries().is_empty(),
        "refusals are not logged as signatures"
    );
    assert!(matches!(
        s.handle(&req(JOB, 7, 42, 10_000, NOW + 300), NOW),
        Response::Signed { .. }
    ));
}

#[test]
fn one_live_transaction_per_job() {
    let dir = TempDir::new();
    let mut s = signer(&dir.0);
    let first = signed(&s.handle(&req(JOB, 7, 42, 100, NOW + 120), NOW));
    // The identical request again: the same signature, not a new one (a worker may retry).
    assert_eq!(
        signed(&s.handle(&req(JOB, 7, 42, 100, NOW + 120), NOW + 5)),
        first
    );
    assert_eq!(s.log.entries().len(), 1);
    // A different transaction for the same job while the first could still be applied: refused.
    assert_eq!(
        s.handle(&req(JOB, 7, 43, 100, NOW + 180), NOW + 10),
        Response::Refused(Refusal::JobInFlight)
    );
    assert_eq!(
        s.handle(&req(JOB, 7, 42, 200, NOW + 120), NOW + 10),
        Response::Refused(Refusal::JobInFlight)
    );
    // Once its max_time has passed, a rebuild with a fresh sequence number is allowed.
    let rebuilt = signed(&s.handle(&req(JOB, 7, 43, 100, NOW + 300), NOW + 121));
    assert_ne!(rebuilt.0, first.0);
    // Another job is independent.
    assert!(matches!(
        s.handle(
            &req(
                "0192f0c4-6d1e-7cc3-9a4b-000000000002",
                8,
                44,
                100,
                NOW + 300
            ),
            NOW + 121
        ),
        Response::Signed { .. }
    ));
}

#[test]
fn rate_cap_per_hour_survives_a_restart() {
    let dir = TempDir::new();
    let job = |i: u8| format!("0192f0c4-6d1e-7cc3-9a4b-0000000000{i:02}");
    {
        let mut s = signer(&dir.0);
        for i in 0..3u8 {
            assert!(matches!(
                s.handle(&req(&job(i), i, 100 + i64::from(i), 100, NOW + 120), NOW),
                Response::Signed { .. }
            ));
        }
        assert_eq!(
            s.handle(&req(&job(9), 9, 200, 100, NOW + 120), NOW),
            Response::Refused(Refusal::RateLimited)
        );
    }
    // A restart reads the log: still limited within the hour, allowed after it.
    let mut s = signer(&dir.0);
    assert_eq!(
        s.handle(&req(&job(9), 9, 200, 100, NOW + 120), NOW + 60),
        Response::Refused(Refusal::RateLimited)
    );
    assert!(matches!(
        s.handle(&req(&job(9), 9, 200, 100, NOW + 3_700), NOW + 3_601),
        Response::Signed { .. }
    ));
}

#[test]
fn responses_are_single_json_lines() {
    let line = Response::Refused(Refusal::JobInFlight).to_line();
    assert_eq!(line, "{\"ok\":false,\"error\":\"job_in_flight\"}\n");
    let line = Response::Signed {
        tx_hash: "ab".into(),
        envelope_xdr: "AAAA".into(),
    }
    .to_line();
    assert_eq!(
        line,
        "{\"ok\":true,\"tx_hash\":\"ab\",\"envelope_xdr\":\"AAAA\"}\n"
    );
    for r in [
        Refusal::BadRequest,
        Refusal::FeeAboveCap,
        Refusal::MaxTimeOutOfWindow,
        Refusal::RateLimited,
        Refusal::JobInFlight,
        Refusal::Internal,
    ] {
        assert!(
            r.code().chars().all(|c| c.is_ascii_lowercase() || c == '_'),
            "{}",
            r.code()
        );
    }
}

// --- The signing log ---

#[test]
fn log_is_private_append_only_and_free_of_key_material() {
    let dir = TempDir::new();
    let path = dir.0.join("signing-log.jsonl");
    let mut s = signer(&dir.0);
    let (_, envelope) = signed(&s.handle(&req(JOB, 7, 42, 100, NOW + 120), NOW));
    let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600);
    let text = fs::read_to_string(&path).unwrap();
    assert_eq!(text.lines().count(), 1);
    let secret = stellar_strkey_secret(&seed(2));
    for forbidden in [secret.as_str(), &hex_lower(&seed(2)), envelope.as_str()] {
        assert!(
            !text.contains(forbidden),
            "the log must not contain key or signature material"
        );
    }
    // A corrupted log stops the signer from starting rather than being ignored.
    fs::write(&path, format!("{text}not json\n")).unwrap();
    assert!(SigningLog::open(&path).is_err());
}

fn stellar_strkey_secret(seed: &[u8; 32]) -> String {
    format!(
        "{}",
        stellar_strkey::ed25519::PrivateKey(*seed).as_unredacted()
    )
}

// --- The key file ---

fn write_key(dir: &Path, seed: &[u8; 32], mode: u32) -> PathBuf {
    let p = dir.join("anchor.key");
    fs::write(&p, format!("{}\n", stellar_strkey_secret(seed))).unwrap();
    fs::set_permissions(&p, fs::Permissions::from_mode(mode)).unwrap();
    p
}

#[test]
fn key_file_rules() {
    let dir = TempDir::new();
    let expected = Keypair::from_seed(&seed(2)).public();
    let p = write_key(&dir.0, &seed(2), 0o600);
    assert_eq!(load_keypair(&p, &expected).unwrap().public(), expected);
    // Readable by the group or others: refused.
    for mode in [0o640, 0o604, 0o644] {
        fs::set_permissions(&p, fs::Permissions::from_mode(mode)).unwrap();
        assert!(load_keypair(&p, &expected).is_err(), "{mode:o}");
    }
    fs::set_permissions(&p, fs::Permissions::from_mode(0o600)).unwrap();
    // A directory others can enter: refused.
    fs::set_permissions(&dir.0, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(load_keypair(&p, &expected).is_err());
    fs::set_permissions(&dir.0, fs::Permissions::from_mode(0o700)).unwrap();
    // Another key than the configured one: refused.
    let other = write_key(&dir.0, &seed(3), 0o600);
    assert!(load_keypair(&other, &expected).is_err());
    // Garbage: refused, and the error does not echo the file's content.
    fs::write(&other, "SNOTAKEY-secret-material\n").unwrap();
    let err = load_keypair(&other, &expected).unwrap_err();
    assert!(!err.contains("SNOTAKEY"), "{err}");
    // The environment is never a way in.
    assert!(refuse_env_secret(Some("S...")).is_err());
    assert!(refuse_env_secret(Some("")).is_err());
    assert!(refuse_env_secret(None).is_ok());
}

// --- The socket ---

#[test]
fn serves_over_a_unix_socket_only() {
    let dir = TempDir::new();
    let listener = server::bind(&dir.0, "signer.sock").unwrap();
    let sock = dir.0.join("signer.sock");
    assert_eq!(
        fs::metadata(&sock).unwrap().permissions().mode() & 0o777,
        0o660
    );
    let log_dir = TempDir::new();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_secs();
    let stop = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let stop2 = stop.clone();
    let handle = std::thread::spawn(move || {
        let mut s = signer(&log_dir.0);
        server::serve(&listener, &mut s, &|| stop2.load(Ordering::SeqCst)).unwrap();
    });
    let ask = |line: Vec<u8>| {
        let mut c = UnixStream::connect(&sock).unwrap();
        c.write_all(&line).unwrap();
        c.write_all(b"\n").unwrap();
        let mut out = String::new();
        BufReader::new(c).read_line(&mut out).unwrap();
        out
    };
    let ok = ask(req(JOB, 7, 42, 100, now + 120));
    assert!(ok.starts_with("{\"ok\":true,"), "{ok}");
    assert_eq!(
        ask(b"{\"xdr\":\"AAAA\"}".to_vec()),
        "{\"ok\":false,\"error\":\"bad_request\"}\n"
    );
    stop.store(true, Ordering::SeqCst);
    let _ = UnixStream::connect(&sock); // wake the accept loop
    handle.join().unwrap();
}
