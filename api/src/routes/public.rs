//! Public listener (reached only through Cloudflare Tunnel in production).

use std::net::SocketAddr;

use axum::{
    Json, Router,
    extract::{ConnectInfo, FromRequest, Path, Request, State, rejection::JsonRejection},
    http::{HeaderMap, StatusCode, header},
    routing::{get, post},
};
use serde::Serialize;
use serde_json::{Map, Value};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    client_ip::client_ip,
    crypto::{self, SessionCheck},
    error::{ApiError, ApiResult, ErrorBody},
    ssrf,
    state::AppState,
    turnstile::{self, Verdict},
    validation::{self, clean_text, is_valid_email},
};

pub const HONEYPOT_FIELD: &str = "fax";
pub const CONSENT_VERSION: &str = "2026-09-25";

/// Rate limits: (scope, limit, window seconds).
const RL_SESSION: (&str, i32, i32) = ("form_session:ip", 30, 600);
const RL_REVIEW: (&str, i32, i32) = ("review_request:ip", 5, 600);
const RL_SCAN_IP: (&str, i32, i32) = ("scan_request:ip", 3, 3600);
const RL_SCAN_HOST: (&str, i32, i32) = ("scan_request:host", 3, 86_400);
const RL_STATUS: (&str, i32, i32) = ("scan_status:ip", 60, 600);

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/v1/form-session", get(form_session))
        .route("/v1/review-requests", post(create_review_request))
        .route("/v1/scan-requests", post(create_scan_request))
        .route("/v1/scan-requests/{token}/status", get(scan_request_status))
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
}

/// JSON body extractor whose rejections are generic (no parser details leak to clients).
pub struct JsonBody(pub Map<String, Value>);

impl<S: Send + Sync> FromRequest<S> for JsonBody {
    type Rejection = ApiError;
    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<Map<String, Value>>::from_request(req, state).await {
            Ok(Json(map)) => Ok(Self(map)),
            Err(JsonRejection::MissingJsonContentType(_)) => {
                Err(ApiError::Rejected(StatusCode::UNSUPPORTED_MEDIA_TYPE))
            }
            Err(JsonRejection::BytesRejection(_)) => {
                Err(ApiError::Rejected(StatusCode::PAYLOAD_TOO_LARGE))
            }
            Err(_) => Err(ApiError::Rejected(StatusCode::BAD_REQUEST)),
        }
    }
}

/// Typed JSON extractor with the same generic rejections (used by the staff routes).
pub struct ApiJson<T>(pub T);

impl<S: Send + Sync, T: serde::de::DeserializeOwned> FromRequest<S> for ApiJson<T> {
    type Rejection = ApiError;
    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        match Json::<T>::from_request(req, state).await {
            Ok(Json(value)) => Ok(Self(value)),
            Err(JsonRejection::MissingJsonContentType(_)) => {
                Err(ApiError::Rejected(StatusCode::UNSUPPORTED_MEDIA_TYPE))
            }
            Err(JsonRejection::BytesRejection(_)) => {
                Err(ApiError::Rejected(StatusCode::PAYLOAD_TOO_LARGE))
            }
            Err(JsonRejection::JsonDataError(_)) => {
                Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY))
            }
            Err(_) => Err(ApiError::Rejected(StatusCode::BAD_REQUEST)),
        }
    }
}

pub(crate) fn now_ms() -> u64 {
    u64::try_from(OffsetDateTime::now_utc().unix_timestamp_nanos() / 1_000_000).unwrap_or(0)
}

pub(crate) fn check_origin(state: &AppState, headers: &HeaderMap) -> ApiResult<()> {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if state.cfg.allowed_origins.iter().any(|o| o == origin) {
        Ok(())
    } else {
        Err(ApiError::Rejected(StatusCode::FORBIDDEN))
    }
}

pub(crate) async fn rate_limit(
    state: &AppState,
    (scope, limit, window): (&str, i32, i32),
    subject: &[u8; 32],
) -> ApiResult<()> {
    let ok = sqlx::query_scalar!(
        r#"SELECT app.consume_rate_limit($1, $2, $3, $4) AS "ok!""#,
        scope,
        subject.as_slice(),
        limit,
        window
    )
    .fetch_one(&state.public_db)
    .await?;
    if ok {
        Ok(())
    } else {
        Err(ApiError::RateLimited)
    }
}

