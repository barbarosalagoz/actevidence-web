#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::io::Write as _;

use actevidence_stellar::{AnchorParams, Keypair, SignedAnchor, sign_anchor};
use flate2::{Compression, write::GzEncoder};
use serde_json::json;
use sha2::{Digest, Sha256};
use stellar_xdr::{
    GeneralizedTransactionSet, Hash, LedgerHeader, LedgerHeaderHistoryEntry, Limits, ReadXdr,
    StellarValue, TimePoint, TransactionEnvelope, TransactionHistoryEntry,
    TransactionHistoryEntryExt, TransactionHistoryResultEntry, TransactionPhase, TransactionResult,
    TransactionResultPair, TransactionResultResult, TransactionResultSet, TransactionSetV1,
    TxSetComponent, TxSetComponentTxsMaybeDiscountedFee, WriteXdr,
};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{body_partial_json, method, path},
};

use super::{archive::*, horizon::Horizon, rpc::*, *};

const PASSPHRASE: &str = "Test SDF Network ; September 2015";
const LEDGER: u32 = 4_914_130;
const CLOSE: i64 = 1_790_000_000;

fn network() -> Network {
    Network::new(PASSPHRASE).unwrap()
}

fn issuer() -> Keypair {
    Keypair::from_seed(&Sha256::digest(b"chain test issuer").into())
}

fn anchor_key() -> Keypair {
    Keypair::from_seed(&Sha256::digest(b"chain test anchor key").into())
}

fn memo() -> [u8; 32] {
    Sha256::digest(b"%PDF-1.7 chain test").into()
}

fn signed(memo_hash: [u8; 32]) -> SignedAnchor {
    let params = AnchorParams {
        source: issuer().public(),
        sequence: 77,
        fee: 100,
        max_time: u64::try_from(CLOSE).unwrap() + 120,
        memo_hash,
    };
    sign_anchor(&network(), &params, &anchor_key()).unwrap()
}

fn http() -> reqwest::Client {
    reqwest::Client::new()
}

fn horizon_tx(s: &SignedAnchor, successful: bool) -> serde_json::Value {
    json!({
        "hash": s.hash_hex(),
        "ledger": LEDGER,
        "created_at": OffsetDateTime::from_unix_timestamp(CLOSE).unwrap().format(&time::format_description::well_known::Rfc3339).unwrap(),
        "successful": successful,
        "envelope_xdr": s.envelope_xdr,
        "source_account": issuer().public().to_strkey(),
        "memo_type": "hash",
        "paging_token": ((u64::from(LEDGER) << 32) | (2 << 12)).to_string(),
    })
}

async fn horizon_with(
    tx_status: u16,
    body: serde_json::Value,
    elder: u32,
) -> (MockServer, Horizon) {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path(format!(
            "/transactions/{}",
            body["hash"].as_str().unwrap_or("x")
        )))
        .respond_with(ResponseTemplate::new(tx_status).set_body_json(&body))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "history_elder_ledger": elder,
            "history_latest_ledger": LEDGER + 100,
            "network_passphrase": PASSPHRASE,
        })))
        .mount(&server)
        .await;
    let horizon = Horizon::new(http(), server.uri().parse().unwrap());
    (server, horizon)
}

async fn verify(
    reader: &impl ChainReader,
    s: &SignedAnchor,
    accepted: &[AccountId],
) -> AnchorCheck {
    verify_anchor(
        reader,
        &network(),
        &issuer().public(),
        accepted,
        &s.hash_hex(),
        &memo(),
        Some(LEDGER),
    )
    .await
    .unwrap()
}

#[tokio::test]
async fn horizon_found_is_checked_independently() {
    let s = signed(memo());
    let (_server, horizon) = horizon_with(200, horizon_tx(&s, true), 1).await;
    let AnchorCheck::Verified(v) = verify(&horizon, &s, &[anchor_key().public()]).await else {
        panic!("expected verified");
    };
    assert_eq!((v.ledger, v.closed_at.unix_timestamp()), (LEDGER, CLOSE));
    assert_eq!(v.checked.signed_by, anchor_key().public());

    // The issuer's master key did not sign it: not accepted if only the master key is accepted.
    assert!(matches!(
        verify(&horizon, &s, &[issuer().public()]).await,
        AnchorCheck::Invalid(_)
    ));

    // A failed transaction is not an anchor.
    let (_server, horizon) = horizon_with(200, horizon_tx(&s, false), 1).await;
    assert_eq!(
        verify(&horizon, &s, &[anchor_key().public()]).await,
        AnchorCheck::Invalid("transaction failed")
    );
}

