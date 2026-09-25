//! Engine request tokens (docs/ARCHITECTURE.md, "Engine authentication").
//!
//! The engine signs one PASETO v4.public token (Ed25519) per request. It carries the credential id in
//! the footer (`{"kid": "<uuid>"}`) and, in the payload, the audience, a lifetime of at most 60 seconds,
//! a unique jti, one scope, and the HTTP method and path it was minted for. [`verify`] checks all of
//! that without touching the database; the extractor in `routes::engine` looks the key up first and
//! records the jti afterwards (replay protection).

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD as B64};
use pasetors::{
    keys::AsymmetricPublicKey,
    token::UntrustedToken,
    version4::{PublicToken, V4},
};
use serde::Deserialize;
use time::{Duration, OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

/// Longest lifetime a token may declare, and the clock skew tolerated for `iat`/`nbf`.
pub const MAX_LIFETIME: Duration = Duration::seconds(60);
pub const CLOCK_SKEW: Duration = Duration::seconds(30);
pub const MAX_TOKEN_LEN: usize = 2048;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scope {
    Claim,
    Heartbeat,
    Complete,
    Fail,
}

impl Scope {
    pub const ALL: [&'static str; 4] =
        ["jobs:claim", "jobs:heartbeat", "jobs:complete", "jobs:fail"];

    pub fn as_str(self) -> &'static str {
        match self {
            Scope::Claim => "jobs:claim",
            Scope::Heartbeat => "jobs:heartbeat",
            Scope::Complete => "jobs:complete",
            Scope::Fail => "jobs:fail",
        }
    }
}

/// Why a token was refused. Logged; the client only ever sees a generic 401.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rejection {
    Malformed,
    UnknownCredential,
    Signature,
    Expired,
    NotYetValid,
    Lifetime,
    Audience,
    Scope,
    Binding,
    Replay,
}

#[derive(Deserialize)]
struct Footer {
    kid: Uuid,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Claims {
    iss: String,
    aud: String,
    iat: String,
    nbf: String,
    exp: String,
    jti: String,
    scope: String,
    htm: String,
    htu: String,
}

/// What the request must match.
pub struct Expected<'a> {
    pub audience: &'a str,
    pub scope: Scope,
    pub method: &'a str,
    pub path: &'a str,
}

#[derive(Debug)]
pub struct Verified {
    pub credential_id: Uuid,
    pub jti: [u8; 16],
    pub expires_at: OffsetDateTime,
}

fn untrusted(token: &str) -> Result<UntrustedToken<pasetors::Public, V4>, Rejection> {
    if token.len() > MAX_TOKEN_LEN || !token.starts_with(PublicToken::HEADER) {
        return Err(Rejection::Malformed);
    }
    UntrustedToken::<pasetors::Public, V4>::try_from(token).map_err(|_| Rejection::Malformed)
}

/// The credential id from the (not yet verified) footer: which public key to verify with.
pub fn credential_id(token: &str) -> Result<Uuid, Rejection> {
    let t = untrusted(token)?;
    serde_json::from_slice::<Footer>(t.untrusted_footer())
        .map(|f| f.kid)
        .map_err(|_| Rejection::Malformed)
}

fn time(s: &str) -> Result<OffsetDateTime, Rejection> {
    OffsetDateTime::parse(s, &Rfc3339).map_err(|_| Rejection::Malformed)
}

