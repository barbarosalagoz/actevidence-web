//! Keyed hashes and signed form-session tokens. HMAC-SHA-256 throughout; comparisons are constant-time.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use hmac::{Hmac, KeyInit, Mac};
use rand::RngExt;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;

/// A form session must be at least this old before a submission is accepted.
pub const MIN_DWELL_MS: u64 = 3_000;
/// …and no older than this.
pub const MAX_SESSION_AGE_MS: u64 = 2 * 60 * 60 * 1000;

fn hmac(key: &[u8], parts: &[&[u8]]) -> [u8; 32] {
    // HMAC accepts keys of any length; construction cannot fail.
    let mut mac = <HmacSha256 as KeyInit>::new_from_slice(key).unwrap_or_else(|_| unreachable!());
    for p in parts {
        mac.update(p);
    }
    mac.finalize().into_bytes().into()
}

/// Keyed hash of a client IP. Stored for rate limiting instead of the IP itself.
pub fn ip_hash(key: &[u8], ip: &str) -> [u8; 32] {
    hmac(key, &[b"ip|", ip.as_bytes()])
}

/// Keyed hash for other rate-limit subjects (e.g. a scan target host).
pub fn subject_hash(key: &[u8], scope: &str, subject: &str) -> [u8; 32] {
    hmac(key, &[scope.as_bytes(), b"|", subject.as_bytes()])
}

pub fn sha256(data: &[u8]) -> [u8; 32] {
    Sha256::digest(data).into()
}

pub fn random_token(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::rng().fill(&mut buf[..]);
    B64.encode(buf)
}

/// Constant-time check of a presented staff bearer token against its stored SHA-256.
pub fn staff_token_matches(presented: &str, expected_sha256: &[u8; 32]) -> bool {
    sha256(presented.as_bytes()).ct_eq(expected_sha256).into()
}

/// Issued by `GET /v1/form-session`. `dwell` proves when the visitor started the form;
/// `csrf` is bound to the same nonce and must be sent back in the `X-CSRF-Token` header.
pub struct FormSession {
    pub dwell_token: String,
    pub csrf_token: String,
}

pub fn issue_form_session(key: &[u8], now_ms: u64) -> FormSession {
    issue_with_nonce(key, now_ms, rand::random())
}

