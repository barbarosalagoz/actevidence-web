//! Configuration from the environment. Every secret can also be read from `<NAME>_FILE`
//! (Docker secrets). Nothing secret has a default, and unsafe combinations are refused at startup.

use std::{env, fs, net::SocketAddr, time::Duration};

use anyhow::{Context, Result, bail};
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
        /// Accept results produced with Cloudflare's public testing keys (which carry no action and
        /// report example.com). Test stacks only (TURNSTILE_TEST_ACCEPT_TESTING_KEYS); refused in
        /// production, where a testing-key result is always rejected.
        accept_testing_keys: bool,
    },
    /// Local development only: no Turnstile check. Refused when APP_ENV=production.
    Disabled,
}

/// A secret string. Never printed: `Debug` shows a fixed marker, and there is no `Display`.
#[derive(Clone, PartialEq, Eq)]
pub struct Secret(String);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl std::fmt::Debug for Secret {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Secret([redacted])")
    }
}

/// How the connection to the SMTP server is secured.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SmtpTls {
    /// TLS from the first byte (port 465).
    Implicit,
    /// Plain connection upgraded with STARTTLS, which is required (port 587).
    StartTls,
    /// No TLS: local development against Mailpit only. Refused when APP_ENV=production.
    None,
}

/// Outgoing mail for lead notifications (mailbox.org in production). Certificates are always verified.
#[derive(Clone, Debug)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub tls: SmtpTls,
    /// Username and app-specific password. Optional only without TLS (Mailpit).
    pub credentials: Option<(String, Secret)>,
}

/// The AI assistant (docs/ARCHITECTURE.md, "AI assistant"). Money is counted in units of 1e-8 USD, so
/// a token count times a price in US cents per million tokens gives units directly.
#[derive(Clone, Debug)]
pub struct ChatConfig {
    /// Kill switch: CHAT_ENABLED=true turns the assistant on; anything else shows the contact form.
    pub enabled: bool,
    pub api_key: Option<Secret>,
    /// Anthropic API base. Overridable outside production only (a local mock in end-to-end tests).
    pub api_base: Url,
    pub model: String,
    pub max_output_tokens: u32,
    /// Longest visitor message, in characters.
    pub max_message_chars: usize,
    /// Visitor messages per conversation.
    pub max_turns: u32,
    pub daily_cap_units: i64,
    pub price_input_cents_per_mtok: i64,
    pub price_output_cents_per_mtok: i64,
}

impl ChatConfig {
    /// Off: used by tests and whenever CHAT_ENABLED is not "true".
    pub fn disabled() -> Self {
        Self {
            enabled: false,
            api_key: None,
            api_base: Url::parse("https://api.anthropic.com").unwrap_or_else(|_| unreachable!()),
            model: DEFAULT_CHAT_MODEL.into(),
            max_output_tokens: 600,
            max_message_chars: 500,
            max_turns: 10,
            daily_cap_units: 300_000_000,
            price_input_cents_per_mtok: 100,
            price_output_cents_per_mtok: 500,
        }
    }
}

/// A small, low-cost model; override with CHAT_MODEL (and its prices with CHAT_PRICE_*).
pub const DEFAULT_CHAT_MODEL: &str = "claude-haiku-4-5";

/// Parses a non-negative decimal ("3", "0.10", "1.25") scaled by 10^`decimals`, without floats.
pub fn parse_decimal(value: &str, decimals: u32) -> Result<i64> {
    let value = value.trim();
    let (whole, frac) = value.split_once('.').unwrap_or((value, ""));
    if whole.is_empty()
        || !whole.bytes().all(|b| b.is_ascii_digit())
        || !frac.bytes().all(|b| b.is_ascii_digit())
        || frac.len() > decimals as usize
    {
        bail!("not a decimal with at most {decimals} decimal places: {value}");
    }
    let scale = 10_i64.pow(decimals);
    let whole: i64 = whole.parse()?;
    let frac: i64 = if frac.is_empty() {
        0
    } else {
        format!("{frac:0<width$}", width = decimals as usize).parse()?
    };
    whole
        .checked_mul(scale)
        .and_then(|w| w.checked_add(frac))
        .context("value too large")
}

