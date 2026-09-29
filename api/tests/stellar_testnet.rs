//! Testnet end to end (ignored by default; testnet only, never mainnet):
//!
//!   STELLAR_TESTNET=1 cargo test --test stellar_testnet -- --ignored --nocapture
//!   STELLAR_TESTNET=1 STELLAR_TESTNET_ARCHIVE=1 ...   # also waits (up to ~15 min) for the history archive
//!
//! Every run creates and funds fresh accounts with Friendbot (testnet is reset periodically), sets up
//! the production key layout (master weight 2, anchor key weight 1, thresholds 1/2/2), anchors a
//! sample hash signed by the anchor key alone, proves that key cannot pay or change signers, and reads
//! the anchor back from Horizon (and the archive) with the independent check.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::time::Duration;

use actevidence_api::chain::{
    AnchorCheck, ChainReader, Lookup,
    archive::{Archive, checkpoint_of},
    horizon::Horizon,
    rpc::{Rpc, SendOutcome, TxStatus, anchor_fee},
    signers::{anchor_signer_status, horizon_history},
    verify_anchor,
};
use actevidence_stellar::signers::{Coverage, SignerStatus, status_at};
use actevidence_stellar::{
    AccountId, AnchorParams, Keypair, Network, sign_anchor, transaction_hash,
};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use sha2::{Digest, Sha256};
use stellar_xdr::{
    Asset, DecoratedSignature, Limits, Memo, MuxedAccount, Operation, OperationBody,
    OperationResult, PaymentOp, Preconditions, ReadXdr, SequenceNumber, SetOptionsOp, Signer,
    SignerKey, String32, TimeBounds, TimePoint, Transaction, TransactionEnvelope, TransactionExt,
    TransactionResult, TransactionResultResult, TransactionV1Envelope, Uint256, WriteXdr,
};

const TESTNET_PASSPHRASE: &str = "Test SDF Network ; September 2015";
const MAX_FEE_STROOPS: u32 = 10_000;

fn env_or(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_owned())
}

struct Testnet {
    network: Network,
    rpc: Rpc,
    horizon: Horizon,
    archive: Archive,
    http: reqwest::Client,
}

async fn testnet() -> Option<Testnet> {
    if std::env::var("STELLAR_TESTNET").as_deref() != Ok("1") {
        eprintln!("skipped: set STELLAR_TESTNET=1 to run against testnet");
        return None;
    }
    let passphrase = env_or("STELLAR_NETWORK_PASSPHRASE", TESTNET_PASSPHRASE);
    assert_eq!(
        passphrase, TESTNET_PASSPHRASE,
        "this test only ever runs on testnet"
    );
    let http = reqwest::Client::new();
    let network = Network::new(&passphrase).unwrap();
    let t = Testnet {
        rpc: Rpc::new(
            http.clone(),
            env_or("STELLAR_RPC_URL", "https://soroban-testnet.stellar.org")
                .parse()
                .unwrap(),
        ),
        horizon: Horizon::new(
            http.clone(),
            env_or("HORIZON_URL", "https://horizon-testnet.stellar.org")
                .parse()
                .unwrap(),
        ),
        archive: Archive::new(
            http.clone(),
            env_or(
                "STELLAR_ARCHIVE_URL",
                "https://history.stellar.org/prd/core-testnet/core_testnet_001",
            )
            .parse()
            .unwrap(),
            network.clone(),
        ),
        network,
        http,
    };
    // Refuse to run against anything that is not the configured network.
    assert_eq!(t.rpc.network_passphrase().await.unwrap(), passphrase);
    assert_eq!(t.horizon.network_passphrase().await.unwrap(), passphrase);
    Some(t)
}