fn issue_with_nonce(key: &[u8], now_ms: u64, nonce: [u8; 16]) -> FormSession {
    let mut payload = Vec::with_capacity(25);
    payload.push(1u8); // version
    payload.extend_from_slice(&nonce);
    payload.extend_from_slice(&now_ms.to_be_bytes());
    let sig = hmac(key, &[b"dwell|", &payload]);
    FormSession {
        dwell_token: format!("{}.{}", B64.encode(&payload), B64.encode(sig)),
        csrf_token: B64.encode(hmac(key, &[b"csrf|", &nonce])),
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum SessionCheck {
    /// Valid; the nonce must still be consumed (single use) and when it expires.
    Ok {
        nonce: [u8; 16],
        expires_at_ms: u64,
    },
    Invalid,
    TooFast,
    Expired,
}

pub fn check_form_session(
    key: &[u8],
    dwell_token: &str,
    csrf_token: &str,
    now_ms: u64,
) -> SessionCheck {
    let Some((payload_b64, sig_b64)) = dwell_token.split_once('.') else {
        return SessionCheck::Invalid;
    };
    let (Ok(payload), Ok(sig)) = (B64.decode(payload_b64), B64.decode(sig_b64)) else {
        return SessionCheck::Invalid;
    };
    if payload.len() != 25 || payload[0] != 1 {
        return SessionCheck::Invalid;
    }
    if !bool::from(hmac(key, &[b"dwell|", &payload]).ct_eq(sig.as_slice())) {
        return SessionCheck::Invalid;
    }
    let mut nonce = [0u8; 16];
    nonce.copy_from_slice(&payload[1..17]);
    let expected_csrf = hmac(key, &[b"csrf|", &nonce]);
    let presented_csrf = B64.decode(csrf_token).unwrap_or_default();
    if !bool::from(expected_csrf.ct_eq(presented_csrf.as_slice())) {
        return SessionCheck::Invalid;
    }
    let mut ts = [0u8; 8];
    ts.copy_from_slice(&payload[17..25]);
    let issued = u64::from_be_bytes(ts);
    let Some(age) = now_ms.checked_sub(issued) else {
        return SessionCheck::Invalid;
    };
    if age < MIN_DWELL_MS {
        return SessionCheck::TooFast;
    }
    if age > MAX_SESSION_AGE_MS {
        return SessionCheck::Expired;
    }
    SessionCheck::Ok {
        nonce,
        expires_at_ms: issued + MAX_SESSION_AGE_MS,
    }
}

/// A chat conversation may run this long after its Turnstile check.
pub const CHAT_TOKEN_TTL_MS: u64 = 30 * 60 * 1000;

/// Issued by `POST /v1/chat/session` after Turnstile: a random conversation id and when it began.
/// The server stores no conversation; this token and the reply signatures below carry its state.
pub fn issue_chat_token(key: &[u8], now_ms: u64) -> String {
    issue_chat_token_with(key, now_ms, rand::random())
}

fn issue_chat_token_with(key: &[u8], now_ms: u64, conversation: [u8; 16]) -> String {
    let mut payload = Vec::with_capacity(25);
    payload.push(2u8); // version; distinct from form-session tokens
    payload.extend_from_slice(&conversation);
    payload.extend_from_slice(&now_ms.to_be_bytes());
    let sig = hmac(key, &[b"chat|", &payload]);
    format!("{}.{}", B64.encode(&payload), B64.encode(sig))
}

#[derive(Debug, PartialEq, Eq)]
pub enum ChatTokenCheck {
    Ok { conversation: [u8; 16] },
    Invalid,
    Expired,
}

pub fn check_chat_token(key: &[u8], token: &str, now_ms: u64) -> ChatTokenCheck {
    let Some((payload_b64, sig_b64)) = token.split_once('.') else {
        return ChatTokenCheck::Invalid;
    };
    let (Ok(payload), Ok(sig)) = (B64.decode(payload_b64), B64.decode(sig_b64)) else {
        return ChatTokenCheck::Invalid;
    };
    if payload.len() != 25 || payload[0] != 2 {
        return ChatTokenCheck::Invalid;
    }
    if !bool::from(hmac(key, &[b"chat|", &payload]).ct_eq(sig.as_slice())) {
        return ChatTokenCheck::Invalid;
    }
    let mut conversation = [0u8; 16];
    conversation.copy_from_slice(&payload[1..17]);
    let mut ts = [0u8; 8];
    ts.copy_from_slice(&payload[17..25]);
    match now_ms.checked_sub(u64::from_be_bytes(ts)) {
        None => ChatTokenCheck::Invalid,
        Some(age) if age > CHAT_TOKEN_TTL_MS => ChatTokenCheck::Expired,
        Some(_) => ChatTokenCheck::Ok { conversation },
    }
}

/// Signature over one assistant reply, bound to its conversation and position. The browser sends the
/// history back with every message; an assistant turn without a valid signature (one the model did
/// not write) is refused, so a visitor cannot put words in the assistant's mouth.
pub fn sign_reply(key: &[u8], conversation: &[u8; 16], index: u32, text: &str) -> String {
    B64.encode(hmac(
        key,
        &[
            b"chat-reply|",
            conversation,
            &index.to_be_bytes(),
            &sha256(text.as_bytes()),
        ],
    ))
}

pub fn reply_signature_matches(
    key: &[u8],
    conversation: &[u8; 16],
    index: u32,
    text: &str,
    signature: &str,
) -> bool {
    let presented = B64.decode(signature).unwrap_or_default();
    let expected = B64
        .decode(sign_reply(key, conversation, index, text))
        .unwrap_or_default();
    bool::from(expected.as_slice().ct_eq(presented.as_slice()))
}

#[cfg(test)]
mod tests {
    use super::*;

    // Random per run: no key material in the source.
    static KEY_BYTES: std::sync::LazyLock<[u8; 32]> = std::sync::LazyLock::new(rand::random);
    const T0: u64 = 1_790_000_000_000;

    #[test]
    fn valid_session_after_minimum_dwell() {
        let nonce: [u8; 16] = rand::random();
        let s = issue_with_nonce(&*KEY_BYTES, T0, nonce);
        assert_eq!(
            check_form_session(
                &*KEY_BYTES,
                &s.dwell_token,
                &s.csrf_token,
                T0 + MIN_DWELL_MS
            ),
            SessionCheck::Ok {
                nonce,
                expires_at_ms: T0 + MAX_SESSION_AGE_MS
            }
        );
    }

    #[test]
    fn too_fast_expired_and_clock_skew() {
        let s = issue_form_session(&*KEY_BYTES, T0);
        assert_eq!(
            check_form_session(&*KEY_BYTES, &s.dwell_token, &s.csrf_token, T0 + 500),
            SessionCheck::TooFast
        );
        assert_eq!(
            check_form_session(
                &*KEY_BYTES,
                &s.dwell_token,
                &s.csrf_token,
                T0 + MAX_SESSION_AGE_MS + 1
            ),
            SessionCheck::Expired
        );
        assert_eq!(
            check_form_session(&*KEY_BYTES, &s.dwell_token, &s.csrf_token, T0 - 1),
            SessionCheck::Invalid
        );
    }

    #[test]
    fn rejects_forgery_wrong_key_and_mismatched_csrf() {
        let s = issue_form_session(&*KEY_BYTES, T0);
        let other = issue_form_session(&*KEY_BYTES, T0);
        let later = T0 + 10_000;
        assert_eq!(
            check_form_session(
                &rand::random::<[u8; 32]>(),
                &s.dwell_token,
                &s.csrf_token,
                later
            ),
            SessionCheck::Invalid
        );
        assert_eq!(
            check_form_session(&*KEY_BYTES, &s.dwell_token, &other.csrf_token, later),
            SessionCheck::Invalid
        );
        assert_eq!(
            check_form_session(&*KEY_BYTES, "garbage", &s.csrf_token, later),
            SessionCheck::Invalid
        );
        let (payload, _) = s.dwell_token.split_once('.').unwrap_or_default();
        let forged = format!("{payload}.{}", B64.encode([0u8; 32]));
        assert_eq!(
            check_form_session(&*KEY_BYTES, &forged, &s.csrf_token, later),
            SessionCheck::Invalid
        );
    }

    #[test]
    fn staff_token_check_is_exact() {
        let digest = sha256(b"correct horse battery staple");
        assert!(staff_token_matches("correct horse battery staple", &digest));
        assert!(!staff_token_matches("correct horse battery stapl", &digest));
    }

    #[test]
    fn chat_tokens_expire_and_resist_forgery() {
        let conversation: [u8; 16] = rand::random();
        let t = issue_chat_token_with(&*KEY_BYTES, T0, conversation);
        assert_eq!(
            check_chat_token(&*KEY_BYTES, &t, T0 + 1000),
            ChatTokenCheck::Ok { conversation }
        );
        assert_eq!(
            check_chat_token(&*KEY_BYTES, &t, T0 + CHAT_TOKEN_TTL_MS + 1),
            ChatTokenCheck::Expired
        );
        assert_eq!(
            check_chat_token(&rand::random::<[u8; 32]>(), &t, T0 + 1000),
            ChatTokenCheck::Invalid
        );
        // A form-session dwell token is not a chat token, even with the same key.
        let form = issue_form_session(&*KEY_BYTES, T0);
        assert_eq!(
            check_chat_token(&*KEY_BYTES, &form.dwell_token, T0 + 1000),
            ChatTokenCheck::Invalid
        );
    }

    #[test]
    fn reply_signatures_bind_text_position_and_conversation() {
        let c: [u8; 16] = rand::random();
        let sig = sign_reply(&*KEY_BYTES, &c, 1, "Hello");
        assert!(reply_signature_matches(&*KEY_BYTES, &c, 1, "Hello", &sig));
        assert!(!reply_signature_matches(&*KEY_BYTES, &c, 1, "Hello!", &sig));
        assert!(!reply_signature_matches(&*KEY_BYTES, &c, 3, "Hello", &sig));
        assert!(!reply_signature_matches(
            &*KEY_BYTES,
            &rand::random(),
            1,
            "Hello",
            &sig
        ));
        assert!(!reply_signature_matches(
            &*KEY_BYTES,
            &c,
            1,
            "Hello",
            "garbage"
        ));
    }
}
