//! Horizon (`GET /transactions/{hash}`). SDF's public mainnet Horizon keeps a rolling year of history;
//! outside it, a transaction is `OutOfRange`, not `NotFound`.

use serde::Deserialize;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use url::Url;

use super::{
    ChainError, ChainReader, ChainResult, ChainTx, HTTP_TIMEOUT, Lookup, MAX_JSON_BYTES,
    is_tx_hash, read_limited, toid_order, with_trailing_slash,
};

const SOURCE: &str = "horizon";

#[derive(Clone)]
pub struct Horizon {
    http: reqwest::Client,
    base: Url,
}

#[derive(Deserialize)]
struct TxResource {
    hash: String,
    ledger: u32,
    created_at: String,
    successful: bool,
    envelope_xdr: String,
    paging_token: String,
}

#[derive(Deserialize)]
struct Root {
    history_elder_ledger: u32,
    history_latest_ledger: u32,
    network_passphrase: String,
}

/// Horizon's view of its own history.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Window {
    pub elder_ledger: u32,
    pub latest_ledger: u32,
}

impl Horizon {
    pub fn new(http: reqwest::Client, base: Url) -> Self {
        Self {
            http,
            base: with_trailing_slash(base),
        }
    }

    pub(crate) fn url(&self, path: &str) -> ChainResult<Url> {
        self.base
            .join(path)
            .map_err(|_| ChainError::Decode(SOURCE, "base URL"))
    }

    async fn get_json<T: for<'de> Deserialize<'de>>(
        &self,
        url: Url,
    ) -> ChainResult<Result<T, u16>> {
        let response = self
            .http
            .get(url)
            .header("accept", "application/hal+json, application/json")
            .timeout(HTTP_TIMEOUT)
            .send()
            .await
            .map_err(|_| ChainError::Transport(SOURCE))?;
        let status = response.status().as_u16();
        if status != 200 {
            return Ok(Err(status));
        }
        let body = read_limited(response, MAX_JSON_BYTES, SOURCE).await?;
        serde_json::from_slice(&body)
            .map(Ok)
            .map_err(|_| ChainError::Decode(SOURCE, "JSON"))
    }

    async fn root(&self) -> ChainResult<Root> {
        match self.get_json::<Root>(self.url("./")?).await? {
            Ok(root) => Ok(root),
            Err(status) => Err(ChainError::Status(SOURCE, status)),
        }
    }

    pub async fn window(&self) -> ChainResult<Window> {
        let root = self.root().await?;
        Ok(Window {
            elder_ledger: root.history_elder_ledger,
            latest_ledger: root.history_latest_ledger,
        })
    }

    /// The passphrase this Horizon serves, to check against configuration at startup.
    pub async fn network_passphrase(&self) -> ChainResult<String> {
        Ok(self.root().await?.network_passphrase)
    }
}

impl ChainReader for Horizon {
    async fn transaction(&self, hash: &str, ledger_hint: Option<u32>) -> ChainResult<Lookup> {
        if !is_tx_hash(hash) {
            return Err(ChainError::Decode(SOURCE, "malformed hash"));
        }
        match self
            .get_json::<TxResource>(self.url(&format!("transactions/{hash}"))?)
            .await?
        {
            Ok(tx) => {
                let closed_at = OffsetDateTime::parse(&tx.created_at, &Rfc3339)
                    .map_err(|_| ChainError::Decode(SOURCE, "created_at"))?;
                Ok(Lookup::Found(ChainTx {
                    hash: tx.hash,
                    ledger: tx.ledger,
                    closed_at,
                    successful: tx.successful,
                    envelope_xdr: tx.envelope_xdr,
                    application_order: toid_order(&tx.paging_token),
                }))
            }
            Err(410) => Ok(Lookup::OutOfRange),
            Err(404) => {
                // Pruned history also answers 404: decide from Horizon's own window and the ledger we
                // recorded. Without a hint, a miss is a miss.
                let Some(ledger) = ledger_hint else {
                    return Ok(Lookup::NotFound);
                };
                let window = self.window().await?;
                if ledger < window.elder_ledger || ledger > window.latest_ledger {
                    Ok(Lookup::OutOfRange)
                } else {
                    Ok(Lookup::NotFound)
                }
            }
            Err(status) => Err(ChainError::Status(SOURCE, status)),
        }
    }
}