#[tokio::test]
async fn a_lying_source_cannot_substitute_a_transaction() {
    let asked = signed(memo());
    // The source answers the hash we asked for with a different (valid) anchor's envelope.
    let other = signed(Sha256::digest(b"another report").into());
    let mut body = horizon_tx(&other, true);
    body["hash"] = json!(asked.hash_hex());
    let (_server, horizon) = horizon_with(200, body, 1).await;
    assert_eq!(
        verify(&horizon, &asked, &[anchor_key().public()]).await,
        AnchorCheck::Invalid("hash mismatch")
    );

    // The right transaction, but the file we are checking has another hash.
    let (_server, horizon) = horizon_with(200, horizon_tx(&other, true), 1).await;
    let check = verify_anchor(
        &horizon,
        &network(),
        &issuer().public(),
        &[anchor_key().public()],
        &other.hash_hex(),
        &memo(),
        None,
    )
    .await
    .unwrap();
    assert_eq!(check, AnchorCheck::Invalid("memo hash mismatch"));
}

#[tokio::test]
async fn horizon_window_decides_out_of_range() {
    let s = signed(memo());
    let body = json!({ "hash": s.hash_hex(), "status": 404 });
    // Inside Horizon's window: really not there.
    let (_server, horizon) = horizon_with(404, body.clone(), LEDGER - 10).await;
    assert_eq!(
        verify(&horizon, &s, &[anchor_key().public()]).await,
        AnchorCheck::NotFound
    );
    // Older than Horizon's oldest ledger: out of range, not "not found".
    let (_server, horizon) = horizon_with(404, body.clone(), LEDGER + 1).await;
    assert_eq!(
        verify(&horizon, &s, &[anchor_key().public()]).await,
        AnchorCheck::OutOfRange
    );
    // 410 Gone: out of range.
    let (_server, horizon) = horizon_with(410, body, 1).await;
    assert_eq!(
        verify(&horizon, &s, &[anchor_key().public()]).await,
        AnchorCheck::OutOfRange
    );
}

// --- History archive ---

fn gz_records<T: WriteXdr>(records: &[T]) -> Vec<u8> {
    let mut gz = GzEncoder::new(Vec::new(), Compression::default());
    for r in records {
        let bytes = r.to_xdr(Limits::none()).unwrap();
        let mark = 0x8000_0000u32 | u32::try_from(bytes.len()).unwrap();
        gz.write_all(&mark.to_be_bytes()).unwrap();
        gz.write_all(&bytes).unwrap();
    }
    gz.finish().unwrap()
}

fn envelope(s: &SignedAnchor) -> TransactionEnvelope {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&s.envelope_xdr)
        .unwrap();
    TransactionEnvelope::from_xdr(bytes, Limits::none()).unwrap()
}

