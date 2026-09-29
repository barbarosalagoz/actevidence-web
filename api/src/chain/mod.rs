//! ActEvidence Verified, chain side (docs/VERIFIED.md): submitting and confirming anchor transactions
//! (Stellar RPC), and reading them back later (`ChainReader`: Horizon within its window, the official
//! history archives for full history). No StellarExpert.
//!
//! Every URL here comes from configuration; nothing fetches a user-supplied URL. A source is never
//! trusted on its word: `verify_anchor` re-derives the transaction hash from the envelope the source
//! returned and checks the envelope's shape, issuer, signer and memo itself.

pub mod archive;
pub mod horizon;
pub mod rpc;
pub mod signers;

use std::time::Duration;

use actevidence_stellar::{AccountId, CheckedAnchor, Network, check_anchor_envelope};
use time::OffsetDateTime;
use url::Url;

/// Responses we read are small (a transaction, a ledger header); archive files are bounded separately.
pub const MAX_JSON_BYTES: usize = 1024 * 1024;
pub const HTTP_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, thiserror::Error)]
pub enum ChainError {
    #[error("network error talking to {0}")]
    Transport(&'static str),
    #[error("{0} answered HTTP {1}")]
    Status(&'static str, u16),
    #[error("{0} sent a response over the size limit")]
    TooLarge(&'static str),
    #[error("unexpected response from {0}: {1}")]
    Decode(&'static str, &'static str),
    #[error("RPC error {code} from {method}")]
    Rpc { method: &'static str, code: i64 },
}

pub type ChainResult<T> = Result<T, ChainError>;

/// A transaction as a chain source reports it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChainTx {
    /// As claimed by the source; `verify_anchor` recomputes it from the envelope.
    pub hash: String,
    pub ledger: u32,
    pub closed_at: OffsetDateTime,
    pub successful: bool,
    /// Base64 `TransactionEnvelope`.
    pub envelope_xdr: String,
    /// 1-based position of the transaction in its ledger's apply order, when the source knows it.
    pub application_order: Option<u32>,
}

/// The transaction's apply order from a Horizon paging token (a TOID: ledger << 32 | order << 12 | op).
pub fn toid_order(paging_token: &str) -> Option<u32> {
    let toid: u64 = paging_token.parse().ok()?;
    u32::try_from((toid >> 12) & 0xF_FFFF)
        .ok()
        .filter(|o| *o > 0)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Lookup {
    Found(ChainTx),
    /// The source covers the ledger range asked about and has no such transaction.
    NotFound,
    /// The source cannot answer for that ledger (outside its history window).
    OutOfRange,
}

/// Reads a transaction by hash. `ledger_hint`, when known (it is stored once an anchor is confirmed),
/// lets a source decide whether the ledger is within its range, and is required by the archive reader.
pub trait ChainReader {
    fn transaction(
        &self,
        hash: &str,
        ledger_hint: Option<u32>,
    ) -> impl Future<Output = ChainResult<Lookup>> + Send;
}

/// Asks `first`, then `second` when `first` cannot answer for that ledger. `NotFound` from a source
/// that covers the range is final.
pub struct Tiered<A, B> {
    pub first: A,
    pub second: B,
}

impl<A: ChainReader + Sync, B: ChainReader + Sync> ChainReader for Tiered<A, B> {
    async fn transaction(&self, hash: &str, ledger_hint: Option<u32>) -> ChainResult<Lookup> {
        match self.first.transaction(hash, ledger_hint).await? {
            Lookup::OutOfRange => self.second.transaction(hash, ledger_hint).await,
            found_or_not => Ok(found_or_not),
        }
    }
}

/// A transaction that is on chain, successful, and is exactly our anchor of `expected_memo` from the
/// issuer, signed by an accepted key.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct VerifiedAnchor {
    pub tx_hash: String,
    pub ledger: u32,
    pub closed_at: OffsetDateTime,
    pub application_order: Option<u32>,
    pub checked: CheckedAnchor,
}

#[derive(Debug, PartialEq, Eq)]
pub enum AnchorCheck {
    Verified(Box<VerifiedAnchor>),
    NotFound,
    OutOfRange,
    /// Found, but not a valid anchor of this hash: the reason is for logs, never for clients.
    Invalid(&'static str),
}

pub fn check_found(
    tx: &ChainTx,
    network: &Network,
    issuer: &AccountId,
    accepted_signers: &[AccountId],
    tx_hash: &str,
    expected_memo: &[u8; 32],
) -> AnchorCheck {
    if !tx.successful {
        return AnchorCheck::Invalid("transaction failed");
    }
    let Ok(checked) = check_anchor_envelope(network, &tx.envelope_xdr, issuer, accepted_signers)
    else {
        return AnchorCheck::Invalid(
            "not an anchor envelope from the issuer with an accepted signature",
        );
    };
    // The hash we asked for must be the hash of the envelope we got (a source cannot substitute one).
    if actevidence_stellar::hex_lower(&checked.hash) != tx_hash || tx.hash != tx_hash {
        return AnchorCheck::Invalid("hash mismatch");
    }
    if &checked.params.memo_hash != expected_memo {
        return AnchorCheck::Invalid("memo hash mismatch");
    }
    if tx.closed_at.unix_timestamp() > i64::try_from(checked.params.max_time).unwrap_or(i64::MAX) {
        return AnchorCheck::Invalid("closed after max_time");
    }
    AnchorCheck::Verified(Box::new(VerifiedAnchor {
        tx_hash: tx_hash.to_owned(),
        ledger: tx.ledger,
        closed_at: tx.closed_at,
        application_order: tx.application_order,
        checked,
    }))
}

/// Reads `tx_hash` from `reader` and checks it independently.
pub async fn verify_anchor(
    reader: &impl ChainReader,
    network: &Network,
    issuer: &AccountId,
    accepted_signers: &[AccountId],
    tx_hash: &str,
    expected_memo: &[u8; 32],
    ledger_hint: Option<u32>,
) -> ChainResult<AnchorCheck> {
    if !is_tx_hash(tx_hash) {
        return Ok(AnchorCheck::Invalid("malformed hash"));
    }
    Ok(match reader.transaction(tx_hash, ledger_hint).await? {
        Lookup::Found(tx) => check_found(
            &tx,
            network,
            issuer,
            accepted_signers,
            tx_hash,
            expected_memo,
        ),
        Lookup::NotFound => AnchorCheck::NotFound,
        Lookup::OutOfRange => AnchorCheck::OutOfRange,
    })
}

/// `Url::join` replaces the last path segment unless the base ends with a slash.
pub(crate) fn with_trailing_slash(mut url: Url) -> Url {
    if !url.path().ends_with('/') {
        let path = format!("{}/", url.path());
        url.set_path(&path);
    }
    url
}

pub fn is_tx_hash(s: &str) -> bool {
    s.len() == 64
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Reads a response body up to `max` bytes; larger bodies are refused, not truncated.
pub(crate) async fn read_limited(
    mut response: reqwest::Response,
    max: usize,
    source: &'static str,
) -> ChainResult<Vec<u8>> {
    if response.content_length().is_some_and(|n| n > max as u64) {
        return Err(ChainError::TooLarge(source));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| ChainError::Transport(source))?
    {
        if body.len() + chunk.len() > max {
            return Err(ChainError::TooLarge(source));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

#[cfg(test)]
mod tests;