async fn fund(t: &Testnet, account: &AccountId) -> i64 {
    let url = format!(
        "{}?addr={}",
        env_or("FRIENDBOT_URL", "https://friendbot.stellar.org"),
        account
    );
    let status = t.http.get(url).send().await.unwrap().status();
    assert!(status.is_success(), "friendbot: {status}");
    for _ in 0..30 {
        if let Some(seq) = t.rpc.account_sequence(account).await.unwrap() {
            return seq;
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    panic!("account not visible after funding");
}

/// Builds, signs (with `signers`) and submits a one-operation transaction from `source`.
async fn submit(
    t: &Testnet,
    source: &AccountId,
    body: OperationBody,
    signers: &[&Keypair],
) -> (String, SendOutcome) {
    let seq = t.rpc.account_sequence(source).await.unwrap().unwrap();
    let ledger = t.rpc.latest_ledger().await.unwrap();
    let tx = Transaction {
        source_account: MuxedAccount::Ed25519(Uint256(source.0)),
        fee: 1_000,
        seq_num: SequenceNumber(seq + 1),
        cond: Preconditions::Time(TimeBounds {
            min_time: TimePoint(0),
            max_time: TimePoint(u64::try_from(ledger.close_time).unwrap() + 120),
        }),
        memo: Memo::None,
        operations: vec![Operation {
            source_account: None,
            body,
        }]
        .try_into()
        .unwrap(),
        ext: TransactionExt::V0,
    };
    let hash = transaction_hash(&t.network, &tx).unwrap();
    let signatures: Vec<DecoratedSignature> = signers
        .iter()
        .map(|k| k.sign_hash(&hash).unwrap())
        .collect();
    let env = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: signatures.try_into().unwrap(),
    });
    let hex = actevidence_stellar::hex_lower(&hash);
    let outcome = t
        .rpc
        .send(&B64.encode(env.to_xdr(Limits::none()).unwrap()), &hex)
        .await
        .unwrap();
    (hex, outcome)
}

/// Refused for lack of signing weight: at transaction level (`txBAD_AUTH`), or at operation level
/// (`txFAILED` with `opBAD_AUTH`: the anchor key meets the transaction's low threshold, but the
/// operation needs medium or high). Either way it was rejected and not applied.
fn bad_auth(outcome: &SendOutcome) -> bool {
    let SendOutcome::Error {
        result_xdr: Some(xdr),
    } = outcome
    else {
        return false;
    };
    let result = TransactionResult::from_xdr(B64.decode(xdr).unwrap(), Limits::none()).unwrap();
    match result.result {
        TransactionResultResult::TxBadAuth => true,
        TransactionResultResult::TxFailed(ops) => {
            !ops.is_empty()
                && ops
                    .iter()
                    .all(|op| matches!(op, OperationResult::OpBadAuth))
        }
        _ => false,
    }
}

