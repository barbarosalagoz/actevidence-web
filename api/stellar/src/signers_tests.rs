#![allow(clippy::unwrap_used, clippy::expect_used)]

use sha2::{Digest, Sha256};
use stellar_xdr::{
    CreateAccountOp, FeeBumpTransaction, FeeBumpTransactionEnvelope, FeeBumpTransactionExt,
    FeeBumpTransactionInnerTx, Memo, MuxedAccount, Operation, OperationBody, Preconditions,
    ReadXdr, SequenceNumber, SetOptionsOp, Signer, SignerKey, Transaction, TransactionEnvelope,
    TransactionExt, TransactionV1Envelope, Uint256, VecM, WriteXdr,
};

use crate::{
    AccountId, Keypair, Limits,
    signers::{Change, Coverage, Position, SignerChange, SignerStatus, signer_changes, status_at},
};

fn key(s: &str) -> AccountId {
    Keypair::from_seed(&Sha256::digest(s.as_bytes()).into()).public()
}

fn issuer() -> AccountId {
    key("issuer")
}

fn at(ledger: u32, tx_order: u32) -> Position {
    Position {
        ledger,
        tx_order,
        op_index: 0,
    }
}

fn ch(ledger: u32, tx_order: u32, change: Change) -> SignerChange {
    SignerChange {
        at: at(ledger, tx_order),
        change,
    }
}

fn add(ledger: u32, k: &AccountId, weight: u32) -> SignerChange {
    ch(ledger, 1, Change::Signer { key: *k, weight })
}

/// The production layout, set up at ledger 101: master weight 2, thresholds low 1, anchor key A weight 1.
fn base(a: &AccountId) -> Vec<SignerChange> {
    vec![
        ch(100, 1, Change::Created),
        ch(101, 1, Change::MasterWeight(2)),
        ch(101, 1, Change::LowThreshold(1)),
        add(101, a, 1),
    ]
}

fn status(changes: &[SignerChange], k: &AccountId, anchor: (u32, u32)) -> SignerStatus {
    status_at(changes, Coverage::Complete, k, &issuer(), anchor)
}

#[test]
fn a_key_valid_at_the_anchor_ledger() {
    let a = key("anchor A");
    let changes = base(&a);
    assert_eq!(
        status(&changes, &a, (500, 3)),
        SignerStatus::Valid {
            since: at(101, 1),
            weight: 1
        }
    );
    // Still valid at an anchor after a later rotation that removes it (the removal comes after).
    let mut rotated = changes.clone();
    rotated.push(add(900, &a, 0));
    assert_eq!(
        status(&rotated, &a, (500, 3)),
        SignerStatus::Valid {
            since: at(101, 1),
            weight: 1
        }
    );
}

#[test]
fn a_key_added_after_the_anchor() {
    let a = key("anchor A");
    let b = key("anchor B");
    let mut changes = base(&a);
    changes.push(add(600, &b, 1));
    assert_eq!(status(&changes, &b, (500, 3)), SignerStatus::NotYetAdded);
    // Added in the same ledger but in a later transaction than the anchor: not yet.
    changes.push(ch(
        500,
        7,
        Change::Signer {
            key: key("anchor C"),
            weight: 1,
        },
    ));
    assert_eq!(
        status(&changes, &key("anchor C"), (500, 3)),
        SignerStatus::NotYetAdded
    );
    // In an earlier transaction of the same ledger: already valid.
    assert!(matches!(
        status(&changes, &key("anchor C"), (500, 8)),
        SignerStatus::Valid { .. }
    ));
    // Never added at all.
    assert_eq!(
        status(&changes, &key("stranger"), (500, 3)),
        SignerStatus::NotYetAdded
    );
}

#[test]
fn a_key_removed_before_the_anchor() {
    let a = key("anchor A");
    let mut changes = base(&a);
    changes.push(add(300, &a, 0));
    assert_eq!(
        status(&changes, &a, (500, 3)),
        SignerStatus::Removed { at: at(300, 1) }
    );
    // Re-added later: valid again from the re-add, removed in between.
    changes.push(add(450, &a, 1));
    assert_eq!(
        status(&changes, &a, (500, 3)),
        SignerStatus::Valid {
            since: at(450, 1),
            weight: 1
        }
    );
    assert_eq!(
        status(&changes, &a, (400, 1)),
        SignerStatus::Removed { at: at(300, 1) }
    );
}

#[test]
fn thresholds_and_the_master_key() {
    let a = key("anchor A");
    let mut changes = base(&a);
    // Raising the low threshold above the key's weight disables it for anchoring.
    changes.push(ch(200, 1, Change::LowThreshold(2)));
    assert_eq!(
        status(&changes, &a, (500, 3)),
        SignerStatus::InsufficientWeight {
            weight: 1,
            threshold: 2
        }
    );
    // The master key (weight 2) signs anything low-threshold.
    assert_eq!(
        status(&changes, &issuer(), (500, 3)),
        SignerStatus::Valid {
            since: at(100, 1),
            weight: 2
        }
    );
    changes.push(ch(300, 1, Change::MasterWeight(0)));
    assert_eq!(
        status(&changes, &issuer(), (500, 3)),
        SignerStatus::InsufficientWeight {
            weight: 0,
            threshold: 2
        }
    );
    // Merged account: nothing is valid.
    let mut merged = base(&a);
    merged.push(ch(300, 1, Change::Merged));
    assert_eq!(
        status(&merged, &a, (500, 1)),
        SignerStatus::Removed { at: at(300, 1) }
    );
}