/// Honeypot, signed dwell token + CSRF header, then single-use nonce. Returns nothing on success.
async fn check_session(
    state: &AppState,
    headers: &HeaderMap,
    body: &Map<String, Value>,
) -> ApiResult<SessionCheck> {
    if matches!(body.get(HONEYPOT_FIELD), Some(Value::String(s)) if !s.is_empty()) {
        tracing::info!(event = "honeypot", "submission rejected");
        return Err(ApiError::Rejected(StatusCode::BAD_REQUEST));
    }
    let dwell = body
        .get("dwellToken")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let csrf = headers
        .get("x-csrf-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    match crypto::check_form_session(&state.cfg.form_signing_key, dwell, csrf, now_ms()) {
        ok @ SessionCheck::Ok { .. } => Ok(ok),
        SessionCheck::TooFast => Err(ApiError::TooFast),
        SessionCheck::Invalid | SessionCheck::Expired => Err(ApiError::VerificationFailed),
    }
}

async fn consume_nonce(state: &AppState, session: &SessionCheck) -> ApiResult<()> {
    let SessionCheck::Ok {
        nonce,
        expires_at_ms,
    } = session
    else {
        return Err(ApiError::VerificationFailed);
    };
    let expires = OffsetDateTime::from_unix_timestamp_nanos(i128::from(*expires_at_ms) * 1_000_000)
        .map_err(|e| ApiError::Internal(e.into()))?;
    let fresh = sqlx::query_scalar!(
        r#"SELECT app.consume_nonce($1, $2) AS "fresh!""#,
        nonce.as_slice(),
        expires
    )
    .fetch_one(&state.public_db)
    .await?;
    if fresh {
        Ok(())
    } else {
        Err(ApiError::VerificationFailed)
    }
}

pub(crate) async fn check_turnstile(
    state: &AppState,
    body: &Map<String, Value>,
    ip: &str,
    action: &str,
) -> ApiResult<()> {
    let token = body.get("turnstileToken").and_then(Value::as_str);
    match turnstile::verify(
        &state.http,
        &state.cfg.turnstile,
        token,
        Some(ip),
        action,
        &state.cfg.turnstile_hostnames,
    )
    .await
    {
        Verdict::Ok => Ok(()),
        Verdict::Rejected => Err(ApiError::VerificationFailed),
        Verdict::Unavailable => {
            tracing::warn!(event = "turnstile_unavailable", "siteverify unavailable");
            Err(ApiError::Unavailable)
        }
    }
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct FormSessionResponse {
    /// Signed timestamp; send back as `dwellToken` in the submission body.
    dwell_token: String,
    /// Send back in the `X-CSRF-Token` header.
    csrf_token: String,
    /// Cloudflare Turnstile site key, or null when Turnstile is disabled (development only).
    turnstile_site_key: Option<String>,
    turnstile_action: &'static str,
    scan_turnstile_action: &'static str,
}

#[utoipa::path(get, path = "/v1/form-session", tag = "public",
    responses((status = 200, body = FormSessionResponse), (status = 429, body = ErrorBody)))]