#[tokio::test]
#[ignore = "testnet: STELLAR_TESTNET=1"]
async fn anchors_on_testnet_with_the_production_key_layout() {
    let Some(t) = testnet().await else { return };
    let issuer = Keypair::from_seed(&rand::random());
    let anchor_key = Keypair::from_seed(&rand::random());
    let issuer_id = issuer.public();
    eprintln!("issuer {issuer_id}, anchor key {}", anchor_key.public());
    fund(&t, &issuer_id).await;

    // The account layout from the runbook: master weight 2, anchor key weight 1, thresholds 1/2/2.
    let (hash, outcome) = submit(
        &t,
        &issuer_id,
        OperationBody::SetOptions(SetOptionsOp {
            inflation_dest: None,
            clear_flags: None,
            set_flags: None,
            master_weight: Some(2),
            low_threshold: Some(1),
            med_threshold: Some(2),
            high_threshold: Some(2),
            home_domain: Some(String32::try_from(b"actevidence.tech".to_vec()).unwrap()),
            signer: Some(Signer {
                key: SignerKey::Ed25519(Uint256(anchor_key.public().0)),
                weight: 1,
            }),
        }),
        &[&issuer],
    )
    .await;
    assert_eq!(outcome, SendOutcome::Pending);
    assert!(matches!(
        t.rpc
            .wait_for(&hash, Duration::from_secs(60))
            .await
            .unwrap(),
        TxStatus::Success(_)
    ));

    // Anchor a sample hash, signed by the anchor key alone (a low-threshold operation).
    let memo_hash: [u8; 32] =
        Sha256::digest(format!("%PDF-1.7 testnet sample {}", uuid::Uuid::new_v4())).into();
    let seq = t.rpc.account_sequence(&issuer_id).await.unwrap().unwrap();
    let ledger = t.rpc.latest_ledger().await.unwrap();
    let fee = anchor_fee(
        ledger.base_fee,
        t.rpc.inclusion_fee_p90().await.unwrap(),
        MAX_FEE_STROOPS,
    )
    .unwrap();
    let params = AnchorParams {
        source: issuer_id,
        sequence: seq + 1,
        fee,
        max_time: u64::try_from(ledger.close_time).unwrap() + 120,
        memo_hash,
    };
    let signed = sign_anchor(&t.network, &params, &anchor_key).unwrap();
    assert_eq!(
        t.rpc
            .send(&signed.envelope_xdr, &signed.hash_hex())
            .await
            .unwrap(),
        SendOutcome::Pending
    );
    let TxStatus::Success(tx) = t
        .rpc
        .wait_for(&signed.hash_hex(), Duration::from_secs(60))
        .await
        .unwrap()
    else {
        panic!("anchor not confirmed within 60 s");
    };
    eprintln!(
        "anchored {} in ledger {} (fee {fee})",
        signed.hash_hex(),
        tx.ledger
    );
    // Resubmitting the same envelope cannot anchor twice: its sequence number is spent.
    let again = t
        .rpc
        .send(&signed.envelope_xdr, &signed.hash_hex())
        .await
        .unwrap();
    // The node may answer ERROR, DUPLICATE or TRY_AGAIN_LATER; what matters is that the account's
    // sequence number moved exactly once.
    assert_ne!(
        again,
        SendOutcome::Pending,
        "a spent envelope was accepted again"
    );
    tokio::time::sleep(Duration::from_secs(12)).await;
    assert_eq!(
        t.rpc.account_sequence(&issuer_id).await.unwrap(),
        Some(params.sequence),
        "applied exactly once"
    );

    // The anchor key alone can neither move funds (medium) nor change signers (high).
    let other = Keypair::from_seed(&rand::random()).public();
    let (_, pay) = submit(
        &t,
        &issuer_id,
        OperationBody::Payment(PaymentOp {
            destination: MuxedAccount::Ed25519(Uint256(other.0)),
            asset: Asset::Native,
            amount: 10_000_000,
        }),
        &[&anchor_key],
    )
    .await;
    assert!(bad_auth(&pay), "payment signed by the anchor key: {pay:?}");
    let (_, takeover) = submit(
        &t,
        &issuer_id,
        OperationBody::SetOptions(SetOptionsOp {
            inflation_dest: None,
            clear_flags: None,
            set_flags: None,
            master_weight: Some(0),
            low_threshold: None,
            med_threshold: None,
            high_threshold: None,
            home_domain: None,
            signer: None,
        }),
        &[&anchor_key],
    )
    .await;
    assert!(
        bad_auth(&takeover),
        "set options signed by the anchor key: {takeover:?}"
    );

    // Read back from Horizon (it may lag RPC by a few seconds) and check independently.
    let accepted = [anchor_key.public()];
    let mut check = AnchorCheck::NotFound;
    for _ in 0..30 {
        check = verify_anchor(
            &t.horizon,
            &t.network,
            &issuer_id,
            &accepted,
            &signed.hash_hex(),
            &memo_hash,
            Some(tx.ledger),
        )
        .await
        .unwrap();
        if check != AnchorCheck::NotFound {
            break;
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    let AnchorCheck::Verified(v) = check else {
        panic!("horizon: {check:?}")
    };
    assert_eq!(v.ledger, tx.ledger);
    assert_eq!(v.checked.signed_by, anchor_key.public());
    // Another file's hash does not verify against this transaction.
    let wrong: [u8; 32] = Sha256::digest(b"another file").into();
    let check = verify_anchor(
        &t.horizon,
        &t.network,
        &issuer_id,
        &accepted,
        &signed.hash_hex(),
        &wrong,
        Some(tx.ledger),
    )
    .await
    .unwrap();
    assert!(matches!(check, AnchorCheck::Invalid(_)));

    // Key rotation, signed by the master key: add B (after the first anchor), then remove A.
    let key_b = Keypair::from_seed(&rand::random());
    for (key, weight) in [(key_b.public(), 1), (anchor_key.public(), 0)] {
        let (hash, outcome) = submit(
            &t,
            &issuer_id,
            OperationBody::SetOptions(SetOptionsOp {
                inflation_dest: None,
                clear_flags: None,
                set_flags: None,
                master_weight: None,
                low_threshold: None,
                med_threshold: None,
                high_threshold: None,
                home_domain: None,
                signer: Some(Signer {
                    key: SignerKey::Ed25519(Uint256(key.0)),
                    weight,
                }),
            }),
            &[&issuer],
        )
        .await;
        assert_eq!(outcome, SendOutcome::Pending);
        assert!(matches!(
            t.rpc
                .wait_for(&hash, Duration::from_secs(60))
                .await
                .unwrap(),
            TxStatus::Success(_)
        ));
    }
    // The removed key can no longer anchor; the new one can.
    let anchor_with = |key: &Keypair, seq: i64, close: i64, memo: [u8; 32]| {
        let p = AnchorParams {
            source: issuer_id,
            sequence: seq + 1,
            fee,
            max_time: u64::try_from(close).unwrap() + 120,
            memo_hash: memo,
        };
        sign_anchor(&t.network, &p, key).unwrap()
    };
    let memo2: [u8; 32] =
        Sha256::digest(format!("%PDF-1.7 second {}", uuid::Uuid::new_v4())).into();
    let seq = t.rpc.account_sequence(&issuer_id).await.unwrap().unwrap();
    let close = t.rpc.latest_ledger().await.unwrap().close_time;
    let refused = anchor_with(&anchor_key, seq, close, memo2);
    let outcome = t
        .rpc
        .send(&refused.envelope_xdr, &refused.hash_hex())
        .await
        .unwrap();
    assert!(
        bad_auth(&outcome),
        "an anchor signed by a removed key: {outcome:?}"
    );
    let second = anchor_with(&key_b, seq, close, memo2);
    assert_eq!(
        t.rpc
            .send(&second.envelope_xdr, &second.hash_hex())
            .await
            .unwrap(),
        SendOutcome::Pending
    );
    let TxStatus::Success(tx2) = t
        .rpc
        .wait_for(&second.hash_hex(), Duration::from_secs(60))
        .await
        .unwrap()
    else {
        panic!("second anchor not confirmed");
    };

    // Evaluate from Horizon's real history of the issuer account (complete: the account is new).
    let mut v2 = None;
    for _ in 0..30 {
        if let AnchorCheck::Verified(v) = verify_anchor(
            &t.horizon,
            &t.network,
            &issuer_id,
            &[key_b.public()],
            &second.hash_hex(),
            &memo2,
            Some(tx2.ledger),
        )
        .await
        .unwrap()
        {
            v2 = Some(v);
            break;
        }
        tokio::time::sleep(Duration::from_secs(2)).await;
    }
    let v2 = v2.expect("second anchor visible on Horizon");
    let history = horizon_history(&t.horizon, &t.http, &t.network, &issuer_id, 10)
        .await
        .unwrap();
    assert_eq!(history.coverage, Coverage::Complete);
    let at = |v: &actevidence_api::chain::VerifiedAnchor| (v.ledger, v.application_order.unwrap());
    // Valid at the anchor ledger.
    assert!(
        matches!(
            anchor_signer_status(&history, &v, &issuer_id),
            SignerStatus::Valid { .. }
        ),
        "A at anchor 1"
    );
    assert!(
        matches!(
            anchor_signer_status(&history, &v2, &issuer_id),
            SignerStatus::Valid { .. }
        ),
        "B at anchor 2"
    );
    // Added after the anchor.
    assert_eq!(
        status_at(
            &history.changes,
            history.coverage,
            &key_b.public(),
            &issuer_id,
            at(&v)
        ),
        SignerStatus::NotYetAdded
    );
    // Removed before the anchor.
    assert!(matches!(
        status_at(
            &history.changes,
            history.coverage,
            &anchor_key.public(),
            &issuer_id,
            at(&v2)
        ),
        SignerStatus::Removed { .. }
    ));
    eprintln!(
        "signer history: {} changes; rotation checks passed",
        history.changes.len()
    );

    if std::env::var("STELLAR_TESTNET_ARCHIVE").as_deref() == Ok("1") {
        let checkpoint = checkpoint_of(tx.ledger);
        eprintln!("waiting for the archive to publish checkpoint {checkpoint}");
        for _ in 0..60 {
            if t.archive.current_ledger().await.unwrap() >= checkpoint {
                break;
            }
            tokio::time::sleep(Duration::from_secs(15)).await;
        }
        let lookup = t
            .archive
            .transaction(&signed.hash_hex(), Some(tx.ledger))
            .await
            .unwrap();
        assert!(matches!(lookup, Lookup::Found(_)), "archive: {lookup:?}");
        let check = verify_anchor(
            &t.archive,
            &t.network,
            &issuer_id,
            &accepted,
            &signed.hash_hex(),
            &memo_hash,
            Some(tx.ledger),
        )
        .await
        .unwrap();
        let AnchorCheck::Verified(from_archive) = check else {
            panic!("archive: {check:?}")
        };
        assert_eq!(
            (from_archive.ledger, from_archive.closed_at),
            (v.ledger, v.closed_at)
        );
        eprintln!(
            "archive confirms ledger {} closed at {}",
            from_archive.ledger, from_archive.closed_at
        );
    }
}
