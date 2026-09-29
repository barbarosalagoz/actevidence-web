//! Client for the anchor signer's Unix socket (one request line, one response line). The worker never
//! holds a key; it asks the signer, which applies its own limits. Errors carry no request or response
//! content.

use std::{path::Path, time::Duration};

use actevidence_stellar::hex_lower;
use serde::Deserialize;
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    net::UnixStream,
};

const TIMEOUT: Duration = Duration::from_secs(10);
/// A signed anchor envelope is a few hundred bytes of base64.
const MAX_RESPONSE_BYTES: u64 = 8 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SignerReply {
    Signed {
        tx_hash: String,
        envelope_xdr: String,
    },
    Refused(String),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Reply {
    ok: bool,
    tx_hash: Option<String>,
    envelope_xdr: Option<String>,
    error: Option<String>,
}

pub async fn request_signature(
    socket: &Path,
    job_id: &str,
    sha256: &[u8; 32],
    sequence: i64,
    fee: u32,
    max_time: u64,
) -> Result<SignerReply, String> {
    let line = serde_json::json!({
        "job_id": job_id,
        "sha256": hex_lower(sha256),
        "sequence": sequence,
        "fee": fee,
        "max_time": max_time,
    })
    .to_string()
        + "\n";
    let exchange = async {
        let mut stream = UnixStream::connect(socket)
            .await
            .map_err(|e| format!("signer socket: {}", e.kind()))?;
        stream
            .write_all(line.as_bytes())
            .await
            .map_err(|e| format!("signer write: {}", e.kind()))?;
        let mut out = String::new();
        BufReader::new(stream)
            .take(MAX_RESPONSE_BYTES)
            .read_line(&mut out)
            .await
            .map_err(|e| format!("signer read: {}", e.kind()))?;
        Ok::<_, String>(out)
    };
    let out = tokio::time::timeout(TIMEOUT, exchange)
        .await
        .map_err(|_| "signer timed out".to_owned())??;
    let reply: Reply = serde_json::from_str(out.trim_end())
        .map_err(|_| "unexpected signer response".to_owned())?;
    match reply {
        Reply {
            ok: true,
            tx_hash: Some(tx_hash),
            envelope_xdr: Some(envelope_xdr),
            error: None,
        } => Ok(SignerReply::Signed {
            tx_hash,
            envelope_xdr,
        }),
        Reply {
            ok: false,
            error: Some(code),
            ..
        } if code.bytes().all(|b| b.is_ascii_lowercase() || b == b'_') => {
            Ok(SignerReply::Refused(code))
        }
        _ => Err("unexpected signer response".into()),
    }
}