#[test]
fn incomplete_history_decides_nothing() {
    let a = key("anchor A");
    let changes = base(&a);
    assert_eq!(
        status_at(&changes, Coverage::From(90), &a, &issuer(), (500, 1)),
        SignerStatus::Undetermined
    );
    // Complete coverage claimed, but without the account's creation: refused.
    assert_eq!(
        status(&changes[1..], &a, (500, 1)),
        SignerStatus::Undetermined
    );
}

fn envelope(source: &AccountId, ops: Vec<Operation>) -> Vec<u8> {
    let tx = Transaction {
        source_account: MuxedAccount::Ed25519(Uint256(source.0)),
        fee: 100,
        seq_num: SequenceNumber(1),
        cond: Preconditions::None,
        memo: Memo::None,
        operations: ops.try_into().unwrap(),
        ext: TransactionExt::V0,
    };
    TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: VecM::default(),
    })
    .to_xdr(Limits::none())
    .unwrap()
}

fn set_signer(
    op_source: Option<&AccountId>,
    k: &AccountId,
    weight: u32,
    low: Option<u32>,
) -> Operation {
    Operation {
        source_account: op_source.map(|s| MuxedAccount::Ed25519(Uint256(s.0))),
        body: OperationBody::SetOptions(SetOptionsOp {
            inflation_dest: None,
            clear_flags: None,
            set_flags: None,
            master_weight: None,
            low_threshold: low,
            med_threshold: None,
            high_threshold: None,
            home_domain: None,
            signer: Some(Signer {
                key: SignerKey::Ed25519(Uint256(k.0)),
                weight,
            }),
        }),
    }
}

#[test]
fn changes_are_extracted_from_envelopes() {
    let a = key("anchor A");
    let other = key("someone else");
    // The issuer's own transaction.
    let env = envelope(&issuer(), vec![set_signer(None, &a, 1, Some(1))]);
    let got = signer_changes(&env, &issuer(), 101, 2).unwrap();
    assert_eq!(
        got,
        vec![
            SignerChange {
                at: Position {
                    ledger: 101,
                    tx_order: 2,
                    op_index: 0
                },
                change: Change::LowThreshold(1)
            },
            SignerChange {
                at: Position {
                    ledger: 101,
                    tx_order: 2,
                    op_index: 0
                },
                change: Change::Signer { key: a, weight: 1 }
            },
        ]
    );
    // Another account's set_options does not change the issuer; an operation whose source is the issuer
    // inside another account's transaction does.
    let env = envelope(
        &other,
        vec![
            set_signer(None, &a, 5, None),
            set_signer(Some(&issuer()), &a, 0, None),
        ],
    );
    let got = signer_changes(&env, &issuer(), 300, 1).unwrap();
    assert_eq!(
        got,
        vec![SignerChange {
            at: Position {
                ledger: 300,
                tx_order: 1,
                op_index: 1
            },
            change: Change::Signer { key: a, weight: 0 }
        }]
    );
    // The funder's create_account marks the issuer's creation.
    let create = Operation {
        source_account: None,
        body: OperationBody::CreateAccount(CreateAccountOp {
            destination: stellar_xdr::AccountId(stellar_xdr::PublicKey::PublicKeyTypeEd25519(
                Uint256(issuer().0),
            )),
            starting_balance: 100_000_000,
        }),
    };
    let got = signer_changes(&envelope(&other, vec![create]), &issuer(), 100, 1).unwrap();
    assert_eq!(got[0].change, Change::Created);
    // Fee bumps are unwrapped.
    let inner = TransactionEnvelope::from_xdr(
        envelope(&issuer(), vec![set_signer(None, &a, 1, None)]),
        Limits::none(),
    )
    .unwrap();
    let TransactionEnvelope::Tx(inner) = inner else {
        unreachable!()
    };
    let bump = TransactionEnvelope::TxFeeBump(FeeBumpTransactionEnvelope {
        tx: FeeBumpTransaction {
            fee_source: MuxedAccount::Ed25519(Uint256(other.0)),
            fee: 1_000,
            inner_tx: FeeBumpTransactionInnerTx::Tx(inner),
            ext: FeeBumpTransactionExt::V0,
        },
        signatures: VecM::default(),
    })
    .to_xdr(Limits::none())
    .unwrap();
    assert_eq!(signer_changes(&bump, &issuer(), 5, 1).unwrap().len(), 1);
    assert!(signer_changes(b"garbage", &issuer(), 5, 1).is_err());
}
