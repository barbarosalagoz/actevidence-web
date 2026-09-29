//! Stellar RPC (JSON-RPC 2.0): the network's passphrase, the latest ledger and base fee, fee stats, the
//! issuer's sequence number, `sendTransaction` and `getTransaction`. RPC keeps about a week of
//! history, so it is used to submit and confirm, never for long-term verification.

use std::time::Duration;

use actevidence_stellar::AccountId;
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::{Deserialize, de::DeserializeOwned};
use serde_json::json;
use stellar_xdr::{
    LedgerEntryData, LedgerHeader, LedgerKey, LedgerKeyAccount, Limits, PublicKey, ReadXdr,
    Uint256, WriteXdr,
};
use time::OffsetDateTime;
use url::Url;

use super::{
    ChainError, ChainReader, ChainResult, ChainTx, HTTP_TIMEOUT, Lookup, MAX_JSON_BYTES,
    is_tx_hash, read_limited,
};

const SOURCE: &str = "rpc";
const XDR_LIMITS: Limits = Limits {
    depth: 64,
    len: 64 * 1024,
};

#[derive(Clone)]
pub struct Rpc {
    http: reqwest::Client,
    url: Url,
}

#[derive(Deserialize)]
struct Envelope<R> {
    result: Option<R>,
    error: Option<RpcErrorBody>,
}