/// A checkpoint with a ledger before ours and ours, which holds another transaction and our anchor in
/// a generalized (protocol 20+) transaction set.
async fn archive_with(
    anchor: &SignedAnchor,
    success: bool,
    current_ledger: u32,
) -> (MockServer, Archive) {
    let noise = signed(Sha256::digest(b"noise").into());
    let tx_entry = |ledger_seq: u32, txs: Vec<TransactionEnvelope>| TransactionHistoryEntry {
        ledger_seq,
        tx_set: Default::default(),
        ext: TransactionHistoryEntryExt::V1(GeneralizedTransactionSet::V1(TransactionSetV1 {
            previous_ledger_hash: Hash([0; 32]),
            phases: vec![TransactionPhase::V0(
                vec![TxSetComponent::TxsetCompTxsMaybeDiscountedFee(
                    TxSetComponentTxsMaybeDiscountedFee {
                        base_fee: Some(100),
                        txs: txs.try_into().unwrap(),
                    },
                )]
                .try_into()
                .unwrap(),
            )]
            .try_into()
            .unwrap(),
        })),
    };
    let txs = gz_records(&[
        tx_entry(LEDGER - 1, vec![envelope(anchor)]), // same tx in another ledger must not match
        tx_entry(LEDGER, vec![envelope(&noise), envelope(anchor)]),
    ]);
    let result = |s: &SignedAnchor, ok: bool| TransactionResultPair {
        transaction_hash: Hash(s.hash),
        result: TransactionResult {
            fee_charged: 100,
            result: if ok {
                TransactionResultResult::TxSuccess(Default::default())
            } else {
                TransactionResultResult::TxBadSeq
            },
            ext: Default::default(),
        },
    };
    let results = gz_records(&[TransactionHistoryResultEntry {
        ledger_seq: LEDGER,
        tx_result_set: TransactionResultSet {
            results: vec![result(&noise, true), result(anchor, success)]
                .try_into()
                .unwrap(),
        },
        ext: Default::default(),
    }]);
    let header = |ledger_seq: u32, close: i64| LedgerHeaderHistoryEntry {
        hash: Hash([1; 32]),
        header: LedgerHeader {
            ledger_seq,
            scp_value: StellarValue {
                close_time: TimePoint(u64::try_from(close).unwrap()),
                ..Default::default()
            },
            ..Default::default()
        },
        ext: Default::default(),
    };
    let headers = gz_records(&[header(LEDGER - 1, CLOSE - 5), header(LEDGER, CLOSE)]);

    let server = MockServer::start().await;
    let cp = checkpoint_of(LEDGER);
    for (category, body) in [
        ("transactions", txs),
        ("results", results),
        ("ledger", headers),
    ] {
        Mock::given(method("GET"))
            .and(path(format!("/archive/{}", file_path(category, cp))))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(body))
            .mount(&server)
            .await;
    }
    Mock::given(method("GET"))
        .and(path("/archive/.well-known/stellar-history.json"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "version": 2, "server": "test", "currentLedger": current_ledger, "networkPassphrase": PASSPHRASE,
        })))
        .mount(&server)
        .await;
    let archive = Archive::new(
        http(),
        format!("{}/archive", server.uri()).parse().unwrap(),
        network(),
    );
    (server, archive)
}

#[test]
fn checkpoints_and_paths() {
    assert_eq!(checkpoint_of(1), 63);
    assert_eq!(checkpoint_of(63), 63);
    assert_eq!(checkpoint_of(64), 127);
    assert_eq!(checkpoint_of(4_000_000), 4_000_063);
    assert_eq!(
        file_path("transactions", 0x003d_093f),
        "transactions/00/3d/09/transactions-003d093f.xdr.gz"
    );
}

#[tokio::test]
async fn archive_finds_the_transaction_by_ledger() {
    let s = signed(memo());
    let (_server, archive) = archive_with(&s, true, checkpoint_of(LEDGER)).await;
    let AnchorCheck::Verified(v) = verify(&archive, &s, &[anchor_key().public()]).await else {
        panic!("expected verified");
    };
    assert_eq!((v.ledger, v.closed_at.unix_timestamp()), (LEDGER, CLOSE));

    // Its result was a failure: found, but not an anchor.
    let (_server, archive) = archive_with(&s, false, checkpoint_of(LEDGER)).await;
    assert_eq!(
        verify(&archive, &s, &[anchor_key().public()]).await,
        AnchorCheck::Invalid("transaction failed")
    );

    // Checkpoint not published yet: out of range. No ledger hint: out of range.
    let (_server, archive) = archive_with(&s, true, checkpoint_of(LEDGER) - 64).await;
    assert_eq!(
        verify(&archive, &s, &[anchor_key().public()]).await,
        AnchorCheck::OutOfRange
    );
    let lookup = archive.transaction(&s.hash_hex(), None).await.unwrap();
    assert_eq!(lookup, Lookup::OutOfRange);

    // Another transaction in that ledger: not found.
    let missing = signed(Sha256::digest(b"never anchored").into());
    let (_server, archive) = archive_with(&s, true, checkpoint_of(LEDGER)).await;
    assert_eq!(
        archive
            .transaction(&missing.hash_hex(), Some(LEDGER))
            .await
            .unwrap(),
        Lookup::NotFound
    );
}

