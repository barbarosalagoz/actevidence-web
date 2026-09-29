#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::HashMap;

use actevidence_stellar::{
    AnchorParams, Keypair, sign_anchor, signers::Position, transaction_hash,
};
use serde_json::json;
use sha2::{Digest, Sha256};
use stellar_xdr::{
    CreateAccountOp, Memo, MuxedAccount, Operation, OperationBody, Preconditions, PublicKey,
    SequenceNumber, SetOptionsOp, Signer, SignerKey, Transaction, TransactionEnvelope,
    TransactionExt, TransactionV1Envelope, Uint256, WriteXdr,
};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path, query_param},
};

use super::*;
use crate::chain::{AnchorCheck, ChainTx, check_found};

const PASSPHRASE: &str = "Test SDF Network ; September 2015";

fn network() -> Network {
    Network::new(PASSPHRASE).unwrap()
}

fn kp(s: &str) -> Keypair {
    Keypair::from_seed(&Sha256::digest(s.as_bytes()).into())
}

fn issuer() -> Keypair {
    kp("issuer")
}

/// One transaction on the fake chain.
#[derive(Clone)]
struct Tx {
    hash: String,
    envelope_xdr: String,
    ledger: u32,
    order: u32,
}

fn tx(
    source: &AccountId,
    ops: Vec<OperationBody>,
    ledger: u32,
    order: u32,
    signer: &Keypair,
) -> Tx {
    let t = Transaction {
        source_account: MuxedAccount::Ed25519(Uint256(source.0)),
        fee: 100,
        seq_num: SequenceNumber(i64::from(ledger) * 10 + i64::from(order)),
        cond: Preconditions::None,
        memo: Memo::None,
        operations: ops
            .into_iter()
            .map(|body| Operation {
                source_account: None,
                body,
            })
            .collect::<Vec<_>>()
            .try_into()
            .unwrap(),
        ext: TransactionExt::V0,
    };
    let hash = transaction_hash(&network(), &t).unwrap();
    let sig = signer.sign_hash(&hash).unwrap();
    let env = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx: t,
        signatures: vec![sig].try_into().unwrap(),
    });
    Tx {
        hash: hex_lower(&hash),
        envelope_xdr: B64.encode(env.to_xdr(Limits::none()).unwrap()),
        ledger,
        order,
    }
}

fn set_options(
    master: Option<u32>,
    low: Option<u32>,
    signer: Option<(&AccountId, u32)>,
) -> OperationBody {
    OperationBody::SetOptions(SetOptionsOp {
        inflation_dest: None,
        clear_flags: None,
        set_flags: None,
        master_weight: master,
        low_threshold: low,
        med_threshold: None,
        high_threshold: None,
        home_domain: None,
        signer: signer.map(|(k, w)| Signer {
            key: SignerKey::Ed25519(Uint256(k.0)),
            weight: w,
        }),
    })
}

fn create(funder: &Keypair, ledger: u32) -> Tx {
    let op = OperationBody::CreateAccount(CreateAccountOp {
        destination: stellar_xdr::AccountId(PublicKey::PublicKeyTypeEd25519(Uint256(
            issuer().public().0,
        ))),
        starting_balance: 100_000_000,
    });
    tx(&funder.public(), vec![op], ledger, 1, funder)
}

/// An anchor at `ledger`, signed by `key`, verified the way `verify_anchor` does.
fn anchor(key: &Keypair, ledger: u32, order: u32) -> (Tx, VerifiedAnchor) {
    let memo: [u8; 32] = Sha256::digest(format!("pdf {ledger}")).into();
    let params = AnchorParams {
        source: issuer().public(),
        sequence: i64::from(ledger),
        fee: 100,
        max_time: 2_000_000_000,
        memo_hash: memo,
    };
    let s = sign_anchor(&network(), &params, key).unwrap();
    let chain_tx = ChainTx {
        hash: s.hash_hex(),
        ledger,
        closed_at: time::OffsetDateTime::from_unix_timestamp(1_900_000_000).unwrap(),
        successful: true,
        envelope_xdr: s.envelope_xdr.clone(),
        application_order: Some(order),
    };
    let AnchorCheck::Verified(v) = check_found(
        &chain_tx,
        &network(),
        &issuer().public(),
        &[key.public()],
        &s.hash_hex(),
        &memo,
    ) else {
        panic!("anchor fixture must verify")
    };
    (
        Tx {
            hash: s.hash_hex(),
            envelope_xdr: s.envelope_xdr,
            ledger,
            order,
        },
        *v,
    )
}

fn record(t: &Tx, op_index: u32) -> serde_json::Value {
    let toid = (u64::from(t.ledger) << 32) | (u64::from(t.order) << 12) | u64::from(op_index + 1);
    json!({
        "paging_token": toid.to_string(),
        "transaction": {
            "hash": t.hash, "ledger": t.ledger, "successful": true, "envelope_xdr": t.envelope_xdr,
            "paging_token": ((u64::from(t.ledger) << 32) | (u64::from(t.order) << 12)).to_string(),
        }
    })
}