pub async fn form_session(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> ApiResult<Json<FormSessionResponse>> {
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        &state,
        RL_SESSION,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    let session = crypto::issue_form_session(&state.cfg.form_signing_key, now_ms());
    Ok(Json(FormSessionResponse {
        dwell_token: session.dwell_token,
        csrf_token: session.csrf_token,
        turnstile_site_key: state.cfg.turnstile_site_key().map(str::to_owned),
        turnstile_action: turnstile::ACTION,
        scan_turnstile_action: turnstile::SCAN_ACTION,
    }))
}

/// Documentation schema for the review-request body (validated field by field on the server).
#[derive(utoipa::ToSchema)]
#[allow(dead_code)]
#[schema(rename_all = "camelCase")]
pub struct ReviewRequestBody {
    topic: validation::Topic,
    name: String,
    email: String,
    company: String,
    website: Option<String>,
    system: Option<String>,
    touchpoint: Option<String>,
    markets: Option<String>,
    message: String,
    consent: bool,
    dwell_token: String,
    turnstile_token: Option<String>,
    /// Honeypot: must be empty.
    fax: Option<String>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReceivedResponse {
    /// Always "received".
    status: &'static str,
    request_id: Uuid,
    #[serde(skip_serializing_if = "Option::is_none")]
    status_token: Option<String>,
}

#[utoipa::path(post, path = "/v1/review-requests", tag = "public",
    params(("X-CSRF-Token" = String, Header, description = "CSRF token from /v1/form-session")),
    request_body = ReviewRequestBody,
    responses(
        (status = 201, body = ReceivedResponse),
        (status = 400, body = ErrorBody, description = "rejected or too_fast"),
        (status = 403, body = ErrorBody, description = "rejected origin or verification_failed"),
        (status = 413, body = ErrorBody), (status = 415, body = ErrorBody),
        (status = 422, body = ErrorBody, description = "invalid, with field error codes"),
        (status = 429, body = ErrorBody), (status = 503, body = ErrorBody)))]
pub async fn create_review_request(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    JsonBody(body): JsonBody,
) -> ApiResult<(StatusCode, Json<ReceivedResponse>)> {
    check_origin(&state, &headers)?;
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    let ip_hash = crypto::ip_hash(&state.cfg.ip_hash_key, &ip);
    rate_limit(&state, RL_REVIEW, &ip_hash).await?;
    let session = check_session(&state, &headers, &body).await?;
    let lead = validation::validate_review_request(&body).map_err(ApiError::Invalid)?;
    consume_nonce(&state, &session).await?;
    check_turnstile(&state, &body, &ip, turnstile::ACTION).await?;

    let id = Uuid::now_v7();
    let mut tx = state.public_db.begin().await?;
    sqlx::query!(
        "INSERT INTO app.leads (id, topic, name, email, company, website, system, touchpoint, markets, message,
                                consent_version, consent_at, ip_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), $12)",
        id,
        lead.topic.as_str(),
        lead.name,
        lead.email,
        lead.company,
        lead.website,
        lead.system,
        lead.touchpoint,
        lead.markets,
        lead.message,
        CONSENT_VERSION,
        ip_hash.as_slice(),
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
         VALUES ('api', 'public', 'lead.received', 'lead', $1, jsonb_build_object('topic', $2::text))",
        id,
        lead.topic.as_str(),
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO app.notifications (id, kind, entity_id) VALUES ($1, 'lead_received', $2)",
        Uuid::now_v7(),
        id
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    tracing::info!(event = "lead.received", lead_id = %id, "review request stored");
    Ok((
        StatusCode::CREATED,
        Json(ReceivedResponse {
            status: "received",
            request_id: id,
            status_token: None,
        }),
    ))
}

#[derive(utoipa::ToSchema)]
#[allow(dead_code)]
#[schema(rename_all = "camelCase")]
pub struct ScanRequestBody {
    /// Public website URL to scan (http/https, ports 80/443, public addresses only).
    url: String,
    email: String,
    consent: bool,
    dwell_token: String,
    turnstile_token: Option<String>,
    fax: Option<String>,
}

#[utoipa::path(post, path = "/v1/scan-requests", tag = "public",
    params(("X-CSRF-Token" = String, Header, description = "CSRF token from /v1/form-session")),
    request_body = ScanRequestBody,
    responses(
        (status = 201, body = ReceivedResponse, description = "Queued for staff approval; keep statusToken"),
        (status = 400, body = ErrorBody), (status = 403, body = ErrorBody), (status = 422, body = ErrorBody),
        (status = 429, body = ErrorBody), (status = 503, body = ErrorBody)))]