#[tokio::test]
async fn tiered_falls_back_only_when_out_of_range() {
    let s = signed(memo());
    let (_h, horizon) = horizon_with(410, json!({ "hash": s.hash_hex() }), 1).await;
    let (_a, archive) = archive_with(&s, true, checkpoint_of(LEDGER)).await;
    let tiered = Tiered {
        first: horizon,
        second: archive,
    };
    assert!(matches!(
        verify(&tiered, &s, &[anchor_key().public()]).await,
        AnchorCheck::Verified(_)
    ));

    // Horizon covers the ledger and says not found: final, the archive is not asked.
    let (_h, horizon) = horizon_with(404, json!({ "hash": s.hash_hex() }), 1).await;
    let (a, archive) = archive_with(&s, true, checkpoint_of(LEDGER)).await;
    let tiered = Tiered {
        first: horizon,
        second: archive,
    };
    assert_eq!(
        verify(&tiered, &s, &[anchor_key().public()]).await,
        AnchorCheck::NotFound
    );
    assert!(a.received_requests().await.unwrap().is_empty());
}

#[tokio::test]
async fn archive_refuses_another_network_and_garbage() {
    let s = signed(memo());
    let (server, _) = archive_with(&s, true, checkpoint_of(LEDGER)).await;
    let mainnet = Network::new("Public Global Stellar Network ; September 2015").unwrap();
    let wrong = Archive::new(
        http(),
        format!("{}/archive", server.uri()).parse().unwrap(),
        mainnet,
    );
    assert!(
        wrong
            .transaction(&s.hash_hex(), Some(LEDGER))
            .await
            .is_err()
    );

    assert!(find_record::<TransactionHistoryEntry, ()>(b"not gzip", |_| None).is_err());
    // A record mark that claims more bytes than follow.
    let mut gz = GzEncoder::new(Vec::new(), Compression::default());
    gz.write_all(&0x8000_0100u32.to_be_bytes()).unwrap();
    gz.write_all(&[0; 16]).unwrap();
    assert!(find_record::<TransactionHistoryEntry, ()>(&gz.finish().unwrap(), |_| None).is_err());
}

// --- RPC ---

async fn rpc_with(method_name: &str, result: serde_json::Value) -> (MockServer, Rpc) {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(body_partial_json(json!({ "method": method_name })))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(json!({ "jsonrpc": "2.0", "id": 1, "result": result })),
        )
        .mount(&server)
        .await;
    let rpc = Rpc::new(http(), server.uri().parse().unwrap());
    (server, rpc)
}