/// Serves the issuer's operations (`txs`, oldest first), `page` records per page, and Horizon's root.
async fn horizon(txs: &[Tx], elder: u32, page: usize) -> (MockServer, Horizon) {
    let server = MockServer::start().await;
    let records: Vec<serde_json::Value> = txs.iter().map(|t| record(t, 0)).collect();
    let issuer_path = format!("/accounts/{}/operations", issuer().public());
    for (i, chunk) in records.chunks(page).enumerate() {
        let body = json!({ "_embedded": { "records": chunk } });
        let cursor = if i == 0 {
            None
        } else {
            records[i * page - 1]["paging_token"]
                .as_str()
                .map(str::to_owned)
        };
        let mut m = Mock::given(method("GET")).and(path(issuer_path.clone()));
        if let Some(c) = cursor {
            m = m.and(query_param("cursor", c));
        }
        m.respond_with(ResponseTemplate::new(200).set_body_json(body))
            .up_to_n_times(1)
            .mount(&server)
            .await;
    }
    // The page after the last one is empty.
    Mock::given(method("GET"))
        .and(path(issuer_path))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "_embedded": { "records": [] } })),
        )
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "history_elder_ledger": elder, "history_latest_ledger": 10_000, "network_passphrase": PASSPHRASE,
        })))
        .mount(&server)
        .await;
    let h = Horizon::new(reqwest::Client::new(), server.uri().parse().unwrap());
    (server, h)
}

async fn history(txs: &[Tx], elder: u32) -> SignerHistory {
    let (_s, h) = horizon(txs, elder, PAGE as usize).await;
    horizon_history(
        &h,
        &reqwest::Client::new(),
        &network(),
        &issuer().public(),
        10,
    )
    .await
    .unwrap()
}

/// The production layout at ledger 101: master weight 2, low threshold 1, anchor key A weight 1.
fn setup(a: &Keypair) -> Vec<Tx> {
    vec![
        create(&kp("friendbot"), 100),
        tx(
            &issuer().public(),
            vec![set_options(Some(2), Some(1), Some((&a.public(), 1)))],
            101,
            1,
            &issuer(),
        ),
    ]
}

#[tokio::test]
async fn key_valid_at_the_anchor_ledger() {
    let (a, b) = (kp("anchor A"), kp("anchor B"));
    let (anchor_tx, verified) = anchor(&a, 500, 2);
    let mut txs = setup(&a);
    txs.push(anchor_tx);
    // Rotation after the anchor: B added, A removed. A was still valid at the anchor.
    txs.push(tx(
        &issuer().public(),
        vec![set_options(None, None, Some((&b.public(), 1)))],
        600,
        1,
        &issuer(),
    ));
    txs.push(tx(
        &issuer().public(),
        vec![set_options(None, None, Some((&a.public(), 0)))],
        601,
        1,
        &issuer(),
    ));
    let h = history(&txs, 1).await;
    assert_eq!(h.coverage, Coverage::Complete);
    assert_eq!(
        anchor_signer_status(&h, &verified, &issuer().public()),
        SignerStatus::Valid {
            since: Position {
                ledger: 101,
                tx_order: 1,
                op_index: 0
            },
            weight: 1
        }
    );
}

#[tokio::test]
async fn key_added_after_the_anchor() {
    let (a, b) = (kp("anchor A"), kp("anchor B"));
    // An anchor claiming B's signature at ledger 500, while B was only added at 600.
    let (anchor_tx, verified) = anchor(&b, 500, 2);
    let mut txs = setup(&a);
    txs.push(anchor_tx);
    txs.push(tx(
        &issuer().public(),
        vec![set_options(None, None, Some((&b.public(), 1)))],
        600,
        1,
        &issuer(),
    ));
    let h = history(&txs, 1).await;
    assert_eq!(
        anchor_signer_status(&h, &verified, &issuer().public()),
        SignerStatus::NotYetAdded
    );
}

#[tokio::test]
async fn key_removed_before_the_anchor() {
    let a = kp("anchor A");
    let (anchor_tx, verified) = anchor(&a, 500, 2);
    let mut txs = setup(&a);
    txs.push(tx(
        &issuer().public(),
        vec![set_options(None, None, Some((&a.public(), 0)))],
        300,
        1,
        &issuer(),
    ));
    txs.push(anchor_tx);
    let h = history(&txs, 1).await;
    assert_eq!(
        anchor_signer_status(&h, &verified, &issuer().public()),
        SignerStatus::Removed {
            at: Position {
                ledger: 300,
                tx_order: 1,
                op_index: 0
            }
        }
    );
}