pub async fn create_scan_request(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    JsonBody(body): JsonBody,
) -> ApiResult<(StatusCode, Json<ReceivedResponse>)> {
    check_origin(&state, &headers)?;
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    let ip_hash = crypto::ip_hash(&state.cfg.ip_hash_key, &ip);
    rate_limit(&state, RL_SCAN_IP, &ip_hash).await?;
    let session = check_session(&state, &headers, &body).await?;

    let mut errors = validation::Errors::new();
    let email = clean_text(body.get("email"), false);
    if email.is_empty() {
        errors.insert("email", validation::ErrorCode::Required);
    } else if email.chars().count() > 254 || !is_valid_email(&email) {
        errors.insert("email", validation::ErrorCode::InvalidEmail);
    }
    if !matches!(body.get("consent"), Some(Value::Bool(true))) {
        errors.insert("consent", validation::ErrorCode::ConsentRequired);
    }
    let raw_url = clean_text(body.get("url"), false);
    let target = if raw_url.is_empty() {
        errors.insert("url", validation::ErrorCode::Required);
        None
    } else {
        match ssrf::check_target(&raw_url, &state.resolver).await {
            Ok(t) => Some(t),
            Err(reason) => {
                tracing::info!(event = "scan_request.url_rejected", reason = ?reason, "scan target rejected");
                errors.insert("url", validation::ErrorCode::InvalidUrl);
                None
            }
        }
    };
    let Some((url, host)) = target.filter(|_| errors.is_empty()) else {
        return Err(ApiError::Invalid(errors));
    };
    rate_limit(
        &state,
        RL_SCAN_HOST,
        &crypto::subject_hash(&state.cfg.ip_hash_key, "host", &host),
    )
    .await?;
    consume_nonce(&state, &session).await?;
    check_turnstile(&state, &body, &ip, turnstile::SCAN_ACTION).await?;

    let id = Uuid::now_v7();
    let status_token = crypto::random_token(32);
    let token_hash = crypto::sha256(status_token.as_bytes());
    let mut tx = state.public_db.begin().await?;
    sqlx::query!(
        "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash, requester_ip_hash)
         VALUES ($1, $2, $3, $4, now(), $5, $6)",
        id,
        url.as_str(),
        host,
        email,
        token_hash.as_slice(),
        ip_hash.as_slice(),
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id)
         VALUES ('api', 'public', 'scan_request.received', 'scan_request', $1)",
        id
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!(
        "INSERT INTO app.notifications (id, kind, entity_id) VALUES ($1, 'scan_request_received', $2)",
        Uuid::now_v7(),
        id
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(ReceivedResponse {
            status: "received",
            request_id: id,
            status_token: Some(status_token),
        }),
    ))
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct ScanStatusResponse {
    /// Coarse status only: received, in_review, completed or closed. Findings are never exposed here.
    status: String,
}

#[utoipa::path(get, path = "/v1/scan-requests/{token}/status", tag = "public",
    params(("token" = String, Path, description = "Status token returned when the scan was requested")),
    responses((status = 200, body = ScanStatusResponse), (status = 404, body = ErrorBody), (status = 429, body = ErrorBody)))]
pub async fn scan_request_status(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Path(token): Path<String>,
) -> ApiResult<Json<ScanStatusResponse>> {
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        &state,
        RL_STATUS,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    if token.len() > 100 {
        return Err(ApiError::NotFound);
    }
    let token_hash = crypto::sha256(token.as_bytes());
    let status = sqlx::query_scalar!(
        r#"SELECT app.scan_request_status($1) AS "status""#,
        token_hash.as_slice()
    )
    .fetch_one(&state.public_db)
    .await?;
    status
        .map(|status| Json(ScanStatusResponse { status }))
        .ok_or(ApiError::NotFound)
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct HealthResponse {
    status: &'static str,
}

#[utoipa::path(get, path = "/healthz", tag = "health", responses((status = 200, body = HealthResponse)))]
pub async fn healthz() -> Json<HealthResponse> {
    Json(HealthResponse { status: "ok" })
}

#[utoipa::path(get, path = "/readyz", tag = "health",
    responses((status = 200, body = HealthResponse), (status = 503, body = ErrorBody)))]
pub async fn readyz(State(state): State<AppState>) -> ApiResult<Json<HealthResponse>> {
    sqlx::query_scalar!(r#"SELECT 1 AS "one!""#)
        .fetch_one(&state.public_db)
        .await
        .map_err(|_| ApiError::Unavailable)?;
    Ok(Json(HealthResponse { status: "ok" }))
}
