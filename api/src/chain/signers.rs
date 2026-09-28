//! Was the anchor key a valid signer of the issuer account when the anchor was applied?
//! (docs/VERIFIED.md, "Anchor key validity"). The chain decides:
//!
//! 1. Horizon: every operation involving the issuer (`/accounts/{id}/operations`, with the transactions
//!    joined), in order. Each envelope's hash is recomputed and its signer changes are extracted here,
//!    not taken from Horizon's parsed fields. If the issuer's `create_account` is in Horizon's window, the
//!    history is complete.
//! 2. Otherwise (older history pruned), listed signer changes (ledger + transaction hash: our records, of
//!    which the stellar.toml list is a convenience copy) are each fetched from the history archive and
//!    verified; together with Horizon's window they make a complete history, whose earlier part rests on
//!    the list being complete. That is reported as `Provenance::Listed`, never as chain-only.

use actevidence_stellar::{
    AccountId, Network, hex_lower,
    signers::{Change, Coverage, SignerChange, SignerStatus, signer_changes, status_at},
};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::Deserialize;
use stellar_xdr::{Limits, ReadXdr, TransactionEnvelope};

use super::{
    ChainError, ChainReader, ChainResult, HTTP_TIMEOUT, Lookup, MAX_JSON_BYTES, VerifiedAnchor,
    horizon::Horizon, read_limited, toid_order,
};

const SOURCE: &str = "horizon";
const PAGE: u32 = 200;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignerHistory {
    pub changes: Vec<SignerChange>,
    pub coverage: Coverage,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Provenance {
    /// Every change since the account's creation, read from the chain.
    Chain,
    /// Horizon's window plus listed changes older than it, each verified in the history archive. That
    /// no older change is missing from the list rests on our records.
    Listed,
}

#[derive(Deserialize)]
struct Page {
    #[serde(rename = "_embedded")]
    embedded: Embedded,
}

#[derive(Deserialize)]
struct Embedded {
    records: Vec<OpRecord>,
}

#[derive(Deserialize)]
struct OpRecord {
    paging_token: String,
    transaction: Option<TxRecord>,
}

#[derive(Deserialize)]
struct TxRecord {
    hash: String,
    ledger: u32,
    successful: bool,
    envelope_xdr: String,
    paging_token: String,
}

/// Recomputes the envelope's hash (a source cannot attribute changes to another transaction) and
/// extracts the issuer's signer changes.
fn changes_from(
    network: &Network,
    issuer: &AccountId,
    tx_hash: &str,
    envelope_b64: &str,
    ledger: u32,
    tx_order: u32,
) -> ChainResult<Vec<SignerChange>> {
    let bytes = B64
        .decode(envelope_b64)
        .map_err(|_| ChainError::Decode(SOURCE, "envelope base64"))?;
    let envelope = TransactionEnvelope::from_xdr(
        &bytes,
        Limits {
            depth: 64,
            len: 64 * 1024,
        },
    )
    .map_err(|_| ChainError::Decode(SOURCE, "envelope"))?;
    let hash = envelope
        .hash(network.id())
        .map_err(|_| ChainError::Decode(SOURCE, "envelope hash"))?;
    if hex_lower(&hash) != tx_hash {
        return Err(ChainError::Decode(
            SOURCE,
            "transaction hash does not match its envelope",
        ));
    }
    signer_changes(&bytes, issuer, ledger, tx_order)
        .map_err(|_| ChainError::Decode(SOURCE, "operations"))
}

/// Reads the issuer's operations from Horizon, oldest first, up to `max_pages` pages of 200.
pub async fn horizon_history(
    horizon: &Horizon,
    http: &reqwest::Client,
    network: &Network,
    issuer: &AccountId,
    max_pages: u32,
) -> ChainResult<SignerHistory> {
    let window = horizon.window().await?;
    let mut changes = Vec::new();
    let mut seen_tx = std::collections::HashSet::new();
    let mut cursor = String::new();
    for _ in 0..max_pages {
        let mut url = horizon.url(&format!("accounts/{issuer}/operations"))?;
        url.query_pairs_mut()
            .append_pair("order", "asc")
            .append_pair("limit", &PAGE.to_string())
            .append_pair("join", "transactions");
        if !cursor.is_empty() {
            url.query_pairs_mut().append_pair("cursor", &cursor);
        }
        let response = http
            .get(url)
            .timeout(HTTP_TIMEOUT)
            .send()
            .await
            .map_err(|_| ChainError::Transport(SOURCE))?;
        match response.status().as_u16() {
            200 => {}
            // An account Horizon has never seen: nothing in its window.
            404 => break,
            s => return Err(ChainError::Status(SOURCE, s)),
        }
        let body = read_limited(response, MAX_JSON_BYTES * 16, SOURCE).await?;
        let page: Page = serde_json::from_slice(&body)
            .map_err(|_| ChainError::Decode(SOURCE, "operations page"))?;
        let n = page.embedded.records.len();
        for op in page.embedded.records {
            cursor = op.paging_token;
            let Some(tx) = op.transaction else {
                return Err(ChainError::Decode(
                    SOURCE,
                    "operation without its transaction (join)",
                ));
            };
            if !tx.successful || !seen_tx.insert(tx.hash.clone()) {
                continue;
            }
            let order =
                toid_order(&tx.paging_token).ok_or(ChainError::Decode(SOURCE, "paging token"))?;
            changes.extend(changes_from(
                network,
                issuer,
                &tx.hash,
                &tx.envelope_xdr,
                tx.ledger,
                order,
            )?);
        }
        if n < PAGE as usize {
            let coverage = if changes.iter().any(|c| c.change == Change::Created) {
                Coverage::Complete
            } else {
                Coverage::From(window.elder_ledger)
            };
            return Ok(SignerHistory { changes, coverage });
        }
    }
    Err(ChainError::TooLarge(SOURCE))
}

/// A signer change as listed in our records (and, as a convenience copy, in stellar.toml).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ListedChange {
    pub ledger: u32,
    pub tx_hash: String,
}