#[tokio::test]
async fn pages_through_long_histories() {
    let a = kp("anchor A");
    let mut txs = setup(&a);
    // 450 anchors: three pages of 200.
    let mut last = None;
    for l in 0..450u32 {
        let (t, v) = anchor(&a, 1_000 + l, 1);
        txs.push(t);
        last = Some(v);
    }
    let (_s, h) = horizon(&txs, 1, 200).await;
    let hist = horizon_history(
        &h,
        &reqwest::Client::new(),
        &network(),
        &issuer().public(),
        10,
    )
    .await
    .unwrap();
    assert_eq!(hist.coverage, Coverage::Complete);
    assert!(matches!(
        anchor_signer_status(&hist, &last.unwrap(), &issuer().public()),
        SignerStatus::Valid { .. }
    ));
    // A page limit that is too small is an error, not a silently partial history.
    let (_s, h) = horizon(&txs, 1, 200).await;
    assert!(
        horizon_history(
            &h,
            &reqwest::Client::new(),
            &network(),
            &issuer().public(),
            2
        )
        .await
        .is_err()
    );
}

#[tokio::test]
async fn a_source_cannot_misattribute_a_change() {
    let a = kp("anchor A");
    let mut txs = setup(&a);
    // The record claims another transaction's hash for this envelope.
    txs[1].hash = "00".repeat(32);
    let (_s, h) = horizon(&txs, 1, 200).await;
    assert!(
        horizon_history(
            &h,
            &reqwest::Client::new(),
            &network(),
            &issuer().public(),
            10
        )
        .await
        .is_err()
    );
}

/// A fake history archive: transactions by hash.
struct FakeArchive(HashMap<String, Tx>);

impl ChainReader for FakeArchive {
    async fn transaction(&self, hash: &str, ledger_hint: Option<u32>) -> ChainResult<Lookup> {
        Ok(match self.0.get(hash) {
            Some(t) if Some(t.ledger) == ledger_hint => Lookup::Found(ChainTx {
                hash: t.hash.clone(),
                ledger: t.ledger,
                closed_at: time::OffsetDateTime::UNIX_EPOCH,
                successful: true,
                envelope_xdr: t.envelope_xdr.clone(),
                application_order: Some(t.order),
            }),
            _ => Lookup::NotFound,
        })
    }
}

#[tokio::test]
async fn pruned_history_needs_the_verified_list() {
    let a = kp("anchor A");
    let (anchor_tx, verified) = anchor(&a, 5_000, 2);
    let older = setup(&a); // creation and layout, both older than Horizon's window
    let recent = vec![anchor_tx];
    let h = history(&recent, 4_000).await;
    assert_eq!(h.coverage, Coverage::From(4_000));
    assert_eq!(
        anchor_signer_status(&h, &verified, &issuer().public()),
        SignerStatus::Undetermined
    );

    let archive = FakeArchive(older.iter().map(|t| (t.hash.clone(), t.clone())).collect());
    let listed: Vec<ListedChange> = older
        .iter()
        .map(|t| ListedChange {
            ledger: t.ledger,
            tx_hash: t.hash.clone(),
        })
        .collect();
    let changes = verify_listed(&archive, &network(), &issuer().public(), &listed)
        .await
        .unwrap();
    let (combined, provenance) = combine(h.clone(), changes.clone()).unwrap();
    assert_eq!(provenance, Provenance::Listed);
    assert!(matches!(
        anchor_signer_status(&combined, &verified, &issuer().public()),
        SignerStatus::Valid { .. }
    ));

    // The list must reach back to the account's creation.
    assert!(combine(h.clone(), changes[1..].to_vec()).is_none());
    // A listed transaction the archive does not have, or at another ledger: the list is wrong.
    let wrong = vec![ListedChange {
        ledger: 102,
        tx_hash: older[1].hash.clone(),
    }];
    assert!(
        verify_listed(&archive, &network(), &issuer().public(), &wrong)
            .await
            .is_err()
    );
    // A listed transaction that changes no signer (an anchor) is refused too.
    let archive = FakeArchive(HashMap::from([(
        verified.tx_hash.clone(),
        anchor(&a, 5_000, 2).0,
    )]));
    let not_a_change = vec![ListedChange {
        ledger: 5_000,
        tx_hash: verified.tx_hash.clone(),
    }];
    assert!(
        verify_listed(&archive, &network(), &issuer().public(), &not_a_change)
            .await
            .is_err()
    );
}

#[tokio::test]
async fn sources_must_agree_inside_the_window() {
    let a = kp("anchor A");
    let older = setup(&a);
    // Horizon's window starts at 101: it has the layout change, but not the creation.
    let h = history(&older[1..], 101).await;
    let archive = FakeArchive(older.iter().map(|t| (t.hash.clone(), t.clone())).collect());
    let listed: Vec<ListedChange> = older
        .iter()
        .map(|t| ListedChange {
            ledger: t.ledger,
            tx_hash: t.hash.clone(),
        })
        .collect();
    let changes = verify_listed(&archive, &network(), &issuer().public(), &listed)
        .await
        .unwrap();
    assert!(combine(h, changes.clone()).is_some());
    // Horizon's window shows nothing at 101: the list claims a change the chain does not have there.
    let empty = history(&[], 101).await;
    assert!(combine(empty, changes).is_none());
}
