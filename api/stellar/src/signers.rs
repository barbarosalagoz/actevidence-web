//! Signer history of the issuer account, from the chain (docs/VERIFIED.md, "Anchor key validity").
//!
//! An anchor is signed by an anchor key, not the issuer's master key. Whether that key could sign for
//! the issuer when the anchor was applied is decided from the issuer account's own history: every
//! `set_options` that adds, removes or re-weights a signer, or changes the master weight or the low
//! threshold, is an on-chain operation with a ledger and an application order. This module extracts
//! those changes from transaction envelopes and replays them up to (not including) the anchor.
//!
//! Only the chain decides. The published list of anchor keys (stellar.toml) is a convenience copy.

use stellar_xdr::{
    FeeBumpTransactionInnerTx, Limits, MuxedAccount, OperationBody, PublicKey, ReadXdr, SignerKey,
    TransactionEnvelope, Uint256,
};

use crate::{AccountId, Error, Result};

/// Where a change happened: ledger, transaction application order within the ledger (1-based, as in
/// Horizon's paging tokens), and operation index within the transaction.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Position {
    pub ledger: u32,
    pub tx_order: u32,
    pub op_index: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Change {
    /// The account was created (history before this does not matter).
    Created,
    /// The account was merged away.
    Merged,
    /// An Ed25519 signer was added, re-weighted, or removed (weight 0).
    Signer {
        key: AccountId,
        weight: u32,
    },
    MasterWeight(u32),
    LowThreshold(u32),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct SignerChange {
    pub at: Position,
    pub change: Change,
}

/// The changes to `issuer`'s signers made by one successful transaction envelope (fee bumps unwrapped).
/// Operations whose effective source is another account are ignored, except a `create_account` or
/// `account_merge` that creates or merges the issuer.
pub fn signer_changes(
    envelope_xdr: &[u8],
    issuer: &AccountId,
    ledger: u32,
    tx_order: u32,
) -> Result<Vec<SignerChange>> {
    let envelope = TransactionEnvelope::from_xdr(
        envelope_xdr,
        Limits {
            depth: 64,
            len: 64 * 1024,
        },
    )
    .map_err(|_| Error::Shape("not an envelope"))?;
    let (tx_source, operations) = match &envelope {
        TransactionEnvelope::TxV0(e) => (e.tx.source_account_ed25519.0, e.tx.operations.as_slice()),
        TransactionEnvelope::Tx(e) => (muxed_key(&e.tx.source_account), e.tx.operations.as_slice()),
        TransactionEnvelope::TxFeeBump(e) => match &e.tx.inner_tx {
            FeeBumpTransactionInnerTx::Tx(inner) => (
                muxed_key(&inner.tx.source_account),
                inner.tx.operations.as_slice(),
            ),
        },
    };
    let mut out = Vec::new();
    for (i, op) in operations.iter().enumerate() {
        let at = Position {
            ledger,
            tx_order,
            op_index: u32::try_from(i).unwrap_or(u32::MAX),
        };
        let source = op.source_account.as_ref().map_or(tx_source, muxed_key);
        let mut push = |change| out.push(SignerChange { at, change });
        match &op.body {
            OperationBody::CreateAccount(c) => {
                let stellar_xdr::AccountId(PublicKey::PublicKeyTypeEd25519(Uint256(dest))) =
                    c.destination;
                if dest == issuer.0 {
                    push(Change::Created);
                }
            }
            OperationBody::AccountMerge(_) if source == issuer.0 => push(Change::Merged),
            OperationBody::SetOptions(s) if source == issuer.0 => {
                if let Some(w) = s.master_weight {
                    push(Change::MasterWeight(w));
                }
                if let Some(t) = s.low_threshold {
                    push(Change::LowThreshold(t));
                }
                if let Some(signer) = &s.signer
                    && let SignerKey::Ed25519(Uint256(key)) = signer.key
                {
                    push(Change::Signer {
                        key: AccountId(key),
                        weight: signer.weight,
                    });
                }
            }
            _ => {}
        }
    }
    Ok(out)
}

fn muxed_key(m: &MuxedAccount) -> [u8; 32] {
    match m {
        MuxedAccount::Ed25519(Uint256(k)) => *k,
        MuxedAccount::MuxedEd25519(x) => x.ed25519.0,
    }
}

/// How much of the issuer's history the changes cover.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Coverage {
    /// Every change since the account was created (the `Created` change is among them).
    Complete,
    /// Every change from this ledger on; earlier changes may be missing.
    From(u32),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SignerStatus {
    /// The key's weight met the low threshold just before the anchor.
    Valid { since: Position, weight: u32 },
    /// The key had not been added yet (it may have been added later).
    NotYetAdded,
    /// The key had been removed before the anchor.
    Removed { at: Position },
    /// The key was a signer, but below the low threshold.
    InsufficientWeight { weight: u32, threshold: u32 },
    /// The history does not reach back far enough to decide.
    Undetermined,
}

/// Replays `changes` and returns `key`'s status just before the transaction at `anchor` (ledger and
/// application order; changes in earlier transactions of the same ledger count, later ones do not).
/// Requires complete coverage: the state before the covered range is unknown.
pub fn status_at(
    changes: &[SignerChange],
    coverage: Coverage,
    key: &AccountId,
    issuer: &AccountId,
    anchor: (u32, u32),
) -> SignerStatus {
    if coverage != Coverage::Complete || !changes.iter().any(|c| c.change == Change::Created) {
        return SignerStatus::Undetermined;
    }
    let mut ordered: Vec<&SignerChange> = changes
        .iter()
        .filter(|c| (c.at.ledger, c.at.tx_order) < anchor)
        .collect();
    ordered.sort_by_key(|c| c.at);

    // Account state as created: master weight 1, thresholds 0, no other signers.
    let mut exists = false;
    let mut master_weight = 1u32;
    let mut low = 0u32;
    let mut weight = 0u32;
    let mut since: Option<Position> = None;
    let mut removed_at: Option<Position> = None;
    for c in ordered {
        match c.change {
            Change::Created => {
                exists = true;
                master_weight = 1;
                low = 0;
                weight = 0;
                since = None;
                removed_at = None;
            }
            Change::Merged => {
                exists = false;
                if weight > 0 || key == issuer {
                    removed_at = Some(c.at);
                }
                weight = 0;
                since = None;
            }
            Change::MasterWeight(w) => master_weight = w,
            Change::LowThreshold(t) => low = t,
            Change::Signer { key: k, weight: w } if &k == key && key != issuer => {
                if w == 0 {
                    if weight > 0 {
                        removed_at = Some(c.at);
                    }
                    since = None;
                } else if weight == 0 {
                    since = Some(c.at);
                }
                weight = w;
            }
            Change::Signer { .. } => {}
        }
    }
    let (weight, since) = if key == issuer {
        (if exists { master_weight } else { 0 }, since)
    } else {
        (weight, since)
    };
    if !exists && removed_at.is_none() {
        return SignerStatus::NotYetAdded;
    }
    let required = low.max(1);
    // The master key exists as long as the account does; weight 0 disables it.
    if key == issuer && exists && weight < required {
        return SignerStatus::InsufficientWeight {
            weight,
            threshold: required,
        };
    }
    match (weight, since) {
        (0, _) => removed_at.map_or(SignerStatus::NotYetAdded, |at| SignerStatus::Removed { at }),
        (w, _) if w < required => SignerStatus::InsufficientWeight {
            weight: w,
            threshold: required,
        },
        (w, Some(since)) => SignerStatus::Valid { since, weight: w },
        // The master key: valid since the account was created.
        (w, None) => SignerStatus::Valid {
            since: changes
                .iter()
                .filter(|c| c.change == Change::Created)
                .map(|c| c.at)
                .min()
                .unwrap_or(Position {
                    ledger: 0,
                    tx_order: 0,
                    op_index: 0,
                }),
            weight: w,
        },
    }
}
