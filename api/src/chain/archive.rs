//! The official Stellar history archives: full history, public, no key. A transaction is found by its
//! ledger (which we record when an anchor is confirmed): the checkpoint containing that ledger holds its
//! transaction set, its results and its ledger header. Files are gzip-compressed streams of XDR records
//! with RFC 5531 record marks; sizes are bounded before and after decompression.

use std::io::Read;

use actevidence_stellar::{Network, hex_lower};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use flate2::read::GzDecoder;
use serde::Deserialize;
use stellar_xdr::{
    GeneralizedTransactionSet, LedgerHeaderHistoryEntry, Limits, ReadXdr, TransactionEnvelope,
    TransactionHistoryEntry, TransactionHistoryEntryExt, TransactionHistoryResultEntry,
    TransactionPhase, TransactionResultResult, TxSetComponent, WriteXdr,
};
use time::OffsetDateTime;
use url::Url;

use super::{
    ChainError, ChainReader, ChainResult, ChainTx, HTTP_TIMEOUT, Lookup, MAX_JSON_BYTES,
    is_tx_hash, read_limited, with_trailing_slash,
};

const SOURCE: &str = "history archive";
/// A compressed checkpoint file (64 ledgers). Mainnet files are a few MB; this leaves ample room.
pub const MAX_COMPRESSED_BYTES: usize = 128 * 1024 * 1024;
/// After decompression (guards against decompression bombs).
pub const MAX_DECOMPRESSED_BYTES: u64 = 1024 * 1024 * 1024;
/// One XDR record (one ledger's transactions or results).
const MAX_RECORD_BYTES: usize = 256 * 1024 * 1024;
const CHECKPOINT_FREQUENCY: u32 = 64;

#[derive(Clone)]
pub struct Archive {
    http: reqwest::Client,
    base: Url,
    network: Network,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct HistoryArchiveState {
    current_ledger: u32,
    network_passphrase: Option<String>,
}

/// The checkpoint ledger whose files contain `ledger` (checkpoints end at 63, 127, 191, ...).
pub fn checkpoint_of(ledger: u32) -> u32 {
    (ledger / CHECKPOINT_FREQUENCY + 1) * CHECKPOINT_FREQUENCY - 1
}

/// `transactions/00/3d/09/transactions-003d093f.xdr.gz` and the like.
pub fn file_path(category: &str, checkpoint: u32) -> String {
    let hex = format!("{checkpoint:08x}");
    format!(
        "{category}/{}/{}/{}/{category}-{hex}.xdr.gz",
        &hex[0..2],
        &hex[2..4],
        &hex[4..6]
    )
}

impl Archive {
    pub fn new(http: reqwest::Client, base: Url, network: Network) -> Self {
        Self {
            http,
            base: with_trailing_slash(base),
            network,
        }
    }

    fn url(&self, path: &str) -> ChainResult<Url> {
        self.base
            .join(path)
            .map_err(|_| ChainError::Decode(SOURCE, "base URL"))
    }

    /// The latest published checkpoint. Also checks that the archive belongs to our network.
    pub async fn current_ledger(&self) -> ChainResult<u32> {
        let response = self
            .http
            .get(self.url(".well-known/stellar-history.json")?)
            .timeout(HTTP_TIMEOUT)
            .send()
            .await
            .map_err(|_| ChainError::Transport(SOURCE))?;
        if !response.status().is_success() {
            return Err(ChainError::Status(SOURCE, response.status().as_u16()));
        }
        let body = read_limited(response, MAX_JSON_BYTES, SOURCE).await?;
        let has: HistoryArchiveState = serde_json::from_slice(&body)
            .map_err(|_| ChainError::Decode(SOURCE, "stellar-history.json"))?;
        if has
            .network_passphrase
            .as_deref()
            .is_some_and(|p| p != self.network.passphrase())
        {
            return Err(ChainError::Decode(SOURCE, "archive is for another network"));
        }
        Ok(has.current_ledger)
    }

