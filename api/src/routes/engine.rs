//! Engine routes (public listener, `/v1/engine/*`): the four queue operations, nothing else.
//!
//! Each request needs a fresh engine token for exactly its scope, method and path (engine_auth.rs).
//! The routes run as `ae_api_engine`, which can only execute the queue functions: the engine can
//! never read leads, other jobs, findings, reports or anything on the staff listener. A job is only
//! ever touched by the worker holding its lease (`<credential id>:<worker id>`).

use std::marker::PhantomData;

use axum::{
    Json, Router,
    extract::{DefaultBodyLimit, FromRequestParts, Path, State},
    http::{StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
    routing::post,
};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use time::OffsetDateTime;
use tower_http::limit::RequestBodyLimitLayer;
use uuid::Uuid;

use crate::{
    MAX_BODY_BYTES, crypto,
    engine_auth::{self, Expected, Rejection, Scope},
    error::{ApiError, ApiResult, ErrorBody},
    routes::public::ApiJson,
    state::AppState,
};

/// Lease length; the engine heartbeats every 30 seconds.
pub const LEASE_SECONDS: i32 = 120;
/// Politeness: at most one top-level request per second per host, across all workers.
pub const NAVIGATION_INTERVAL_MS: i32 = 1000;
/// A completion carries at most one 2 MB screenshot, base64-encoded, plus metadata.
pub const COMPLETE_MAX_BYTES: usize = 3 * 1024 * 1024;
const MAX_SCREENSHOT_BYTES: usize = 2 * 1024 * 1024;
const MAX_METADATA_BYTES: usize = 32 * 1024;
const PNG_MAGIC: &[u8] = b"\x89PNG\r\n\x1a\n";

/// Words a finding sentence may never contain: an outside-in scan cannot reach a legal conclusion.
/// Mirrors engine/src/actevidence_engine/art50/finding.py (BANNED_WORDS); checked again here.
const LEGAL_CONCLUSION_WORDS: &[&str] = &[
    "violate",
    "violates",
    "violated",
    "violation",
    "violations",
    "violating",
    "illegal",
    "illegally",
    "unlawful",
    "unlawfully",
    "non-compliant",
    "noncompliant",
    "non compliant",
    "non-compliance",
    "noncompliance",
    "fine",
    "fines",
    "fined",
    "penalty",
    "penalties",
    "breach",
    "breaches",
    "infringe",
    "infringes",
    "infringement",
];

pub fn router() -> Router<AppState> {
    let small = || {
        (
            DefaultBodyLimit::max(MAX_BODY_BYTES),
            RequestBodyLimitLayer::new(MAX_BODY_BYTES),
        )
    };
    Router::new()
        .route("/v1/engine/jobs/claim", post(claim).layer(small()))
        .route(
            "/v1/engine/jobs/{id}/heartbeat",
            post(heartbeat).layer(small()),
        )
        .route("/v1/engine/jobs/{id}/fail", post(fail).layer(small()))
        .route(
            "/v1/engine/jobs/{id}/complete",
            post(complete).layer((
                DefaultBodyLimit::max(COMPLETE_MAX_BYTES),
                RequestBodyLimitLayer::new(COMPLETE_MAX_BYTES),
            )),
        )
}

// ---- authentication -----------------------------------------------------------------------

pub trait ScopeOf: Send + Sync {
    const SCOPE: Scope;
}
pub struct ClaimScope;
pub struct HeartbeatScope;
pub struct CompleteScope;
pub struct FailScope;
impl ScopeOf for ClaimScope {
    const SCOPE: Scope = Scope::Claim;
}
impl ScopeOf for HeartbeatScope {
    const SCOPE: Scope = Scope::Heartbeat;
}
impl ScopeOf for CompleteScope {
    const SCOPE: Scope = Scope::Complete;
}
impl ScopeOf for FailScope {
    const SCOPE: Scope = Scope::Fail;
}

/// A verified engine request for scope `S`.
pub struct EngineCaller<S> {
    pub credential_id: Uuid,
    _scope: PhantomData<S>,
}

impl<S: ScopeOf> FromRequestParts<AppState> for EngineCaller<S> {
    type Rejection = ApiError;
    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, ApiError> {
        match authenticate::<S>(parts, state).await {
            Ok(credential_id) => Ok(Self {
                credential_id,
                _scope: PhantomData,
            }),
            Err(Some(reason)) => {
                tracing::warn!(event = "engine.auth_rejected", reason = ?reason, scope = S::SCOPE.as_str(), "engine token refused");
                Err(ApiError::Unauthorized)
            }
            Err(None) => Err(ApiError::Unavailable),
        }
    }
}

/// Ok(credential id), Err(Some(reason)) for a refused token, Err(None) when the database is down.
async fn authenticate<S: ScopeOf>(
    parts: &Parts,
    state: &AppState,
) -> Result<Uuid, Option<Rejection>> {
    let token = parts
        .headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
        .ok_or(Some(Rejection::Malformed))?;
    let kid = engine_auth::credential_id(token).map_err(Some)?;
    let credential = sqlx::query!(
        r#"SELECT public_key AS "public_key!", scopes AS "scopes!" FROM app.engine_credential($1)"#,
        kid
    )
    .fetch_optional(&state.engine_db)
    .await
    .map_err(|_| None)?
    .ok_or(Some(Rejection::UnknownCredential))?;
    let expected = Expected {
        audience: &state.cfg.engine_audience,
        scope: S::SCOPE,
        method: parts.method.as_str(),
        path: parts.uri.path(),
    };
    let verified = engine_auth::verify(
        token,
        &credential.public_key,
        &credential.scopes,
        &expected,
        OffsetDateTime::now_utc(),
    )
    .map_err(Some)?;
    let fresh = sqlx::query_scalar!(
        r#"SELECT app.engine_consume_jti($1, $2, $3) AS "fresh!""#,
        verified.credential_id,
        verified.jti.as_slice(),
        verified.expires_at
    )
    .fetch_one(&state.engine_db)
    .await
    .map_err(|_| None)?;
    if fresh {
        Ok(verified.credential_id)
    } else {
        Err(Some(Rejection::Replay))
    }
}

/// The lease owner: the credential plus the worker's own id (several workers may share a credential).
fn owner(credential_id: Uuid, worker_id: &str) -> ApiResult<String> {
    let ok = (1..=64).contains(&worker_id.len())
        && worker_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
    if ok {
        Ok(format!("{credential_id}:{worker_id}"))
    } else {
        Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY))
    }
}

