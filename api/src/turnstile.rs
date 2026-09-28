//! Server-side Cloudflare Turnstile verification. Fails closed.

use std::time::Duration;

use serde::Deserialize;

use crate::config::TurnstileMode;

pub const ACTION: &str = "review_request";
pub const SCAN_ACTION: &str = "scan_request";
pub const CHAT_ACTION: &str = "chat_session";

#[derive(Debug, PartialEq, Eq)]
pub enum Verdict {
    Ok,
    Rejected,
    Unavailable,
}

#[derive(Deserialize)]
struct SiteverifyResponse {
    success: bool,
    #[serde(default)]
    action: Option<String>,
    #[serde(default)]
    hostname: Option<String>,
    #[serde(default)]
    metadata: Option<SiteverifyMetadata>,
}

#[derive(Deserialize)]
struct SiteverifyMetadata {
    #[serde(default)]
    result_with_testing_key: bool,
}

pub async fn verify(
    http: &reqwest::Client,
    mode: &TurnstileMode,
    token: Option<&str>,
    remote_ip: Option<&str>,
    expected_action: &str,
    allowed_hostnames: &[String],
) -> Verdict {
    let TurnstileMode::Enforce {
        secret,
        verify_url,
        accept_testing_keys,
        ..
    } = mode
    else {
        return Verdict::Ok; // development only; refused in production by Config
    };
    let Some(token) = token.filter(|t| (10..=2048).contains(&t.len())) else {
        return Verdict::Rejected;
    };
    let idempotency_key = uuid::Uuid::new_v4().to_string();
    let mut form = vec![
        ("secret", secret.as_str()),
        ("response", token),
        ("idempotency_key", idempotency_key.as_str()),
    ];
    if let Some(ip) = remote_ip {
        form.push(("remoteip", ip));
    }
    let response = http
        .post(verify_url.clone())
        .form(&form)
        .timeout(Duration::from_secs(5))
        .send()
        .await;
    let Ok(response) = response else {
        return Verdict::Unavailable;
    };
    if !response.status().is_success() {
        return Verdict::Unavailable;
    }
    let Ok(body) = response.json::<SiteverifyResponse>().await else {
        return Verdict::Unavailable;
    };
    // Cloudflare's public testing keys pass for anyone, report no action and a fixed hostname: never
    // valid in production; accepted as-is only by test stacks that opt in.
    if body
        .metadata
        .as_ref()
        .is_some_and(|m| m.result_with_testing_key)
    {
        return if *accept_testing_keys && body.success {
            Verdict::Ok
        } else {
            Verdict::Rejected
        };
    }
    let hostname_ok = body
        .hostname
        .as_deref()
        .is_some_and(|h| allowed_hostnames.iter().any(|a| a == h));
    if body.success && body.action.as_deref() == Some(expected_action) && hostname_ok {
        Verdict::Ok
    } else {
        Verdict::Rejected
    }
}
