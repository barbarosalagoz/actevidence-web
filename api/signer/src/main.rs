//! anchor-signer: holds the anchor key and signs anchor transactions over a Unix socket.
//! Configuration (environment; see docs/VERIFIED.md, "Anchor signer"):
//!   STELLAR_NETWORK (testnet only), STELLAR_NETWORK_PASSPHRASE, ISSUER_ACCOUNT,
//!   ANCHOR_SIGNER_PUBLIC_KEY, ANCHOR_SIGNING_SECRET_FILE (mode 600, in a mode-700 directory),
//!   ANCHOR_SIGNER_SOCKET (its directory: mode 700 or 750), SIGNER_STATE_DIR (mode 700: the signing
//!   log), MAX_FEE_STROOPS, SIGNER_MAX_TIME_WINDOW_SECS (default 300), SIGNER_MAX_PER_HOUR (default 60).
//! ANCHOR_SIGNING_SECRET in the environment is refused.

use std::{os::unix::fs::PermissionsExt, path::Path, process::ExitCode};

use actevidence_anchor_signer::{Limits, Signer, check_network, keyfile, log::SigningLog, server};
use actevidence_stellar::AccountId;

fn var(name: &str) -> Result<String, String> {
    std::env::var(name).map_err(|_| format!("{name} is required"))
}

fn number<T: std::str::FromStr>(name: &str, default: Option<T>) -> Result<T, String> {
    match std::env::var(name) {
        Ok(v) => v.parse().map_err(|_| format!("{name} must be a number")),
        Err(_) => default.ok_or(format!("{name} is required")),
    }
}

fn run() -> Result<(), String> {
    keyfile::refuse_env_secret(std::env::var("ANCHOR_SIGNING_SECRET").ok().as_deref())?;
    let network = check_network(
        &var("STELLAR_NETWORK")?,
        &var("STELLAR_NETWORK_PASSPHRASE")?,
    )?;
    let issuer = AccountId::parse(&var("ISSUER_ACCOUNT")?)
        .map_err(|_| "ISSUER_ACCOUNT is not a G... key")?;
    let public = AccountId::parse(&var("ANCHOR_SIGNER_PUBLIC_KEY")?)
        .map_err(|_| "ANCHOR_SIGNER_PUBLIC_KEY is not a G... key")?;
    let key = keyfile::load_keypair(Path::new(&var("ANCHOR_SIGNING_SECRET_FILE")?), &public)?;
    let limits = Limits {
        max_fee: number("MAX_FEE_STROOPS", None)?,
        max_time_window_secs: number("SIGNER_MAX_TIME_WINDOW_SECS", Some(300))?,
        max_per_hour: number("SIGNER_MAX_PER_HOUR", Some(60))?,
    };
    let state = std::path::PathBuf::from(var("SIGNER_STATE_DIR")?);
    let state_mode = std::fs::metadata(&state)
        .map_err(|e| format!("SIGNER_STATE_DIR: {}", e.kind()))?
        .permissions()
        .mode();
    if state_mode & 0o077 != 0 {
        return Err("SIGNER_STATE_DIR must be mode 700".into());
    }
    let log = SigningLog::open(&state.join("signing-log.jsonl"))?;
    let socket = std::path::PathBuf::from(var("ANCHOR_SIGNER_SOCKET")?);
    let (dir, name) = match (socket.parent(), socket.file_name().and_then(|n| n.to_str())) {
        (Some(d), Some(n)) => (d.to_owned(), n.to_owned()),
        _ => return Err("ANCHOR_SIGNER_SOCKET must be a path to a socket file".into()),
    };
    let mut signer = Signer::new(network, issuer, key, limits, log);
    let listener = server::bind(&dir, &name)?;
    eprintln!(
        "{{\"event\":\"signer.ready\",\"signer\":\"{}\",\"issuer\":\"{issuer}\",\"network\":\"testnet\"}}",
        signer.public_key()
    );
    server::serve(&listener, &mut signer, &|| false)
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!(
                "{{\"event\":\"signer.refused_to_start\",\"reason\":{}}}",
                serde_json::Value::String(e)
            );
            ExitCode::FAILURE
        }
    }
}
