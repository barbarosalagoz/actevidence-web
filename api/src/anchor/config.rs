//! The anchor worker's configuration, from the environment (docs/VERIFIED.md, "Anchor worker").

use std::{path::PathBuf, time::Duration};

use crate::anchor::worker::WorkerConfig;

pub struct AnchorWorkerSettings {
    pub database_url: String,
    pub rpc_url: url::Url,
    pub worker: WorkerConfig,
    pub idle: Duration,
}

/// The database URL carries a password: never printed.
impl std::fmt::Debug for AnchorWorkerSettings {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AnchorWorkerSettings")
            .field("database_url", &"<redacted>")
            .field("rpc_url", &self.rpc_url.as_str())
            .field("worker", &self.worker)
            .finish()
    }
}

/// Builds the settings from `lookup` (the environment in production; a map in tests).
pub fn from_lookup(
    lookup: &dyn Fn(&str) -> Option<String>,
    worker_id: String,
) -> Result<AnchorWorkerSettings, String> {
    // The worker never holds a key: refuse to run where the signer's secret is reachable.
    for key_var in ["ANCHOR_SIGNING_SECRET", "ANCHOR_SIGNING_SECRET_FILE"] {
        if lookup(key_var).is_some() {
            return Err(format!(
                "{key_var} is set for the worker: only the anchor signer may see the key"
            ));
        }
    }
    let var = |name: &str| {
        lookup(name)
            .filter(|v| !v.trim().is_empty())
            .ok_or(format!("{name} is required"))
    };
    let secs = |name: &str, default: u64| -> Result<u64, String> {
        lookup(name).map_or(Ok(default), |v| {
            v.parse()
                .map_err(|_| format!("{name} must be a number of seconds"))
        })
    };
    let network = actevidence_stellar::testnet_only(
        &var("STELLAR_NETWORK")?,
        &var("STELLAR_NETWORK_PASSPHRASE")?,
    )?;
    let account = |name: &str| {
        actevidence_stellar::AccountId::parse(&var(name)?)
            .map_err(|_| format!("{name} must be a G... public key"))
    };
    let rpc_url: url::Url = var("STELLAR_RPC_URL")?
        .parse()
        .map_err(|_| "STELLAR_RPC_URL is not a URL".to_owned())?;
    if rpc_url.scheme() != "https" {
        return Err("STELLAR_RPC_URL must use https".into());
    }
    let lease = secs("ANCHOR_LEASE_SECS", 120)?;
    let confirm_wait = secs("ANCHOR_CONFIRM_WAIT_SECS", 60)?;
    if !(30..=900).contains(&lease) || confirm_wait * 2 > lease {
        return Err(
            "ANCHOR_CONFIRM_WAIT_SECS must be at most half of ANCHOR_LEASE_SECS (30 to 900)".into(),
        );
    }
    let max_time_offset_secs = secs("ANCHOR_MAX_TIME_SECS", 120)?;
    if !(30..=300).contains(&max_time_offset_secs) {
        return Err("ANCHOR_MAX_TIME_SECS must be 30 to 300".into());
    }
    let worker = WorkerConfig {
        network,
        issuer: account("ISSUER_ACCOUNT")?,
        signer_public: account("ANCHOR_SIGNER_PUBLIC_KEY")?,
        signer_socket: PathBuf::from(var("ANCHOR_SIGNER_SOCKET")?),
        max_fee: var("MAX_FEE_STROOPS")?
            .parse()
            .map_err(|_| "MAX_FEE_STROOPS must be a number".to_owned())?,
        worker_id,
        lease_secs: i32::try_from(lease).unwrap_or(120),
        max_time_offset_secs,
        poll: Duration::from_secs(secs("ANCHOR_POLL_SECS", 3)?.max(1)),
        confirm_wait: Duration::from_secs(confirm_wait),
    };
    Ok(AnchorWorkerSettings {
        database_url: var("DATABASE_URL_ANCHOR_WORKER")?,
        rpc_url,
        worker,
        idle: Duration::from_secs(secs("ANCHOR_IDLE_SECS", 10)?.max(1)),
    })
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used)]
    use std::collections::HashMap;

    use super::*;

    fn base() -> HashMap<&'static str, String> {
        HashMap::from([
            (
                "DATABASE_URL_ANCHOR_WORKER",
                "postgres://ae_anchor_worker:x@db/actevidence".to_owned(),
            ),
            ("STELLAR_NETWORK", "testnet".to_owned()),
            (
                "STELLAR_NETWORK_PASSPHRASE",
                "Test SDF Network ; September 2015".to_owned(),
            ),
            (
                "STELLAR_RPC_URL",
                "https://soroban-testnet.stellar.org".to_owned(),
            ),
            (
                "ISSUER_ACCOUNT",
                "GB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3U".to_owned(),
            ),
            (
                "ANCHOR_SIGNER_PUBLIC_KEY",
                "GA4Q7P55GA4QF6BSAQ7MFCDSQRB3E3W6SWNHIHHNL7UFTO5HUJJIMOLY".to_owned(),
            ),
            (
                "ANCHOR_SIGNER_SOCKET",
                "/run/actevidence/anchor-signer.sock".to_owned(),
            ),
            ("MAX_FEE_STROOPS", "10000".to_owned()),
        ])
    }

    fn build(env: &HashMap<&'static str, String>) -> Result<AnchorWorkerSettings, String> {
        from_lookup(&|k| env.get(k).cloned(), "host:1".into())
    }

    #[test]
    fn defaults_are_safe() {
        let s = build(&base()).unwrap();
        assert_eq!(s.worker.max_fee, 10_000);
        assert_eq!(s.worker.max_time_offset_secs, 120);
        assert_eq!(s.worker.lease_secs, 120);
        assert!(
            s.worker.confirm_wait
                < Duration::from_secs(u64::try_from(s.worker.lease_secs).unwrap())
        );
        assert_eq!(
            s.worker.signer_socket,
            PathBuf::from("/run/actevidence/anchor-signer.sock")
        );
    }

    #[test]
    fn refuses_mainnet_missing_values_and_a_key_in_reach() {
        let mut env = base();
        env.insert("STELLAR_NETWORK", "mainnet".into());
        env.insert(
            "STELLAR_NETWORK_PASSPHRASE",
            "Public Global Stellar Network ; September 2015".into(),
        );
        assert!(build(&env).unwrap_err().contains("owner"));
        for missing in [
            "DATABASE_URL_ANCHOR_WORKER",
            "STELLAR_RPC_URL",
            "ISSUER_ACCOUNT",
            "ANCHOR_SIGNER_PUBLIC_KEY",
            "MAX_FEE_STROOPS",
        ] {
            let mut env = base();
            env.remove(missing);
            assert!(build(&env).is_err(), "{missing}");
        }
        for key_var in ["ANCHOR_SIGNING_SECRET", "ANCHOR_SIGNING_SECRET_FILE"] {
            let mut env = base();
            env.insert(key_var, "anything".into());
            let err = build(&env).unwrap_err();
            assert!(err.contains(key_var) && !err.contains("anything"), "{err}");
        }
        let mut env = base();
        env.insert(
            "STELLAR_RPC_URL",
            "http://soroban-testnet.stellar.org".into(),
        );
        assert!(build(&env).is_err(), "plain http");
        let mut env = base();
        env.insert("ISSUER_ACCOUNT", "SNOTANACCOUNT".into());
        assert!(build(&env).is_err());
        // Waiting for a confirmation must fit well inside the lease.
        let mut env = base();
        env.insert("ANCHOR_CONFIRM_WAIT_SECS", "200".into());
        assert!(build(&env).is_err());
    }
}