// ---- claim ------------------------------------------------------------------------------------

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WorkerBody {
    /// 1-64 characters: A-Z a-z 0-9 . _ -
    worker_id: String,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ClaimedJob {
    job_id: Uuid,
    scan_request_id: Uuid,
    target_url: String,
    target_host: String,
    attempt: i32,
    #[serde(with = "time::serde::rfc3339")]
    lease_expires_at: OffsetDateTime,
}

/// Claims the oldest approved job whose host is not being scanned by another worker.
#[utoipa::path(post, path = "/v1/engine/jobs/claim", tag = "engine", request_body = WorkerBody,
    security(("engine" = ["jobs:claim"])),
    responses((status = 200, body = ClaimedJob), (status = 204, description = "No job waiting"),
              (status = 401, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn claim(
    caller: EngineCaller<ClaimScope>,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<WorkerBody>,
) -> ApiResult<Response> {
    let owner = owner(caller.credential_id, &body.worker_id)?;
    let job = sqlx::query_as!(
        ClaimedJob,
        r#"SELECT job_id AS "job_id!", scan_request_id AS "scan_request_id!", target_url AS "target_url!",
                  target_host AS "target_host!", attempt AS "attempt!", lease_expires_at AS "lease_expires_at!"
           FROM app.claim_scan_job($1, $2)"#,
        owner,
        LEASE_SECONDS
    )
    .fetch_optional(&state.engine_db)
    .await?;
    Ok(match job {
        Some(job) => {
            tracing::info!(event = "engine.job_claimed", job_id = %job.job_id, attempt = job.attempt, "job claimed");
            Json(job).into_response()
        }
        None => StatusCode::NO_CONTENT.into_response(),
    })
}

// ---- heartbeat (and navigation slots) ---------------------------------------------------------

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct HeartbeatBody {
    worker_id: String,
    /// Also ask for a navigation slot for the job's host (1 per second per host, all workers).
    #[serde(default)]
    navigation: bool,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct HeartbeatResponse {
    #[serde(with = "time::serde::rfc3339")]
    lease_expires_at: OffsetDateTime,
    /// True when staff closed the request: stop and do not complete.
    cancelled: bool,
    /// granted, wait or not_requested
    navigation: &'static str,
    retry_after_ms: i32,
}

/// Extends the lease. With `navigation: true`, also grants a navigation slot for the job's host, or
/// says how long to wait for one.
#[utoipa::path(post, path = "/v1/engine/jobs/{id}/heartbeat", tag = "engine", request_body = HeartbeatBody,
    security(("engine" = ["jobs:heartbeat"])),
    responses((status = 200, body = HeartbeatResponse), (status = 401, body = ErrorBody),
              (status = 409, body = ErrorBody, description = "The lease is not (or no longer) the caller's")))]
pub async fn heartbeat(
    caller: EngineCaller<HeartbeatScope>,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<HeartbeatBody>,
) -> ApiResult<Json<HeartbeatResponse>> {
    let owner = owner(caller.credential_id, &body.worker_id)?;
    let lease = sqlx::query!(
        r#"SELECT lease_expires_at AS "lease_expires_at!", cancelled AS "cancelled!"
           FROM app.heartbeat_scan_job($1, $2, $3)"#,
        id,
        owner,
        LEASE_SECONDS
    )
    .fetch_optional(&state.engine_db)
    .await?
    .ok_or(ApiError::Conflict)?;
    let (navigation, retry_after_ms) = if body.navigation {
        let wait = sqlx::query_scalar!(
            r#"SELECT app.acquire_navigation($1, $2, $3) AS "wait""#,
            id,
            owner,
            NAVIGATION_INTERVAL_MS
        )
        .fetch_one(&state.engine_db)
        .await?
        .ok_or(ApiError::Conflict)?;
        if wait == 0 {
            ("granted", 0)
        } else {
            ("wait", wait)
        }
    } else {
        ("not_requested", 0)
    };
    Ok(Json(HeartbeatResponse {
        lease_expires_at: lease.lease_expires_at,
        cancelled: lease.cancelled,
        navigation,
        retry_after_ms,
    }))
}

// ---- complete -----------------------------------------------------------------------------

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FindingIn {
    control_id: String,
    /// yes, no or unknown
    ai_likely: String,
    /// present, absent or unknown
    disclosure: String,
    obvious_ai: bool,
    #[schema(minimum = 0, maximum = 10)]
    confidence: i16,
    widget_vendor: Option<String>,
    #[serde(default)]
    finding_sentence: String,
    #[serde(default)]
    disclosure_phrase: String,
    /// The greeting with staff names replaced by [name].
    #[serde(default)]
    greeting_redacted: String,
    /// none, masked or needs_review
    name_detection: String,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EvidenceIn {
    /// screenshot, page_url or signals
    kind: String,
    /// Index into `findings`, or null for job-level evidence.
    finding: Option<usize>,
    /// image/png (screenshots only)
    content_type: Option<String>,
    /// Base64 PNG, at most 2 MB decoded (screenshots only).
    content: Option<String>,
    /// Hex SHA-256 of the decoded screenshot; checked.
    sha256: Option<String>,
    /// Screenshots must be masked (every image and every staff name blacked out).
    #[serde(default)]
    masked: bool,
    #[schema(value_type = Option<Object>)]
    metadata: Option<Value>,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CompleteBody {
    worker_id: String,
    engine_version: String,
    /// ok or blocked_by_robots
    outcome: String,
    findings: Vec<FindingIn>,
    evidence: Vec<EvidenceIn>,
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct Completed {
    /// Findings stored, all pending_review.
    findings: i32,
}

fn has_control_chars(s: &str) -> bool {
    s.chars()
        .any(|c| c.is_control() && !matches!(c, '\n' | '\t'))
}

fn text_ok(s: &str, max: usize) -> bool {
    s.chars().count() <= max && !has_control_chars(s)
}

fn slug_ok(s: &str, max: usize) -> bool {
    (1..=max).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || matches!(b, b'_' | b'-'))
}

pub fn legal_conclusion_words(text: &str) -> Vec<&'static str> {
    let lower = text.to_lowercase();
    let is_word = |c: char| c.is_alphanumeric() || c == '_' || c == '-';
    LEGAL_CONCLUSION_WORDS
        .iter()
        .copied()
        .filter(|w| {
            lower.match_indices(w).any(|(i, _)| {
                let before = lower[..i].chars().next_back();
                let after = lower[i + w.len()..].chars().next();
                !before.is_some_and(is_word) && !after.is_some_and(is_word)
            })
        })
        .collect()
}

/// Validates the completion and turns it into the rows complete_scan_job() inserts.
fn prepare(body: &CompleteBody) -> Result<(Value, Value), &'static str> {
    if !matches!(body.outcome.as_str(), "ok" | "blocked_by_robots") {
        return Err("outcome");
    }
    if body.findings.len() > 5 || body.evidence.len() > 10 {
        return Err("too many items");
    }
    if body.outcome == "blocked_by_robots" && !body.findings.is_empty() {
        return Err("a robots-blocked scan has no findings");
    }
    if !text_ok(&body.engine_version, 100) || body.engine_version.is_empty() {
        return Err("engine version");
    }
    let ids: Vec<Uuid> = body.findings.iter().map(|_| Uuid::now_v7()).collect();
    let mut screenshot_for = vec![false; body.findings.len()];
    // No preallocation from the caller's lengths (bounded above anyway): at most 10 and 5 items.
    let mut evidence = Vec::new();
    for e in &body.evidence {
        let finding_id = match e.finding {
            Some(i) => Some(*ids.get(i).ok_or("evidence refers to a missing finding")?),
            None => None,
        };
        let (sha, content, content_type, masked, metadata) = match e.kind.as_str() {
            "screenshot" => {
                let raw = B64
                    .decode(e.content.as_deref().ok_or("screenshot content")?)
                    .map_err(|_| "screenshot base64")?;
                if raw.len() > MAX_SCREENSHOT_BYTES || !raw.starts_with(PNG_MAGIC) {
                    return Err("screenshot must be a PNG of at most 2 MB");
                }
                if e.content_type.as_deref() != Some("image/png") {
                    return Err("screenshot content type");
                }
                let digest = crypto::sha256(&raw);
                if e.sha256.as_deref() != Some(hex::encode(digest).as_str()) {
                    return Err("screenshot sha256 mismatch");
                }
                if !e.masked {
                    return Err("screenshots must be masked");
                }
                if let Some(i) = e.finding {
                    screenshot_for[i] = true;
                }
                (
                    digest,
                    Some(B64.encode(&raw)),
                    Some("image/png"),
                    true,
                    json!({}),
                )
            }
            "page_url" | "signals" => {
                if e.content.is_some() || e.content_type.is_some() || e.masked {
                    return Err("metadata evidence has no content");
                }
                let meta = e.metadata.clone().unwrap_or_else(|| json!({}));
                let bytes = serde_json::to_vec(&meta).map_err(|_| "metadata")?;
                if !meta.is_object() || bytes.len() > MAX_METADATA_BYTES {
                    return Err("metadata must be an object of at most 32 KB");
                }
                if e.kind == "page_url" {
                    let url = meta.get("url").and_then(Value::as_str).unwrap_or_default();
                    let parsed = url::Url::parse(url).map_err(|_| "page url")?;
                    if !matches!(parsed.scheme(), "http" | "https") || url.len() > 2048 {
                        return Err("page url");
                    }
                }
                (crypto::sha256(&bytes), None, None, false, meta)
            }
            _ => return Err("evidence kind"),
        };
        evidence.push(json!({
            "id": Uuid::now_v7(), "finding_id": finding_id, "kind": e.kind, "sha256": hex::encode(sha),
            "content_type": content_type, "content": content, "masked": masked, "metadata": metadata,
        }));
    }
    let mut findings = Vec::new();
    for (i, f) in body.findings.iter().enumerate() {
        if !slug_ok(&f.control_id, 32)
            || !matches!(f.ai_likely.as_str(), "yes" | "no" | "unknown")
            || !matches!(f.disclosure.as_str(), "present" | "absent" | "unknown")
            || !matches!(
                f.name_detection.as_str(),
                "none" | "masked" | "needs_review"
            )
            || !(0..=10).contains(&f.confidence)
            || f.widget_vendor.as_deref().is_some_and(|v| !slug_ok(v, 32))
            || !text_ok(&f.finding_sentence, 600)
            || !text_ok(&f.disclosure_phrase, 200)
            || !text_ok(&f.greeting_redacted, 2000)
        {
            return Err("finding fields");
        }
        // The engine's invariants, checked again: "absent" needs the greeting and a screenshot; a
        // finding sentence exists only for absent + AI likely, and never states a legal conclusion.
        if f.disclosure == "absent" && (f.greeting_redacted.trim().is_empty() || !screenshot_for[i])
        {
            return Err("absent needs a greeting and a screenshot");
        }
        if !f.finding_sentence.is_empty()
            && (f.disclosure != "absent"
                || f.ai_likely != "yes"
                || !legal_conclusion_words(&f.finding_sentence).is_empty())
        {
            return Err("finding sentence");
        }
        if f.obvious_ai && f.disclosure != "present" {
            return Err("obvious AI records disclosure present");
        }
        findings.push(json!({
            "id": ids[i], "control_id": f.control_id, "ai_likely": f.ai_likely, "disclosure": f.disclosure,
            "obvious_ai": f.obvious_ai, "confidence": f.confidence, "widget_vendor": f.widget_vendor,
            "finding_sentence": f.finding_sentence, "disclosure_phrase": f.disclosure_phrase,
            "greeting_redacted": f.greeting_redacted, "name_detection": f.name_detection,
        }));
    }
    Ok((Value::Array(findings), Value::Array(evidence)))
}

/// Stores findings (all pending_review) and evidence in one transaction, and puts the request in review.
#[utoipa::path(post, path = "/v1/engine/jobs/{id}/complete", tag = "engine", request_body = CompleteBody,
    security(("engine" = ["jobs:complete"])),
    responses((status = 200, body = Completed), (status = 401, body = ErrorBody),
              (status = 409, body = ErrorBody, description = "The lease is not (or no longer) the caller's"),
              (status = 413, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn complete(
    caller: EngineCaller<CompleteScope>,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<CompleteBody>,
) -> ApiResult<Json<Completed>> {
    let owner = owner(caller.credential_id, &body.worker_id)?;
    let (findings, evidence) = prepare(&body).map_err(|reason| {
        tracing::info!(event = "engine.complete_rejected", job_id = %id, reason, "completion refused");
        ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY)
    })?;
    let n = sqlx::query_scalar!(
        r#"SELECT app.complete_scan_job($1, $2, $3, $4, $5, $6) AS "n""#,
        id,
        owner,
        body.engine_version,
        body.outcome,
        findings,
        evidence
    )
    .fetch_one(&state.engine_db)
    .await?
    .ok_or(ApiError::Conflict)?;
    tracing::info!(event = "engine.job_completed", job_id = %id, findings = n, "job completed");
    Ok(Json(Completed { findings: n }))
}

// ---- fail ---------------------------------------------------------------------------------

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FailBody {
    worker_id: String,
    /// a-z and _ only, at most 64 characters (no free text: nothing from the page reaches the API)
    error_code: String,
    retryable: bool,
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct Failed {
    /// queued (retried later, with backoff) or failed
    status: String,
}

/// Gives the job back for a retry with backoff, or fails it after max_attempts (or when not retryable).
#[utoipa::path(post, path = "/v1/engine/jobs/{id}/fail", tag = "engine", request_body = FailBody,
    security(("engine" = ["jobs:fail"])),
    responses((status = 200, body = Failed), (status = 401, body = ErrorBody),
              (status = 409, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn fail(
    caller: EngineCaller<FailScope>,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<FailBody>,
) -> ApiResult<Json<Failed>> {
    let owner = owner(caller.credential_id, &body.worker_id)?;
    if !(1..=64).contains(&body.error_code.len())
        || !body
            .error_code
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b == b'_')
    {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    }
    let status = sqlx::query_scalar!(
        r#"SELECT app.fail_scan_job($1, $2, $3, $4) AS "status""#,
        id,
        owner,
        body.error_code,
        body.retryable
    )
    .fetch_one(&state.engine_db)
    .await?
    .ok_or(ApiError::Conflict)?;
    tracing::info!(event = "engine.job_failed", job_id = %id, error_code = %body.error_code, status = %status, "job failed");
    Ok(Json(Failed { status }))
}

#[cfg(test)]
mod tests {
    use super::legal_conclusion_words;

    #[test]
    fn legal_conclusion_words_are_whole_words() {
        assert_eq!(
            legal_conclusion_words("It may violate the rule"),
            vec!["violate"]
        );
        assert_eq!(
            legal_conclusion_words("A NON-COMPLIANT widget"),
            vec!["non-compliant"]
        );
        assert!(legal_conclusion_words("Refined greeting, finest shoes").is_empty());
        assert!(legal_conclusion_words("The chat assistant does not say it is an AI.").is_empty());
    }
}