#[derive(Deserialize)]
struct RpcErrorBody {
    code: i64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LatestLedger {
    pub sequence: u32,
    pub close_time: i64,
    /// The network's base fee per operation, from the ledger header.
    pub base_fee: u32,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SendOutcome {
    Pending,
    Duplicate,
    TryAgainLater,
    /// Rejected at submission (for example bad sequence or bad auth). The transaction will not be
    /// applied, but the worker still waits for max_time before rebuilding (docs/VERIFIED.md).
    Error {
        result_xdr: Option<String>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TxStatus {
    NotFound {
        latest_ledger: u32,
        oldest_ledger: u32,
        latest_close_time: i64,
    },
    Success(ChainTx),
    Failed {
        ledger: u32,
    },
}

/// The fee to offer for one anchor: the network's base fee, or the 90th percentile of recent inclusion
/// fees when the network is busier; never above `cap` (then the job fails and alerts, see
/// `app.fail_anchor`).
pub fn anchor_fee(base_fee: u32, inclusion_p90: u32, cap: u32) -> Result<u32, u32> {
    let fee = base_fee.max(inclusion_p90).max(1);
    if fee > cap { Err(fee) } else { Ok(fee) }
}

impl Rpc {
    pub fn new(http: reqwest::Client, url: Url) -> Self {
        Self { http, url }
    }

    async fn call<R: DeserializeOwned>(
        &self,
        method: &'static str,
        params: serde_json::Value,
    ) -> ChainResult<R> {
        let body = json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
        let response = self
            .http
            .post(self.url.clone())
            .json(&body)
            .timeout(HTTP_TIMEOUT)
            .send()
            .await
            .map_err(|_| ChainError::Transport(SOURCE))?;
        let status = response.status().as_u16();
        if status != 200 {
            return Err(ChainError::Status(SOURCE, status));
        }
        let bytes = read_limited(response, MAX_JSON_BYTES, SOURCE).await?;
        let envelope: Envelope<R> = serde_json::from_slice(&bytes)
            .map_err(|_| ChainError::Decode(SOURCE, "JSON-RPC response"))?;
        match (envelope.result, envelope.error) {
            (Some(result), None) => Ok(result),
            (_, Some(e)) => Err(ChainError::Rpc {
                method,
                code: e.code,
            }),
            (None, None) => Err(ChainError::Decode(SOURCE, "empty JSON-RPC response")),
        }
    }

    /// The passphrase the RPC node serves; the worker refuses to start if it differs from configuration.
    pub async fn network_passphrase(&self) -> ChainResult<String> {
        #[derive(Deserialize)]
        struct R {
            passphrase: String,
        }
        Ok(self.call::<R>("getNetwork", json!({})).await?.passphrase)
    }

    pub async fn latest_ledger(&self) -> ChainResult<LatestLedger> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct R {
            sequence: u32,
            close_time: String,
            header_xdr: String,
        }
        let r: R = self.call("getLatestLedger", json!({})).await?;
        let header = B64
            .decode(&r.header_xdr)
            .ok()
            .and_then(|b| LedgerHeader::from_xdr(b, XDR_LIMITS).ok())
            .ok_or(ChainError::Decode(SOURCE, "ledger header"))?;
        if header.ledger_seq != r.sequence {
            return Err(ChainError::Decode(SOURCE, "ledger header sequence"));
        }
        Ok(LatestLedger {
            sequence: r.sequence,
            close_time: r
                .close_time
                .parse()
                .map_err(|_| ChainError::Decode(SOURCE, "closeTime"))?,
            base_fee: header.base_fee,
        })
    }

    /// The 90th percentile of recent inclusion fees for classic transactions, per operation.
    pub async fn inclusion_fee_p90(&self) -> ChainResult<u32> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct R {
            inclusion_fee: Stats,
        }
        #[derive(Deserialize)]
        struct Stats {
            p90: String,
        }
        let r: R = self.call("getFeeStats", json!({})).await?;
        r.inclusion_fee
            .p90
            .parse()
            .map_err(|_| ChainError::Decode(SOURCE, "inclusionFee.p90"))
    }

    /// The account's current sequence number (the next transaction uses this plus one). `None` if the
    /// account does not exist.
    pub async fn account_sequence(&self, account: &AccountId) -> ChainResult<Option<i64>> {
        #[derive(Deserialize)]
        struct R {
            #[serde(default)]
            entries: Vec<Entry>,
        }
        #[derive(Deserialize)]
        struct Entry {
            xdr: String,
        }
        let key = LedgerKey::Account(LedgerKeyAccount {
            account_id: stellar_xdr::AccountId(PublicKey::PublicKeyTypeEd25519(Uint256(account.0))),
        });
        let key = B64.encode(
            key.to_xdr(Limits::none())
                .map_err(|_| ChainError::Decode(SOURCE, "ledger key"))?,
        );
        let r: R = self
            .call("getLedgerEntries", json!({ "keys": [key] }))
            .await?;
        let Some(entry) = r.entries.first() else {
            return Ok(None);
        };
        match B64
            .decode(&entry.xdr)
            .ok()
            .and_then(|b| LedgerEntryData::from_xdr(b, XDR_LIMITS).ok())
        {
            Some(LedgerEntryData::Account(a)) => Ok(Some(a.seq_num.0)),
            _ => Err(ChainError::Decode(SOURCE, "account entry")),
        }
    }

    /// Submits a signed envelope. The node's hash must equal ours (it is recorded before submitting).
    pub async fn send(&self, envelope_xdr: &str, expected_hash: &str) -> ChainResult<SendOutcome> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct R {
            hash: String,
            status: String,
            error_result_xdr: Option<String>,
        }
        let r: R = self
            .call("sendTransaction", json!({ "transaction": envelope_xdr }))
            .await?;
        if r.hash != expected_hash {
            return Err(ChainError::Decode(
                SOURCE,
                "sendTransaction hash differs from ours",
            ));
        }
        Ok(match r.status.as_str() {
            "PENDING" => SendOutcome::Pending,
            "DUPLICATE" => SendOutcome::Duplicate,
            "TRY_AGAIN_LATER" => SendOutcome::TryAgainLater,
            "ERROR" => SendOutcome::Error {
                result_xdr: r.error_result_xdr,
            },
            _ => return Err(ChainError::Decode(SOURCE, "sendTransaction status")),
        })
    }

    pub async fn get_transaction(&self, hash: &str) -> ChainResult<TxStatus> {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct R {
            status: String,
            tx_hash: Option<String>,
            latest_ledger: u32,
            latest_ledger_close_time: String,
            oldest_ledger: u32,
            ledger: Option<u32>,
            application_order: Option<u32>,
            created_at: Option<String>,
            envelope_xdr: Option<String>,
        }
        if !is_tx_hash(hash) {
            return Err(ChainError::Decode(SOURCE, "malformed hash"));
        }
        let r: R = self.call("getTransaction", json!({ "hash": hash })).await?;
        let decode = |what| ChainError::Decode(SOURCE, what);
        match r.status.as_str() {
            "NOT_FOUND" => Ok(TxStatus::NotFound {
                latest_ledger: r.latest_ledger,
                oldest_ledger: r.oldest_ledger,
                latest_close_time: r
                    .latest_ledger_close_time
                    .parse()
                    .map_err(|_| decode("latestLedgerCloseTime"))?,
            }),
            "FAILED" => Ok(TxStatus::Failed {
                ledger: r.ledger.ok_or(decode("ledger"))?,
            }),
            "SUCCESS" => {
                let created_at: i64 = r
                    .created_at
                    .ok_or(decode("createdAt"))?
                    .parse()
                    .map_err(|_| decode("createdAt"))?;
                Ok(TxStatus::Success(ChainTx {
                    hash: r.tx_hash.unwrap_or_else(|| hash.to_owned()),
                    ledger: r.ledger.ok_or(decode("ledger"))?,
                    closed_at: OffsetDateTime::from_unix_timestamp(created_at)
                        .map_err(|_| decode("createdAt"))?,
                    successful: true,
                    envelope_xdr: r.envelope_xdr.ok_or(decode("envelopeXdr"))?,
                    application_order: r.application_order,
                }))
            }
            _ => Err(decode("getTransaction status")),
        }
    }

    /// Polls `getTransaction` with backoff (1 s, doubling, at most 8 s apart) until the transaction is
    /// found or `timeout` has passed. A timeout returns the last `NotFound`: the caller then follows
    /// the recovery rule (look up again; rebuild only after max_time).
    pub async fn wait_for(&self, hash: &str, timeout: Duration) -> ChainResult<TxStatus> {
        let deadline = tokio::time::Instant::now() + timeout;
        let mut delay = Duration::from_secs(1);
        loop {
            let status = self.get_transaction(hash).await?;
            if !matches!(status, TxStatus::NotFound { .. })
                || tokio::time::Instant::now() + delay > deadline
            {
                return Ok(status);
            }
            tokio::time::sleep(delay).await;
            delay = (delay * 2).min(Duration::from_secs(8));
        }
    }
}

/// For recovery within RPC's retention window only.
impl ChainReader for Rpc {
    async fn transaction(&self, hash: &str, ledger_hint: Option<u32>) -> ChainResult<Lookup> {
        Ok(match self.get_transaction(hash).await? {
            TxStatus::Success(tx) => Lookup::Found(tx),
            TxStatus::Failed { ledger } => Lookup::Found(ChainTx {
                hash: hash.to_owned(),
                ledger,
                closed_at: OffsetDateTime::UNIX_EPOCH,
                successful: false,
                envelope_xdr: String::new(),
                application_order: None,
            }),
            TxStatus::NotFound {
                oldest_ledger,
                latest_ledger,
                ..
            } => match ledger_hint {
                Some(l) if l < oldest_ledger || l > latest_ledger => Lookup::OutOfRange,
                _ => Lookup::NotFound,
            },
        })
    }
}
