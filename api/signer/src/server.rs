//! The Unix socket: one request line per connection, one response line back. No TCP anywhere.

use std::{
    io::{BufRead, BufReader, Read, Write},
    os::unix::{
        fs::{FileTypeExt, PermissionsExt},
        net::{UnixListener, UnixStream},
    },
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use crate::{MAX_REQUEST_BYTES, Response, Signer};

/// Binds the socket inside `dir` (which must exist, with no access for others: mode 700, or 750 when a
/// group is shared with the worker) and gives it mode 660.
pub fn bind(dir: &Path, name: &str) -> Result<UnixListener, String> {
    let mode = std::fs::metadata(dir)
        .map_err(|e| format!("socket directory: {}", e.kind()))?
        .permissions()
        .mode();
    if mode & 0o007 != 0 {
        return Err("the socket directory must give others no access (mode 700 or 750)".into());
    }
    let path = dir.join(name);
    if let Ok(meta) = std::fs::symlink_metadata(&path) {
        if !meta.file_type().is_socket() {
            return Err("the socket path exists and is not a socket".into());
        }
        std::fs::remove_file(&path).map_err(|e| format!("stale socket: {}", e.kind()))?;
    }
    let listener = UnixListener::bind(&path).map_err(|e| format!("bind: {}", e.kind()))?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o660))
        .map_err(|e| format!("socket mode: {}", e.kind()))?;
    Ok(listener)
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// One structured log line on stderr: an event, a job id or error code, a transaction hash. Never the
/// key, the request or the signature.
fn log(event: &str, detail: &str) {
    eprintln!("{{\"event\":\"{event}\",\"detail\":\"{detail}\"}}");
}

fn handle(stream: UnixStream, signer: &mut Signer) -> Result<(), String> {
    stream
        .set_read_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| e.kind().to_string())?;
    stream
        .set_write_timeout(Some(Duration::from_secs(5)))
        .map_err(|e| e.kind().to_string())?;
    let mut line = Vec::new();
    let limit = u64::try_from(MAX_REQUEST_BYTES + 2).unwrap_or(u64::MAX);
    BufReader::new(stream.try_clone().map_err(|e| e.kind().to_string())?)
        .take(limit)
        .read_until(b'\n', &mut line)
        .map_err(|e| e.kind().to_string())?;
    while line.last().is_some_and(|b| *b == b'\n' || *b == b'\r') {
        line.pop();
    }
    let response = signer.handle(&line, now());
    match &response {
        Response::Signed { tx_hash, .. } => log("signer.signed", tx_hash),
        Response::Refused(why) => log("signer.refused", why.code()),
    }
    (&stream)
        .write_all(response.to_line().as_bytes())
        .map_err(|e| e.kind().to_string())
}

/// Serves connections until `stop` returns true (checked after each connection).
pub fn serve(
    listener: &UnixListener,
    signer: &mut Signer,
    stop: &dyn Fn() -> bool,
) -> Result<(), String> {
    for stream in listener.incoming() {
        if stop() {
            break;
        }
        match stream {
            Ok(s) => {
                if let Err(e) = handle(s, signer) {
                    log("signer.connection_error", &e.replace('"', "'"));
                }
            }
            Err(e) => log("signer.accept_error", &e.kind().to_string()),
        }
    }
    Ok(())
}