fn chat_from_env(env: AppEnv) -> Result<ChatConfig> {
    let mut chat = ChatConfig::disabled();
    chat.enabled = match var("CHAT_ENABLED").as_deref() {
        Some("true") => true,
        None | Some("false") => false,
        Some(other) => bail!("CHAT_ENABLED must be true or false, not {other}"),
    };
    // An empty key file (the default on the server) means no key: the assistant cannot be enabled.
    chat.api_key = secret("ANTHROPIC_API_KEY")?
        .filter(|k| !k.is_empty())
        .map(Secret::new);
    if chat.enabled && chat.api_key.is_none() {
        bail!("ANTHROPIC_API_KEY (or ANTHROPIC_API_KEY_FILE) is required when CHAT_ENABLED=true");
    }
    if let Some(base) = var("ANTHROPIC_BASE_URL") {
        if env == AppEnv::Production {
            bail!("ANTHROPIC_BASE_URL cannot be overridden in production ({base})");
        }
        chat.api_base = Url::parse(&base).context("ANTHROPIC_BASE_URL")?;
    }
    if let Some(model) = var("CHAT_MODEL") {
        chat.model = model;
    }
    let number = |name: &str, default: u32, max: u32| -> Result<u32> {
        let v = var(name)
            .map(|v| v.parse::<u32>())
            .transpose()?
            .unwrap_or(default);
        if v == 0 || v > max {
            bail!("{name} must be between 1 and {max}");
        }
        Ok(v)
    };
    chat.max_output_tokens = number("CHAT_MAX_OUTPUT_TOKENS", 600, 4000)?;
    chat.max_message_chars = number("CHAT_MAX_MESSAGE_CHARS", 500, 2000)? as usize;
    chat.max_turns = number("CHAT_MAX_TURNS", 10, 30)?;
    if let Some(cap) = var("CHAT_DAILY_SPEND_CAP_USD") {
        // USD with up to 2 decimals -> cents -> units (1e-8 USD).
        chat.daily_cap_units = parse_decimal(&cap, 2)
            .context("CHAT_DAILY_SPEND_CAP_USD")?
            .checked_mul(1_000_000)
            .context("CHAT_DAILY_SPEND_CAP_USD too large")?;
    }
    if let Some(p) = var("CHAT_PRICE_INPUT_USD_PER_MTOK") {
        chat.price_input_cents_per_mtok =
            parse_decimal(&p, 2).context("CHAT_PRICE_INPUT_USD_PER_MTOK")?;
    }
    if let Some(p) = var("CHAT_PRICE_OUTPUT_USD_PER_MTOK") {
        chat.price_output_cents_per_mtok =
            parse_decimal(&p, 2).context("CHAT_PRICE_OUTPUT_USD_PER_MTOK")?;
    }
    if chat.price_input_cents_per_mtok == 0 || chat.price_output_cents_per_mtok == 0 {
        bail!("CHAT_PRICE_* must be greater than zero");
    }
    Ok(chat)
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
    /// None: notifications stay in the outbox (development and tests only; required in production).
    pub smtp: Option<SmtpConfig>,
    /// Sender of lead notifications.
    pub lead_from_email: String,
    /// Recipient of lead notifications.
    pub lead_to_email: Option<String>,
    pub staff_queue_url: String,
    pub retention_interval: Duration,
    pub outbox_interval: Duration,
    pub chat: ChatConfig,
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

/// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD (or _FILE) and optionally SMTP_TLS
/// (implicit | starttls | none). Port 465 implies implicit TLS and 587 STARTTLS.
fn smtp_from_env(env: AppEnv) -> Result<Option<SmtpConfig>> {
    let Some(host) = var("SMTP_HOST") else {
        if env == AppEnv::Production {
            bail!("SMTP_HOST is required in production (lead notifications)");
        }
        return Ok(None);
    };
    let port: u16 = var("SMTP_PORT")
        .context("SMTP_PORT is required with SMTP_HOST")?
        .parse()
        .context("SMTP_PORT must be a port number")?;
    let tls = match (var("SMTP_TLS").as_deref(), port) {
        (Some("implicit"), _) | (None, 465) => SmtpTls::Implicit,
        (Some("starttls"), _) | (None, 587) => SmtpTls::StartTls,
        (Some("none"), _) if env == AppEnv::Production => {
            bail!("SMTP_TLS=none is not allowed in production")
        }
        (Some("none"), _) => SmtpTls::None,
        (Some(other), _) => bail!("SMTP_TLS must be implicit, starttls or none, not {other}"),
        (None, other) => {
            bail!("SMTP_TLS is required for port {other} (465 implies implicit, 587 starttls)")
        }
    };
    let user = secret("SMTP_USER")?;
    let password = secret("SMTP_PASSWORD")?;
    let credentials = match (user, password) {
        (Some(u), Some(p)) => Some((u, Secret::new(p))),
        (None, None) if tls == SmtpTls::None => None,
        _ => bail!("SMTP_USER and SMTP_PASSWORD (or SMTP_PASSWORD_FILE) are required"),
    };
    if env == AppEnv::Production && var("LEAD_TO_EMAIL").is_none() {
        bail!("LEAD_TO_EMAIL is required in production");
    }
    Ok(Some(SmtpConfig {
        host,
        port,
        tls,
        credentials,
    }))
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
                let accept_testing_keys = match var("TURNSTILE_TEST_ACCEPT_TESTING_KEYS").as_deref()
                {
                    None | Some("false") => false,
                    Some("true") if env == AppEnv::Production => {
                        bail!("TURNSTILE_TEST_ACCEPT_TESTING_KEYS is not allowed in production")
                    }
                    Some("true") => true,
                    Some(other) => {
                        bail!(
                            "TURNSTILE_TEST_ACCEPT_TESTING_KEYS must be true or false, not {other}"
                        )
                    }
                };
                TurnstileMode::Enforce {
                    site_key: var("TURNSTILE_SITE_KEY")
                        .context("TURNSTILE_SITE_KEY is required")?,
                    secret: required_secret("TURNSTILE_SECRET_KEY")?,
                    verify_url,
                    accept_testing_keys,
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
            smtp: smtp_from_env(env)?,
            lead_from_email: var("LEAD_FROM_EMAIL")
                .unwrap_or_else(|| "notifications@actevidence.tech".into()),
            lead_to_email: var("LEAD_TO_EMAIL"),
            staff_queue_url: var("STAFF_QUEUE_URL")
                .unwrap_or_else(|| "(staff listener on the tailnet)".into()),
            retention_interval: secs("RETENTION_INTERVAL_SECS", 86_400)?,
            outbox_interval: secs("OUTBOX_INTERVAL_SECS", 30)?,
            chat: chat_from_env(env)?,
        })
    }

    pub fn turnstile_site_key(&self) -> Option<&str> {
        match &self.turnstile {
            TurnstileMode::Enforce { site_key, .. } => Some(site_key),
            TurnstileMode::Disabled => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decimals_parse_without_floats() {
        assert_eq!(parse_decimal("3", 2).ok(), Some(300));
        assert_eq!(parse_decimal("0.10", 2).ok(), Some(10));
        assert_eq!(parse_decimal("1.25", 2).ok(), Some(125));
        assert_eq!(parse_decimal("5.5", 2).ok(), Some(550));
        for bad in ["", "-1", "1.234", "1e3", ".5", "abc", "1.2.3"] {
            assert!(parse_decimal(bad, 2).is_err(), "{bad}");
        }
    }

    #[test]
    fn secrets_never_print() {
        let s = Secret::new("sk-ant-very-secret");
        assert_eq!(format!("{s:?}"), "Secret([redacted])");
        let mut chat = ChatConfig::disabled();
        chat.api_key = Some(s);
        assert!(!format!("{chat:?}").contains("very-secret"));
    }

    #[test]
    fn default_cap_is_three_dollars() {
        assert_eq!(ChatConfig::disabled().daily_cap_units, 3 * 100_000_000);
        assert_eq!(ChatConfig::disabled().model, "claude-haiku-4-5");
    }
}
