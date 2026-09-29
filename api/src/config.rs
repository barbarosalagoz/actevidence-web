//! Configuration from the environment. Every secret can also be read from `<NAME>_FILE`
//! (Docker secrets). Nothing secret has a default, and unsafe combinations are refused at startup.

use std::{env, fs, net::SocketAddr, time::Duration};

use anyhow::{Context, Result, bail, ensure};
use url::Url;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum AppEnv {
    Production,
    Development,
    Test,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TurnstileMode {
    /// Verify every submission with Cloudflare (required in production).
    Enforce {
        site_key: String,
        secret: String,
        verify_url: Url,
    },
    /// Local development only: no Turnstile check. Refused when APP_ENV=production.
    Disabled,
}

#[derive(Clone, Debug)]
pub struct Config {
    pub env: AppEnv,
    pub public_bind: SocketAddr,
    pub staff_bind: SocketAddr,
    pub allowed_origins: Vec<String>,
    /// Hostnames Turnstile may report. Defaults to the hosts of `allowed_origins`.
    pub turnstile_hostnames: Vec<String>,
    /// Trust `CF-Connecting-IP` (only behind Cloudflare Tunnel, where nothing else can reach the API).
    pub trust_cf_connecting_ip: bool,
    pub database_url_public: String,
    pub database_url_staff: String,
    pub database_url_maintenance: String,
    /// Role for the engine routes: may execute the queue functions and nothing else.
    pub database_url_engine: String,
    /// `aud` every engine token must carry.
    pub engine_audience: String,
    pub form_signing_key: Vec<u8>,
    pub ip_hash_key: Vec<u8>,
    /// SHA-256 of the staff bearer token (hex). The token itself is never stored.
    pub staff_token_sha256: [u8; 32],
    pub turnstile: TurnstileMode,
    pub smtp_url: Option<String>,
    pub notify_from: String,
    pub notify_to: Option<String>,
    pub staff_queue_url: String,
    pub retention_interval: Duration,
    pub outbox_interval: Duration,
    /// ActEvidence Verified (docs/VERIFIED.md); `None` until ISSUER_ACCOUNT is configured.
    pub verified: Option<VerifiedConfig>,
}

/// ActEvidence Verified settings for the API (the worker and the signer have their own).
#[derive(Clone, Debug)]
pub struct VerifiedConfig {
    /// Always "testnet" until the owner approves mainnet.
    pub network: String,
    pub issuer: actevidence_stellar::AccountId,
    pub max_attempts: i32,
    /// Largest PDF the upload accepts (the database allows at most 25 MB).
    pub pdf_max_bytes: usize,
    /// Printed in reports and returned on reserve: `<base><public_id>`.
    pub verify_base_url: String,
}

/// ActEvidence Verified is configured when ISSUER_ACCOUNT is set; testnet only.
fn verified_from_env() -> Result<Option<VerifiedConfig>> {
    let Some(issuer) = var("ISSUER_ACCOUNT") else {
        return Ok(None);
    };
    let network =
        var("STELLAR_NETWORK").context("STELLAR_NETWORK is required with ISSUER_ACCOUNT")?;
    let passphrase =
        var("STELLAR_NETWORK_PASSPHRASE").context("STELLAR_NETWORK_PASSPHRASE is required")?;
    actevidence_stellar::testnet_only(&network, &passphrase).map_err(anyhow::Error::msg)?;
    let issuer = actevidence_stellar::AccountId::parse(&issuer)
        .map_err(|_| anyhow::anyhow!("ISSUER_ACCOUNT must be a G... public key"))?;
    let max_attempts: i32 = var("ANCHOR_MAX_ATTEMPTS")
        .map_or(Ok(5), |v| v.parse())
        .context("ANCHOR_MAX_ATTEMPTS")?;
    ensure!(
        (1..=20).contains(&max_attempts),
        "ANCHOR_MAX_ATTEMPTS must be 1 to 20"
    );
    let pdf_max_bytes: usize = var("PDF_MAX_BYTES")
        .map_or(Ok(26_214_400), |v| v.parse())
        .context("PDF_MAX_BYTES")?;
    ensure!(
        (1..=26_214_400).contains(&pdf_max_bytes),
        "PDF_MAX_BYTES must be at most 26214400 (25 MB)"
    );
    let verify_base_url =
        var("VERIFY_BASE_URL").unwrap_or_else(|| "https://actevidence.tech/verify/".into());
    ensure!(
        verify_base_url.starts_with("https://") && verify_base_url.ends_with('/'),
        "VERIFY_BASE_URL must be an https URL ending in /"
    );
    Ok(Some(VerifiedConfig {
        network,
        issuer,
        max_attempts,
        pdf_max_bytes,
        verify_base_url,
    }))
}

fn var(name: &str) -> Option<String> {
    env::var(name).ok().filter(|v| !v.trim().is_empty())
}

/// Reads `NAME`, or the contents of the file named by `NAME_FILE`.
fn secret(name: &str) -> Result<Option<String>> {
    if let Some(v) = var(name) {
        return Ok(Some(v));
    }
    match var(&format!("{name}_FILE")) {
        Some(path) => {
            let v = fs::read_to_string(&path).with_context(|| format!("reading {name}_FILE"))?;
            Ok(Some(v.trim().to_owned()))
        }
        None => Ok(None),
    }
}

fn required_secret(name: &str) -> Result<String> {
    secret(name)?.with_context(|| format!("{name} (or {name}_FILE) is required"))
}

fn key(name: &str) -> Result<Vec<u8>> {
    let v = required_secret(name)?;
    if v.len() < 32 {
        bail!("{name} must be at least 32 characters");
    }
    Ok(v.into_bytes())
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let env = match var("APP_ENV").as_deref() {
            Some("production") | None => AppEnv::Production,
            Some("development") => AppEnv::Development,
            Some("test") => AppEnv::Test,
            Some(other) => bail!("APP_ENV must be production, development or test, not {other}"),
        };

        let allowed_origins: Vec<String> = var("ALLOWED_ORIGINS")
            .unwrap_or_else(|| "https://actevidence.tech".into())
            .split(',')
            .map(|s| s.trim().trim_end_matches('/').to_owned())
            .filter(|s| !s.is_empty())
            .collect();
        for origin in &allowed_origins {
            let url = Url::parse(origin).with_context(|| format!("invalid origin {origin}"))?;
            if env == AppEnv::Production && url.scheme() != "https" {
                bail!("production origins must use https: {origin}");
            }
        }
        let turnstile_hostnames = match var("TURNSTILE_ALLOWED_HOSTNAMES") {
            Some(v) => v
                .split(',')
                .map(|s| s.trim().to_lowercase())
                .filter(|s| !s.is_empty())
                .collect(),
            None => allowed_origins
                .iter()
                .filter_map(|o| Url::parse(o).ok()?.host_str().map(str::to_owned))
                .collect(),
        };

        let turnstile = match var("TURNSTILE_MODE").as_deref().unwrap_or("enforce") {
            "enforce" => {
                let verify_url = match var("TURNSTILE_VERIFY_URL") {
                    Some(u) if env == AppEnv::Production => {
                        bail!("TURNSTILE_VERIFY_URL cannot be overridden in production ({u})")
                    }
                    Some(u) => Url::parse(&u).context("TURNSTILE_VERIFY_URL")?,
                    None => {
                        Url::parse("https://challenges.cloudflare.com/turnstile/v0/siteverify")?
                    }
                };
                TurnstileMode::Enforce {
                    site_key: var("TURNSTILE_SITE_KEY")
                        .context("TURNSTILE_SITE_KEY is required")?,
                    secret: required_secret("TURNSTILE_SECRET_KEY")?,
                    verify_url,
                }
            }
            "disabled" if env != AppEnv::Production => TurnstileMode::Disabled,
            "disabled" => bail!("TURNSTILE_MODE=disabled is not allowed in production"),
            other => bail!("TURNSTILE_MODE must be enforce or disabled, not {other}"),
        };

        let staff_token_sha256 = {
            let hex_digest = required_secret("STAFF_TOKEN_SHA256")?;
            let bytes = hex::decode(hex_digest.trim()).context("STAFF_TOKEN_SHA256 must be hex")?;
            <[u8; 32]>::try_from(bytes.as_slice())
                .map_err(|_| anyhow::anyhow!("STAFF_TOKEN_SHA256 must be 32 bytes"))?
        };

        let secs = |name: &str, default: u64| -> Result<Duration> {
            Ok(Duration::from_secs(
                var(name).map(|v| v.parse()).transpose()?.unwrap_or(default),
            ))
        };

        Ok(Self {
            env,
            public_bind: var("PUBLIC_BIND")
                .unwrap_or_else(|| "0.0.0.0:8080".into())
                .parse()?,
            staff_bind: var("STAFF_BIND")
                .unwrap_or_else(|| "127.0.0.1:8081".into())
                .parse()?,
            allowed_origins,
            turnstile_hostnames,
            trust_cf_connecting_ip: var("TRUST_CF_CONNECTING_IP").as_deref() == Some("true"),
            database_url_public: required_secret("DATABASE_URL_PUBLIC")?,
            database_url_staff: required_secret("DATABASE_URL_STAFF")?,
            database_url_maintenance: required_secret("DATABASE_URL_MAINTENANCE")?,
            database_url_engine: required_secret("DATABASE_URL_ENGINE")?,
            engine_audience: var("ENGINE_TOKEN_AUDIENCE")
                .unwrap_or_else(|| "api.actevidence.tech".into()),
            form_signing_key: key("FORM_SIGNING_KEY")?,
            ip_hash_key: key("IP_HASH_KEY")?,
            staff_token_sha256,
            turnstile,
            smtp_url: secret("SMTP_URL")?,
            notify_from: var("NOTIFY_FROM")
                .unwrap_or_else(|| "ActEvidence <forms@actevidence.tech>".into()),
            notify_to: var("NOTIFY_TO"),
            staff_queue_url: var("STAFF_QUEUE_URL")
                .unwrap_or_else(|| "(staff listener on the tailnet)".into()),
            retention_interval: secs("RETENTION_INTERVAL_SECS", 86_400)?,
            outbox_interval: secs("OUTBOX_INTERVAL_SECS", 30)?,
            verified: verified_from_env()?,
        })
    }

    pub fn turnstile_site_key(&self) -> Option<&str> {
        match &self.turnstile {
            TurnstileMode::Enforce { site_key, .. } => Some(site_key),
            TurnstileMode::Disabled => None,
        }
    }
}