/// Verifies the signature with `public_key`, then every claim against `expected` at `now`.
pub fn verify(
    token: &str,
    public_key: &[u8],
    credential_scopes: &[String],
    expected: &Expected<'_>,
    now: OffsetDateTime,
) -> Result<Verified, Rejection> {
    let t = untrusted(token)?;
    let kid = credential_id(token)?;
    let key =
        AsymmetricPublicKey::<V4>::from(public_key).map_err(|_| Rejection::UnknownCredential)?;
    let trusted = PublicToken::verify(&key, &t, None, None).map_err(|_| Rejection::Signature)?;
    let claims: Claims =
        serde_json::from_str(trusted.payload()).map_err(|_| Rejection::Malformed)?;

    let (iat, nbf, exp) = (time(&claims.iat)?, time(&claims.nbf)?, time(&claims.exp)?);
    if exp - iat > MAX_LIFETIME || exp < iat {
        return Err(Rejection::Lifetime);
    }
    if now >= exp {
        return Err(Rejection::Expired);
    }
    if iat > now + CLOCK_SKEW || nbf > now + CLOCK_SKEW {
        return Err(Rejection::NotYetValid);
    }
    if claims.aud != expected.audience || claims.iss != "actevidence-engine" {
        return Err(Rejection::Audience);
    }
    if claims.scope != expected.scope.as_str()
        || !credential_scopes
            .iter()
            .any(|s| s == expected.scope.as_str())
    {
        return Err(Rejection::Scope);
    }
    if claims.htm != expected.method || claims.htu != expected.path {
        return Err(Rejection::Binding);
    }
    let jti: [u8; 16] = B64
        .decode(&claims.jti)
        .ok()
        .and_then(|b| b.try_into().ok())
        .ok_or(Rejection::Malformed)?;
    Ok(Verified {
        credential_id: kid,
        jti,
        expires_at: exp,
    })
}

/// Parses a PASERK public key ("k4.public.<base64url of 32 bytes>").
pub fn parse_public_key(paserk: &str) -> Option<[u8; 32]> {
    let raw = B64.decode(paserk.strip_prefix("k4.public.")?).ok()?;
    let key: [u8; 32] = raw.try_into().ok()?;
    AsymmetricPublicKey::<V4>::from(&key).ok()?;
    Some(key)
}

#[cfg(test)]
mod tests {
    use super::*;
    use pasetors::keys::{AsymmetricKeyPair, AsymmetricSecretKey, Generate};

    const AUD: &str = "api.actevidence.tech";
    const PATH: &str = "/v1/engine/jobs/claim";

    fn iso(t: OffsetDateTime) -> String {
        t.format(&Rfc3339).unwrap_or_default()
    }

    fn keypair() -> AsymmetricKeyPair<V4> {
        AsymmetricKeyPair::<V4>::generate().unwrap_or_else(|_| unreachable!())
    }

    fn sign(sk: &AsymmetricSecretKey<V4>, kid: Uuid, claims: serde_json::Value) -> String {
        let footer = serde_json::json!({ "kid": kid }).to_string();
        PublicToken::sign(
            sk,
            claims.to_string().as_bytes(),
            Some(footer.as_bytes()),
            None,
        )
        .unwrap_or_default()
    }

    fn claims(now: OffsetDateTime, patch: serde_json::Value) -> serde_json::Value {
        let mut c = serde_json::json!({
            "iss": "actevidence-engine", "aud": AUD, "iat": iso(now), "nbf": iso(now),
            "exp": iso(now + Duration::seconds(60)), "jti": B64.encode([9u8; 16]),
            "scope": "jobs:claim", "htm": "POST", "htu": PATH,
        });
        if let (Some(c), Some(p)) = (c.as_object_mut(), patch.as_object()) {
            for (k, v) in p {
                c.insert(k.clone(), v.clone());
            }
        }
        c
    }