    async fn download(&self, category: &str, checkpoint: u32) -> ChainResult<Vec<u8>> {
        let response = self
            .http
            .get(self.url(&file_path(category, checkpoint))?)
            .timeout(HTTP_TIMEOUT * 6)
            .send()
            .await
            .map_err(|_| ChainError::Transport(SOURCE))?;
        if !response.status().is_success() {
            return Err(ChainError::Status(SOURCE, response.status().as_u16()));
        }
        read_limited(response, MAX_COMPRESSED_BYTES, SOURCE).await
    }
}

/// Decompresses a checkpoint file and returns the first record of type `T` that `pick` accepts.
pub fn find_record<T: ReadXdr, R>(
    gz: &[u8],
    mut pick: impl FnMut(T) -> Option<R>,
) -> ChainResult<Option<R>> {
    let mut stream = GzDecoder::new(gz).take(MAX_DECOMPRESSED_BYTES);
    loop {
        let mut mark = [0u8; 4];
        if !read_exact_or_eof(&mut stream, &mut mark)? {
            return Ok(None);
        }
        let mark = u32::from_be_bytes(mark);
        // RFC 5531 record marking: high bit = last fragment. Archives write one fragment per record.
        if mark >> 31 != 1 {
            return Err(ChainError::Decode(SOURCE, "fragmented record"));
        }
        let len = (mark & 0x7fff_ffff) as usize;
        if len > MAX_RECORD_BYTES {
            return Err(ChainError::TooLarge(SOURCE));
        }
        let mut record = vec![0u8; len];
        stream
            .read_exact(&mut record)
            .map_err(|_| ChainError::Decode(SOURCE, "truncated record"))?;
        let limits = Limits { depth: 256, len };
        let value =
            T::from_xdr(&record, limits).map_err(|_| ChainError::Decode(SOURCE, "XDR record"))?;
        if let Some(found) = pick(value) {
            return Ok(Some(found));
        }
    }
}

/// `Ok(false)` on a clean end of stream; an error on a partial read.
fn read_exact_or_eof(r: &mut impl Read, buf: &mut [u8]) -> ChainResult<bool> {
    let mut filled = 0;
    while filled < buf.len() {
        match r.read(&mut buf[filled..]) {
            Ok(0) if filled == 0 => return Ok(false),
            Ok(0) => return Err(ChainError::Decode(SOURCE, "truncated record mark")),
            Ok(n) => filled += n,
            Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
            Err(_) => return Err(ChainError::Decode(SOURCE, "gzip")),
        }
    }
    Ok(true)
}

/// Every transaction envelope in a ledger's transaction set, whatever its generation.
pub fn envelopes(entry: TransactionHistoryEntry) -> Vec<TransactionEnvelope> {
    match entry.ext {
        TransactionHistoryEntryExt::V0 => entry.tx_set.txs.to_vec(),
        TransactionHistoryEntryExt::V1(GeneralizedTransactionSet::V1(set)) => set
            .phases
            .iter()
            .flat_map(|phase| match phase {
                TransactionPhase::V0(components) => components
                    .iter()
                    .flat_map(|TxSetComponent::TxsetCompTxsMaybeDiscountedFee(c)| c.txs.to_vec())
                    .collect::<Vec<_>>(),
                TransactionPhase::V1(parallel) => parallel
                    .execution_stages
                    .iter()
                    .flat_map(|stage| stage.0.iter().flat_map(|cluster| cluster.0.to_vec()))
                    .collect(),
            })
            .collect(),
    }
}

impl ChainReader for Archive {
    async fn transaction(&self, hash: &str, ledger_hint: Option<u32>) -> ChainResult<Lookup> {
        if !is_tx_hash(hash) {
            return Err(ChainError::Decode(SOURCE, "malformed hash"));
        }
        // The archive is indexed by ledger, not by hash.
        let Some(ledger) = ledger_hint else {
            return Ok(Lookup::OutOfRange);
        };
        let checkpoint = checkpoint_of(ledger);
        if checkpoint > self.current_ledger().await? {
            return Ok(Lookup::OutOfRange); // not published yet
        }
        let (txs, results, headers) = tokio::try_join!(
            self.download("transactions", checkpoint),
            self.download("results", checkpoint),
            self.download("ledger", checkpoint),
        )?;
        let network_id = self.network.id();
        let wanted = hash.to_owned();
        tokio::task::spawn_blocking(move || -> ChainResult<Lookup> {
            let envelope = find_record(&txs, |entry: TransactionHistoryEntry| {
                (entry.ledger_seq == ledger).then(|| {
                    envelopes(entry)
                        .into_iter()
                        .find(|env| env.hash(network_id).is_ok_and(|h| hex_lower(&h) == wanted))
                })
            })?
            .flatten();
            let Some(envelope) = envelope else {
                return Ok(Lookup::NotFound);
            };
            let (successful, application_order) =
                find_record(&results, |entry: TransactionHistoryResultEntry| {
                    (entry.ledger_seq == ledger).then(|| {
                        entry
                            .tx_result_set
                            .results
                            .iter()
                            .position(|pair| hex_lower(&pair.transaction_hash.0) == wanted)
                            .map(|i| {
                                // Results are stored in apply order: the index gives the 1-based order.
                                let ok = matches!(
                                    entry.tx_result_set.results[i].result.result,
                                    TransactionResultResult::TxSuccess(_)
                                        | TransactionResultResult::TxFeeBumpInnerSuccess(_)
                                );
                                (ok, u32::try_from(i + 1).ok())
                            })
                    })
                })?
                .flatten()
                .ok_or(ChainError::Decode(
                    SOURCE,
                    "no result for a transaction in the set",
                ))?;
            let close_time = find_record(&headers, |entry: LedgerHeaderHistoryEntry| {
                (entry.header.ledger_seq == ledger).then_some(entry.header.scp_value.close_time.0)
            })?
            .ok_or(ChainError::Decode(SOURCE, "ledger header missing"))?;
            Ok(Lookup::Found(ChainTx {
                hash: wanted,
                ledger,
                closed_at: OffsetDateTime::from_unix_timestamp(
                    i64::try_from(close_time).unwrap_or(i64::MAX),
                )
                .map_err(|_| ChainError::Decode(SOURCE, "close time"))?,
                successful,
                application_order,
                envelope_xdr: B64.encode(
                    envelope
                        .to_xdr(Limits::none())
                        .map_err(|_| ChainError::Decode(SOURCE, "envelope"))?,
                ),
            }))
        })
        .await
        .map_err(|_| ChainError::Decode(SOURCE, "decoder task"))?
    }
}