#[tokio::test]
async fn rpc_reads_base_fee_sequence_and_status() {
    use base64::Engine;
    let b64 = |b: Vec<u8>| base64::engine::general_purpose::STANDARD.encode(b);
    let header = LedgerHeader {
        ledger_seq: LEDGER,
        base_fee: 100,
        ..Default::default()
    };
    let (_s, rpc) = rpc_with(
        "getLatestLedger",
        json!({ "id": "00", "protocolVersion": 28, "sequence": LEDGER, "closeTime": CLOSE.to_string(),
                "headerXdr": b64(header.to_xdr(Limits::none()).unwrap()), "metadataXdr": "" }),
    )
    .await;
    assert_eq!(
        rpc.latest_ledger().await.unwrap(),
        LatestLedger {
            sequence: LEDGER,
            close_time: CLOSE,
            base_fee: 100
        }
    );

    let entry = stellar_xdr::LedgerEntryData::Account(stellar_xdr::AccountEntry {
        seq_num: stellar_xdr::SequenceNumber(21_105_035_607_949_312),
        ..Default::default()
    });
    let (_s, rpc) = rpc_with(
        "getLedgerEntries",
        json!({ "latestLedger": LEDGER, "entries": [{ "key": "", "xdr": b64(entry.to_xdr(Limits::none()).unwrap()), "lastModifiedLedgerSeq": 1 }] }),
    )
    .await;
    assert_eq!(
        rpc.account_sequence(&issuer().public()).await.unwrap(),
        Some(21_105_035_607_949_312)
    );
    let (_s, rpc) = rpc_with(
        "getLedgerEntries",
        json!({ "latestLedger": LEDGER, "entries": [] }),
    )
    .await;
    assert_eq!(
        rpc.account_sequence(&issuer().public()).await.unwrap(),
        None
    );

    let s = signed(memo());
    let (_s, rpc) = rpc_with("sendTransaction", json!({ "hash": s.hash_hex(), "status": "PENDING", "latestLedger": LEDGER, "latestLedgerCloseTime": CLOSE })).await;
    assert_eq!(
        rpc.send(&s.envelope_xdr, &s.hash_hex()).await.unwrap(),
        SendOutcome::Pending
    );
    // The node computed another hash (another network?): refused, never trusted.
    let (_s, rpc) = rpc_with("sendTransaction", json!({ "hash": "00".repeat(32), "status": "PENDING", "latestLedger": LEDGER, "latestLedgerCloseTime": CLOSE })).await;
    assert!(rpc.send(&s.envelope_xdr, &s.hash_hex()).await.is_err());

    let (_s, rpc) = rpc_with(
        "getTransaction",
        json!({ "status": "SUCCESS", "txHash": s.hash_hex(), "latestLedger": LEDGER + 2, "latestLedgerCloseTime": "1790000010",
                "oldestLedger": LEDGER - 100, "oldestLedgerCloseTime": "1", "ledger": LEDGER, "createdAt": CLOSE.to_string(),
                "envelopeXdr": s.envelope_xdr }),
    )
    .await;
    let TxStatus::Success(tx) = rpc.get_transaction(&s.hash_hex()).await.unwrap() else {
        panic!("expected success")
    };
    assert!(matches!(
        check_found(
            &tx,
            &network(),
            &issuer().public(),
            &[anchor_key().public()],
            &s.hash_hex(),
            &memo()
        ),
        AnchorCheck::Verified(_)
    ));

    let (_s, rpc) = rpc_with(
        "getTransaction",
        json!({ "status": "NOT_FOUND", "txHash": s.hash_hex(), "latestLedger": LEDGER, "latestLedgerCloseTime": "1790000010", "oldestLedger": LEDGER - 100, "oldestLedgerCloseTime": "1" }),
    )
    .await;
    assert_eq!(
        rpc.get_transaction(&s.hash_hex()).await.unwrap(),
        TxStatus::NotFound {
            latest_ledger: LEDGER,
            oldest_ledger: LEDGER - 100,
            latest_close_time: 1_790_000_010
        }
    );
    assert!(rpc.get_transaction("not a hash").await.is_err());
}

#[tokio::test]
async fn rpc_errors_and_oversized_bodies_are_errors() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(body_partial_json(json!({ "method": "getNetwork" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(
            json!({ "jsonrpc": "2.0", "id": 1, "error": { "code": -32600, "message": "x" } }),
        ))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(body_partial_json(json!({ "method": "getFeeStats" })))
        .respond_with(ResponseTemplate::new(200).set_body_string("x".repeat(MAX_JSON_BYTES + 1)))
        .mount(&server)
        .await;
    let rpc = Rpc::new(http(), server.uri().parse().unwrap());
    assert!(matches!(
        rpc.network_passphrase().await,
        Err(ChainError::Rpc { code: -32600, .. })
    ));
    assert!(matches!(
        rpc.inclusion_fee_p90().await,
        Err(ChainError::TooLarge(_))
    ));
}

#[test]
fn fee_policy_never_exceeds_the_cap() {
    assert_eq!(anchor_fee(100, 0, 10_000), Ok(100));
    assert_eq!(anchor_fee(100, 250, 10_000), Ok(250));
    assert_eq!(anchor_fee(100, 20_000, 10_000), Err(20_000));
    assert_eq!(anchor_fee(0, 0, 10_000), Ok(1));
}