    fn expected() -> Expected<'static> {
        Expected {
            audience: AUD,
            scope: Scope::Claim,
            method: "POST",
            path: PATH,
        }
    }

    fn all_scopes() -> Vec<String> {
        Scope::ALL.iter().map(|s| (*s).to_owned()).collect()
    }

    fn check(
        kp: &AsymmetricKeyPair<V4>,
        token: &str,
        now: OffsetDateTime,
    ) -> Result<Verified, Rejection> {
        verify(token, kp.public.as_bytes(), &all_scopes(), &expected(), now)
    }

    #[test]
    fn a_valid_token_verifies() {
        let (kp, kid, now) = (keypair(), Uuid::now_v7(), OffsetDateTime::now_utc());
        let v = check(
            &kp,
            &sign(&kp.secret, kid, claims(now, serde_json::json!({}))),
            now,
        );
        assert!(
            matches!(v, Ok(Verified { credential_id, jti, .. }) if credential_id == kid && jti == [9; 16])
        );
    }

    #[test]
    fn every_claim_is_enforced() {
        let (kp, kid, now) = (keypair(), Uuid::now_v7(), OffsetDateTime::now_utc());
        let cases = [
            (
                serde_json::json!({ "aud": "evil.example" }),
                Rejection::Audience,
            ),
            (serde_json::json!({ "iss": "someone" }), Rejection::Audience),
            (
                serde_json::json!({ "scope": "jobs:complete" }),
                Rejection::Scope,
            ),
            (serde_json::json!({ "htm": "GET" }), Rejection::Binding),
            (
                serde_json::json!({ "htu": "/v1/engine/jobs/claim/" }),
                Rejection::Binding,
            ),
            (
                serde_json::json!({ "exp": iso(now + Duration::seconds(3600)) }),
                Rejection::Lifetime,
            ),
            (
                serde_json::json!({ "iat": iso(now + Duration::minutes(5)), "nbf": iso(now + Duration::minutes(5)), "exp": iso(now + Duration::minutes(6)) }),
                Rejection::NotYetValid,
            ),
            (
                serde_json::json!({ "iat": iso(now - Duration::seconds(61)), "nbf": iso(now - Duration::seconds(61)), "exp": iso(now - Duration::seconds(1)) }),
                Rejection::Expired,
            ),
            (serde_json::json!({ "jti": "short" }), Rejection::Malformed),
            (
                serde_json::json!({ "extra": "claim" }),
                Rejection::Malformed,
            ),
        ];
        for (patch, want) in cases {
            let token = sign(&kp.secret, kid, claims(now, patch.clone()));
            assert_eq!(check(&kp, &token, now).err(), Some(want), "{patch}");
        }
    }

    #[test]
    fn signature_and_format() {
        let (kp, other, kid, now) = (
            keypair(),
            keypair(),
            Uuid::now_v7(),
            OffsetDateTime::now_utc(),
        );
        let token = sign(&other.secret, kid, claims(now, serde_json::json!({})));
        assert_eq!(check(&kp, &token, now).err(), Some(Rejection::Signature));
        let good = sign(&kp.secret, kid, claims(now, serde_json::json!({})));
        let (body, footer) = good.rsplit_once('.').unwrap_or_default();
        let forged_footer = format!(
            "{body}.{}",
            B64.encode(serde_json::json!({ "kid": Uuid::now_v7() }).to_string())
        );
        assert_eq!(
            check(&kp, &forged_footer, now).err(),
            Some(Rejection::Signature)
        );
        assert!(!footer.is_empty());
        for bad in [
            "",
            "v4.local.xxx",
            "v2.public.xxx",
            "Bearer x",
            &"v4.public.".repeat(300),
        ] {
            assert_eq!(
                check(&kp, bad, now).err(),
                Some(Rejection::Malformed),
                "{bad}"
            );
        }
    }

    #[test]
    fn credential_scopes_limit_the_token() {
        let (kp, kid, now) = (keypair(), Uuid::now_v7(), OffsetDateTime::now_utc());
        let token = sign(&kp.secret, kid, claims(now, serde_json::json!({})));
        let only_heartbeat = vec!["jobs:heartbeat".to_owned()];
        assert_eq!(
            verify(
                &token,
                kp.public.as_bytes(),
                &only_heartbeat,
                &expected(),
                now
            )
            .err(),
            Some(Rejection::Scope)
        );
    }

    #[test]
    fn paserk_public_keys() {
        let kp = keypair();
        let paserk = format!("k4.public.{}", B64.encode(kp.public.as_bytes()));
        assert_eq!(
            parse_public_key(&paserk).map(|k| k.to_vec()),
            Some(kp.public.as_bytes().to_vec())
        );
        assert_eq!(parse_public_key("k3.public.AAAA"), None);
        assert_eq!(parse_public_key("k4.public.AAAA"), None);
        assert_eq!(
            parse_public_key(
                &kp.public
                    .as_bytes()
                    .iter()
                    .map(|b| format!("{b:02x}"))
                    .collect::<String>()
            ),
            None
        );
    }
}
