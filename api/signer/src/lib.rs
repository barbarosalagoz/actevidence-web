//! The anchor signer (docs/VERIFIED.md, "Anchor signer"). It is the only program that ever holds the
//! anchor key. It listens on a Unix socket only, has no network access, and signs exactly one
//! transaction shape (actevidence-stellar's anchor transaction) for requests of exactly this form:
//! `{"job_id", "sha256", "sequence", "fee", "max_time"}`. It refuses a fee above the cap, a max_time
//! outside its window, more than `max_per_hour` new signatures in an hour, and a second, different
//! transaction for a job whose previous one could still be applied. An identical request gets the
//! same (deterministic) signature again. Every new signature is appended to a local signing log.

pub mod keyfile;
pub mod log;
pub mod server;

use actevidence_stellar::{AccountId, AnchorParams, Keypair, Network, hex_lower, sign_anchor};
use serde::{Deserialize, Serialize};

use crate::log::{LogEntry, SigningLog};

/// A request is one JSON line of at most this many bytes.
pub const MAX_REQUEST_BYTES: usize = 512;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Limits {
    pub max_fee: u32,
    /// max_time must be after now and at most this many seconds ahead.
    pub max_time_window_secs: u64,
    pub max_per_hour: usize,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Request {
    pub job_id: String,
    pub sha256: [u8; 32],
    pub sequence: i64,
    pub fee: u32,
    pub max_time: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    BadRequest,
    FeeAboveCap,
    MaxTimeOutOfWindow,
    RateLimited,
    JobInFlight,
    Internal,
}

impl Refusal {
    pub fn code(self) -> &'static str {
        match self {
            Refusal::BadRequest => "bad_request",
            Refusal::FeeAboveCap => "fee_above_cap",
            Refusal::MaxTimeOutOfWindow => "max_time_out_of_window",
            Refusal::RateLimited => "rate_limited",
            Refusal::JobInFlight => "job_in_flight",
            Refusal::Internal => "internal",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Response {
    Signed {
        tx_hash: String,
        envelope_xdr: String,
    },
    Refused(Refusal),
}

impl Response {
    /// One JSON line.
    pub fn to_line(&self) -> String {
        #[derive(Serialize)]
        struct Signed<'a> {
            ok: bool,
            tx_hash: &'a str,
            envelope_xdr: &'a str,
        }
        #[derive(Serialize)]
        struct Refused {
            ok: bool,
            error: &'static str,
        }
        let json = match self {
            Response::Signed {
                tx_hash,
                envelope_xdr,
            } => serde_json::to_string(&Signed {
                ok: true,
                tx_hash,
                envelope_xdr,
            }),
            Response::Refused(why) => serde_json::to_string(&Refused {
                ok: false,
                error: why.code(),
            }),
        };
        // Serializing these plain structs cannot fail; if it ever did, say so without detail.
        json.unwrap_or_else(|_| "{\"ok\":false,\"error\":\"internal\"}".to_owned()) + "\n"
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RawRequest {
    job_id: String,
    sha256: String,
    sequence: i64,
    fee: u32,
    max_time: u64,
}

fn is_lower_hex(s: &str) -> bool {
    s.bytes()
        .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// A UUID in its canonical lower-case form (the job ids are the database's anchor ids).
fn is_uuid(s: &str) -> bool {
    s.len() == 36
        && s.char_indices().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                c == '-'
            } else {
                c.is_ascii_digit() || ('a'..='f').contains(&c)
            }
        })
}

/// Parses and validates one request line. Anything but exactly the five fields, well-formed, is refused.
pub fn parse_request(line: &[u8]) -> Result<Request, Refusal> {
    if line.len() > MAX_REQUEST_BYTES {
        return Err(Refusal::BadRequest);
    }
    let raw: RawRequest = serde_json::from_slice(line).map_err(|_| Refusal::BadRequest)?;
    if !is_uuid(&raw.job_id)
        || raw.sha256.len() != 64
        || !is_lower_hex(&raw.sha256)
        || raw.sequence <= 0
        || raw.fee == 0
    {
        return Err(Refusal::BadRequest);
    }
    let mut sha256 = [0u8; 32];
    for (i, byte) in sha256.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&raw.sha256[2 * i..2 * i + 2], 16)
            .map_err(|_| Refusal::BadRequest)?;
    }
    Ok(Request {
        job_id: raw.job_id,
        sha256,
        sequence: raw.sequence,
        fee: raw.fee,
        max_time: raw.max_time,
    })
}

/// Only testnet until the owner approves mainnet (Phase 7). `network` is the configured name.
pub fn check_network(network: &str, passphrase: &str) -> Result<Network, String> {
    actevidence_stellar::testnet_only(network, passphrase)
}

pub struct Signer {
    network: Network,
    issuer: AccountId,
    key: Keypair,
    limits: Limits,
    log: SigningLog,
}

impl Signer {
    pub fn new(
        network: Network,
        issuer: AccountId,
        key: Keypair,
        limits: Limits,
        log: SigningLog,
    ) -> Self {
        Self {
            network,
            issuer,
            key,
            limits,
            log,
        }
    }

    pub fn public_key(&self) -> AccountId {
        self.key.public()
    }

    /// Handles one request line at time `now` (unix seconds).
    pub fn handle(&mut self, line: &[u8], now: u64) -> Response {
        match self.sign(line, now) {
            Ok((tx_hash, envelope_xdr)) => Response::Signed {
                tx_hash,
                envelope_xdr,
            },
            Err(why) => Response::Refused(why),
        }
    }

    fn sign(&mut self, line: &[u8], now: u64) -> Result<(String, String), Refusal> {
        let r = parse_request(line)?;
        if r.fee > self.limits.max_fee {
            return Err(Refusal::FeeAboveCap);
        }
        if r.max_time <= now || r.max_time > now.saturating_add(self.limits.max_time_window_secs) {
            return Err(Refusal::MaxTimeOutOfWindow);
        }
        let params = AnchorParams {
            source: self.issuer,
            sequence: r.sequence,
            fee: r.fee,
            max_time: r.max_time,
            memo_hash: r.sha256,
        };
        let signed =
            sign_anchor(&self.network, &params, &self.key).map_err(|_| Refusal::Internal)?;
        let tx_hash = signed.hash_hex();
        let entries = self.log.entries();
        // The same transaction again (a worker retrying): the same signature, nothing new logged.
        if entries
            .iter()
            .any(|e| e.job_id == r.job_id && e.tx_hash == tx_hash)
        {
            return Ok((tx_hash, signed.envelope_xdr));
        }
        // Another transaction for a job whose last one could still be applied: never.
        if entries
            .iter()
            .any(|e| e.job_id == r.job_id && e.max_time >= now)
        {
            return Err(Refusal::JobInFlight);
        }
        let last_hour = entries
            .iter()
            .filter(|e| e.at.saturating_add(3_600) > now)
            .count();
        if last_hour >= self.limits.max_per_hour {
            return Err(Refusal::RateLimited);
        }
        // Logged before the signature leaves the signer.
        self.log
            .append(LogEntry {
                at: now,
                job_id: r.job_id,
                sha256: hex_lower(&r.sha256),
                sequence: r.sequence,
                fee: r.fee,
                max_time: r.max_time,
                tx_hash: tx_hash.clone(),
            })
            .map_err(|_| Refusal::Internal)?;
        Ok((tx_hash, signed.envelope_xdr))
    }
}

#[cfg(test)]
mod tests;