/// Fetches each listed transaction from `reader` (the history archive) and extracts its changes. A
/// listed transaction that is missing, failed or changes nothing is an error: the list is wrong.
pub async fn verify_listed(
    reader: &impl ChainReader,
    network: &Network,
    issuer: &AccountId,
    listed: &[ListedChange],
) -> ChainResult<Vec<SignerChange>> {
    let mut out = Vec::new();
    for l in listed {
        let Lookup::Found(tx) = reader.transaction(&l.tx_hash, Some(l.ledger)).await? else {
            return Err(ChainError::Decode(
                "history archive",
                "listed signer change not found",
            ));
        };
        if !tx.successful || tx.ledger != l.ledger {
            return Err(ChainError::Decode(
                "history archive",
                "listed signer change failed or moved",
            ));
        }
        let order = tx
            .application_order
            .ok_or(ChainError::Decode("history archive", "apply order"))?;
        let changes = changes_from(
            network,
            issuer,
            &l.tx_hash,
            &tx.envelope_xdr,
            tx.ledger,
            order,
        )?;
        if changes.is_empty() {
            return Err(ChainError::Decode(
                "history archive",
                "listed transaction changes no signer",
            ));
        }
        out.extend(changes);
    }
    Ok(out)
}

/// Combines Horizon's history with verified listed changes. A complete Horizon history needs no list.
/// Otherwise the list must reach back to the account's creation and every listed change inside
/// Horizon's window must also be in Horizon's history (the two sources agree).
pub fn combine(
    horizon: SignerHistory,
    listed: Vec<SignerChange>,
) -> Option<(SignerHistory, Provenance)> {
    match horizon.coverage {
        Coverage::Complete => Some((horizon, Provenance::Chain)),
        Coverage::From(elder) => {
            if !listed.iter().any(|c| c.change == Change::Created) {
                return None;
            }
            let in_window_agree = listed
                .iter()
                .filter(|c| c.at.ledger >= elder)
                .all(|c| horizon.changes.contains(c));
            if !in_window_agree {
                return None;
            }
            let mut changes: Vec<SignerChange> =
                listed.into_iter().filter(|c| c.at.ledger < elder).collect();
            changes.extend(horizon.changes);
            changes.sort_by_key(|c| c.at);
            Some((
                SignerHistory {
                    changes,
                    coverage: Coverage::Complete,
                },
                Provenance::Listed,
            ))
        }
    }
}

/// The signing key's status just before the verified anchor was applied.
pub fn anchor_signer_status(
    history: &SignerHistory,
    anchor: &VerifiedAnchor,
    issuer: &AccountId,
) -> SignerStatus {
    let Some(order) = anchor.application_order else {
        return SignerStatus::Undetermined;
    };
    status_at(
        &history.changes,
        history.coverage,
        &anchor.checked.signed_by,
        issuer,
        (anchor.ledger, order),
    )
}

#[cfg(test)]
#[path = "signers_tests.rs"]
mod tests;
