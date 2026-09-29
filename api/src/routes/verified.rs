//! ActEvidence Verified over HTTP (docs/VERIFIED.md, Phase 4).
//!
//! Public (Cloudflare Tunnel): the two verification lookups. Input is validated before anything touches
//! the database; the responses carry no title, customer reference or internal field.
//!
//! Staff (tailnet listener only): reserve a public ID, upload the final PDF, read the status, download the
//! bytes (hash re-checked), revoke, requeue a failed anchor, erase the bytes. Every action and every read
//! is audited. The upload has its own body limit (PDF_MAX_BYTES); everything else keeps the 16 KB limit.

use axum::{
    Json, Router,
    body::Bytes,
    extract::{ConnectInfo, Path, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post, put},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::net::SocketAddr;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    client_ip::client_ip,
    config::VerifiedConfig,
    crypto,
    error::{ApiError, ApiResult, ErrorBody},
    routes::{
        public::{ApiJson, rate_limit},
        staff::{Staff, audit, lifecycle_error},
    },
    state::AppState,
    verified::pdf,
};

/// Public IDs: 12 characters of lower-case Crockford base32 (no i, l, o or u).
pub const ID_ALPHABET: &[u8; 32] = b"0123456789abcdefghjkmnpqrstvwxyz";
const RL_VERIFY_IP: (&str, i32, i32) = ("verify:ip", 60, 600);
const RL_VERIFY_ALL: (&str, i32, i32) = ("verify:all", 6_000, 600);
/// The largest upload any configuration may allow (the database's own limit).
pub const MAX_PDF_BYTES: usize = 26_214_400;

pub fn is_public_id(s: &str) -> bool {
    s.len() == 12 && s.bytes().all(|b| ID_ALPHABET.contains(&b))
}

/// 60 random bits from the operating system's CSPRNG (rand's thread RNG), as 12 characters.
pub fn new_public_id() -> String {
    let bits: u64 = rand::random::<u64>() >> 4;
    (0..12)
        .map(|i| char::from(ID_ALPHABET[usize::try_from((bits >> (55 - 5 * i)) & 31).unwrap_or(0)]))
        .collect()
}

fn parse_hash(s: &str) -> Option<[u8; 32]> {
    if s.len() != 64 {
        return None;
    }
    let bytes = hex::decode(s.to_ascii_lowercase()).ok()?;
    <[u8; 32]>::try_from(bytes.as_slice()).ok()
}

fn bad_request() -> ApiError {
    ApiError::Rejected(StatusCode::BAD_REQUEST)
}

fn unprocessable() -> ApiError {
    ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY)
}

fn verified_cfg(state: &AppState) -> ApiResult<&VerifiedConfig> {
    state.cfg.verified.as_ref().ok_or(ApiError::Unavailable)
}

pub fn public_router() -> Router<AppState> {
    Router::new()
        .route("/v1/verify/{public_id}", get(verify_by_id))
        .route("/v1/verify/by-hash/{sha256}", get(verify_by_hash))
}

pub fn staff_router() -> Router<AppState> {
    Router::new()
        .route("/staff/v1/verified-reports", post(reserve))
        .route("/staff/v1/verified-reports/{public_id}", get(status))
        .route("/staff/v1/verified-reports/{public_id}/pdf", get(download))
        .route(
            "/staff/v1/verified-reports/{public_id}/revoke",
            post(revoke),
        )
        .route(
            "/staff/v1/verified-reports/{public_id}/requeue",
            post(requeue),
        )
        .route("/staff/v1/verified-reports/{public_id}/erase", post(erase))
}

/// The upload route, which gets its own body limit.
pub fn upload_router() -> Router<AppState> {
    Router::new().route("/staff/v1/verified-reports/{public_id}/pdf", put(upload))
}

// --- Public ---

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Verification {
    pub public_id: String,
    /// SHA-256 of the issued PDF, hex.
    pub sha256: String,
    /// active or revoked.
    pub status: String,
    pub revoked_reason: Option<String>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub revoked_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub issued_at: Option<OffsetDateTime>,
    /// Set when the issuer erased its copy of the PDF (the record and the anchor stay).
    #[serde(with = "time::serde::rfc3339::option")]
    pub content_erased_at: Option<OffsetDateTime>,
    /// pending or confirmed.
    pub anchor_state: String,
    pub network: Option<String>,
    pub issuer_account: Option<String>,
    pub tx_hash: Option<String>,
    pub ledger: Option<i64>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub anchored_at: Option<OffsetDateTime>,
    /// The confirmed transaction's signed envelope (base64 XDR), for checking the signature.
    pub envelope_xdr: Option<String>,
}

async fn lookup_limits(state: &AppState, headers: &HeaderMap, peer: SocketAddr) -> ApiResult<()> {
    let ip = client_ip(headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        state,
        RL_VERIFY_IP,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    rate_limit(state, RL_VERIFY_ALL, &crypto::sha256(b"verify:all")).await
}

async fn lookup(
    state: &AppState,
    public_id: Option<&str>,
    sha256: Option<&[u8]>,
) -> ApiResult<Json<Verification>> {
    let row = sqlx::query!(
        "SELECT public_id, sha256, status, revoked_reason, revoked_at, issued_at, content_erased_at, anchor_state,
                network, issuer_account, tx_hash, ledger, anchored_at, envelope_xdr
           FROM app.verification_lookup($1, $2)",
        public_id,
        sha256,
    )
    .fetch_optional(&state.public_db)
    .await?
    .ok_or(ApiError::NotFound)?;
    let (Some(public_id), Some(sha256), Some(status), Some(anchor_state)) =
        (row.public_id, row.sha256, row.status, row.anchor_state)
    else {
        return Err(ApiError::NotFound);
    };
    Ok(Json(Verification {
        public_id,
        sha256: hex::encode(sha256),
        status,
        revoked_reason: row.revoked_reason,
        revoked_at: row.revoked_at,
        issued_at: row.issued_at,
        content_erased_at: row.content_erased_at,
        anchor_state,
        network: row.network,
        issuer_account: row.issuer_account,
        tx_hash: row.tx_hash,
        ledger: row.ledger,
        anchored_at: row.anchored_at,
        envelope_xdr: row.envelope_xdr,
    }))
}

#[utoipa::path(get, path = "/v1/verify/{public_id}", tag = "verify",
    params(("public_id" = String, Path, description = "12 characters of lower-case Crockford base32")),
    responses((status = 200, body = Verification), (status = 400, body = ErrorBody), (status = 404, body = ErrorBody),
              (status = 429, body = ErrorBody)))]
pub async fn verify_by_id(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Path(public_id): Path<String>,
) -> ApiResult<Json<Verification>> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    lookup_limits(&state, &headers, peer).await?;
    lookup(&state, Some(&public_id), None).await
}

#[utoipa::path(get, path = "/v1/verify/by-hash/{sha256}", tag = "verify",
    params(("sha256" = String, Path, description = "SHA-256 of the PDF, 64 hex characters")),
    responses((status = 200, body = Verification), (status = 400, body = ErrorBody), (status = 404, body = ErrorBody),
              (status = 429, body = ErrorBody)))]
pub async fn verify_by_hash(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Path(sha256): Path<String>,
) -> ApiResult<Json<Verification>> {
    let hash = parse_hash(&sha256).ok_or_else(bad_request)?;
    lookup_limits(&state, &headers, peer).await?;
    lookup(&state, None, Some(&hash)).await
}

// --- Staff ---

fn valid_text(s: &str, min: usize, max: usize) -> bool {
    let n = s.trim().chars().count();
    (min..=max).contains(&n) && !s.chars().any(char::is_control)
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReserveRequest {
    /// Internal title, 1 to 200 characters.
    pub title: String,
    /// Internal customer reference, at most 200 characters.
    pub customer_ref: Option<String>,
    /// The report (app.reports) this PDF is made from, if any.
    pub report_id: Option<Uuid>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Reserved {
    pub id: Uuid,
    pub public_id: String,
    /// Print this URL and the ID in the PDF.
    pub verify_url: String,
    #[serde(with = "time::serde::rfc3339")]
    pub reserved_at: OffsetDateTime,
}

#[utoipa::path(post, path = "/staff/v1/verified-reports", tag = "verified", security(("staff" = [])),
    request_body = ReserveRequest,
    responses((status = 201, body = Reserved), (status = 404, body = ErrorBody), (status = 422, body = ErrorBody),
              (status = 503, body = ErrorBody)))]
pub async fn reserve(
    _: Staff,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<ReserveRequest>,
) -> ApiResult<(StatusCode, Json<Reserved>)> {
    let cfg = verified_cfg(&state)?;
    let customer_ref = body.customer_ref.unwrap_or_default();
    if !valid_text(&body.title, 1, 200) || !valid_text(&customer_ref, 0, 200) {
        return Err(unprocessable());
    }
    let id = Uuid::now_v7();
    for _ in 0..5 {
        let public_id = new_public_id();
        let result = sqlx::query_scalar!(
            r#"SELECT app.reserve_issued_report($1, $2, $3, $4, $5, $6) AS "reserved_at!""#,
            id,
            public_id,
            body.title.trim(),
            customer_ref.trim(),
            body.report_id,
            crate::routes::staff::ACTOR,
        )
        .fetch_one(&state.staff_db)
        .await;
        match result {
            Ok(reserved_at) => {
                let verify_url = format!("{}{public_id}", cfg.verify_base_url);
                return Ok((
                    StatusCode::CREATED,
                    Json(Reserved {
                        id,
                        public_id,
                        verify_url,
                        reserved_at,
                    }),
                ));
            }
            // A public ID collision (60 random bits: very unlikely): draw again.
            Err(sqlx::Error::Database(e)) if e.code().as_deref() == Some("23505") => {}
            Err(e) => return Err(lifecycle_error(e)),
        }
    }
    Err(ApiError::Conflict)
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Issued {
    pub public_id: String,
    pub sha256: String,
    pub bytes: usize,
    /// Whether the best-effort text search found the public ID in the PDF.
    pub id_found_in_text: bool,
    /// Set when the ID was not found: check the PDF before sending it.
    pub warning: Option<String>,
    pub anchor_state: String,
}

/// The staff checklist confirmation that the public ID is printed on the PDF.
pub const ID_PRINTED_HEADER: &str = "x-report-id-printed";

#[utoipa::path(put, path = "/staff/v1/verified-reports/{public_id}/pdf", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path), ("x-report-id-printed" = String, Header, description = "Must be `yes`: the staff checklist confirmation that the ID is printed on the PDF")),
    request_body(content = Vec<u8>, content_type = "application/pdf"),
    responses((status = 200, body = Issued), (status = 400, body = ErrorBody), (status = 404, body = ErrorBody),
              (status = 409, body = ErrorBody), (status = 413, body = ErrorBody), (status = 422, body = ErrorBody),
              (status = 503, body = ErrorBody)))]
pub async fn upload(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> ApiResult<Json<Issued>> {
    let cfg = verified_cfg(&state)?;
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    if headers.get(ID_PRINTED_HEADER).and_then(|v| v.to_str().ok()) != Some("yes") {
        return Err(unprocessable());
    }
    match pdf::check(&body, cfg.pdf_max_bytes) {
        Ok(()) => {}
        Err(pdf::PdfProblem::TooLarge) => {
            return Err(ApiError::Rejected(StatusCode::PAYLOAD_TOO_LARGE));
        }
        Err(_) => return Err(unprocessable()),
    }
    let sha256: [u8; 32] = Sha256::digest(&body).into();
    let found = pdf::mentions_id(&body, &public_id);
    sqlx::query_scalar!(
        r#"SELECT app.issue_report_pdf($1, $2, $3, $4, true, $5, $6, $7, $8, $9) AS "issued_at!""#,
        public_id,
        crate::routes::staff::ACTOR,
        body.as_ref(),
        sha256.as_slice(),
        found,
        Uuid::now_v7(),
        cfg.network,
        cfg.issuer.to_strkey(),
        cfg.max_attempts,
    )
    .fetch_one(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    let warning = (!found).then(|| {
        format!(
            "The report ID {public_id} was not found in the PDF's text. Check that it is printed on the report \
             before sending it (the search cannot read text that is split, encoded or drawn as outlines)."
        )
    });
    Ok(Json(Issued {
        public_id,
        sha256: hex::encode(sha256),
        bytes: body.len(),
        id_found_in_text: found,
        warning,
        anchor_state: "queued".into(),
    }))
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AnchorStatus {
    pub state: String,
    pub network: String,
    pub issuer_account: String,
    pub attempts: i32,
    pub max_attempts: i32,
    pub tx_hash: Option<String>,
    pub ledger: Option<i64>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub anchored_at: Option<OffsetDateTime>,
    pub last_error: Option<String>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    pub attempt: i32,
    pub tx_hash: String,
    pub sequence: i64,
    pub fee: i32,
    #[serde(with = "time::serde::rfc3339")]
    pub max_time: OffsetDateTime,
    pub outcome: String,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct IssuedReportStatus {
    pub id: Uuid,
    pub public_id: String,
    pub title: String,
    pub customer_ref: String,
    pub report_id: Option<Uuid>,
    pub status: String,
    pub sha256: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    pub reserved_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    pub issued_at: Option<OffsetDateTime>,
    pub id_found_in_text: Option<bool>,
    pub revoked_reason: Option<String>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub revoked_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    pub content_erased_at: Option<OffsetDateTime>,
    pub anchor: Option<AnchorStatus>,
    pub attempts: Vec<Attempt>,
}

#[utoipa::path(get, path = "/staff/v1/verified-reports/{public_id}", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path)),
    responses((status = 200, body = IssuedReportStatus), (status = 400, body = ErrorBody), (status = 404, body = ErrorBody)))]
pub async fn status(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
) -> ApiResult<Json<IssuedReportStatus>> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    let r = sqlx::query!(
        "SELECT id, public_id, title, customer_ref, report_id, status, sha256, reserved_at, issued_at,
                id_found_in_text, revoked_reason, revoked_at, content_erased_at
           FROM app.issued_reports WHERE public_id = $1",
        public_id
    )
    .fetch_optional(&state.staff_db)
    .await?
    .ok_or(ApiError::NotFound)?;
    let anchor = sqlx::query!(
        "SELECT id, state, network, issuer_account, attempts, max_attempts, tx_hash, ledger, anchored_at, last_error
           FROM app.anchors WHERE issued_report_id = $1",
        r.id
    )
    .fetch_optional(&state.staff_db)
    .await?;
    let attempts = match &anchor {
        Some(a) => {
            sqlx::query_as!(
                Attempt,
                "SELECT attempt, tx_hash, sequence, fee, max_time, outcome FROM app.anchor_attempts
              WHERE anchor_id = $1 ORDER BY attempt",
                a.id
            )
            .fetch_all(&state.staff_db)
            .await?
        }
        None => Vec::new(),
    };
    audit(
        &state.staff_db,
        "issued_report.viewed",
        "issued_report",
        r.id,
        json!({ "public_id": r.public_id }),
    )
    .await?;
    Ok(Json(IssuedReportStatus {
        id: r.id,
        public_id: r.public_id,
        title: r.title,
        customer_ref: r.customer_ref,
        report_id: r.report_id,
        status: r.status,
        sha256: r.sha256.map(hex::encode),
        reserved_at: r.reserved_at,
        issued_at: r.issued_at,
        id_found_in_text: r.id_found_in_text,
        revoked_reason: r.revoked_reason,
        revoked_at: r.revoked_at,
        content_erased_at: r.content_erased_at,
        anchor: anchor.map(|a| AnchorStatus {
            state: a.state,
            network: a.network,
            issuer_account: a.issuer_account,
            attempts: a.attempts,
            max_attempts: a.max_attempts,
            tx_hash: a.tx_hash,
            ledger: a.ledger,
            anchored_at: a.anchored_at,
            last_error: a.last_error,
        }),
        attempts,
    }))
}

#[utoipa::path(get, path = "/staff/v1/verified-reports/{public_id}/pdf", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path)),
    responses((status = 200, description = "The exact issued bytes", content_type = "application/pdf"),
              (status = 404, body = ErrorBody), (status = 410, body = ErrorBody, description = "Erased by the issuer")))]
pub async fn download(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
) -> ApiResult<Response> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    let r = sqlx::query!(
        "SELECT r.id, r.sha256, r.content_erased_at, f.content AS \"content?\", f.sha256 AS \"file_sha256?\"
           FROM app.issued_reports r LEFT JOIN app.report_files f ON f.issued_report_id = r.id
          WHERE r.public_id = $1",
        public_id
    )
    .fetch_optional(&state.staff_db)
    .await?
    .ok_or(ApiError::NotFound)?;
    if r.content_erased_at.is_some() {
        return Err(ApiError::Rejected(StatusCode::GONE));
    }
    let (Some(content), Some(file_sha), Some(sha)) = (r.content, r.file_sha256, r.sha256) else {
        return Err(ApiError::NotFound);
    };
    // Re-checked on every read: the bytes must still be the ones that were hashed and anchored.
    let actual: [u8; 32] = Sha256::digest(&content).into();
    if actual.as_slice() != file_sha.as_slice() || actual.as_slice() != sha.as_slice() {
        tracing::error!(event = "issued_report.hash_mismatch", public_id = %public_id, "stored PDF does not match its hash");
        return Err(ApiError::Internal(anyhow::anyhow!(
            "stored PDF does not match its hash"
        )));
    }
    audit(
        &state.staff_db,
        "issued_report.pdf_downloaded",
        "issued_report",
        r.id,
        json!({ "public_id": public_id }),
    )
    .await?;
    let disposition = HeaderValue::from_str(&format!("attachment; filename=\"{public_id}.pdf\""))
        .map_err(|e| ApiError::Internal(e.into()))?;
    Ok((
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/pdf"),
            ),
            (header::CONTENT_DISPOSITION, disposition),
        ],
        content,
    )
        .into_response())
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RevokeRequest {
    pub reason: String,
}

#[utoipa::path(post, path = "/staff/v1/verified-reports/{public_id}/revoke", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path)), request_body = RevokeRequest,
    responses((status = 200, description = "Revoked"), (status = 404, body = ErrorBody), (status = 409, body = ErrorBody),
              (status = 422, body = ErrorBody)))]
pub async fn revoke(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
    ApiJson(body): ApiJson<RevokeRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    if !valid_text(&body.reason, 3, 500) {
        return Err(unprocessable());
    }
    let at = sqlx::query_scalar!(
        r#"SELECT app.revoke_issued_report($1, $2, $3) AS "revoked_at!""#,
        public_id,
        crate::routes::staff::ACTOR,
        body.reason.trim()
    )
    .fetch_one(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok(Json(
        json!({ "publicId": public_id, "revokedAt": at.format(&time::format_description::well_known::Rfc3339).unwrap_or_default() }),
    ))
}

#[utoipa::path(post, path = "/staff/v1/verified-reports/{public_id}/requeue", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path)),
    responses((status = 200, description = "Requeued"), (status = 404, body = ErrorBody), (status = 409, body = ErrorBody)))]
pub async fn requeue(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    sqlx::query!(
        "SELECT app.requeue_anchor($1, $2)",
        public_id,
        crate::routes::staff::ACTOR
    )
    .execute(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok(Json(
        json!({ "publicId": public_id, "anchorState": "queued" }),
    ))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EraseRequest {
    /// The documented legal reason (kept internally, never shown publicly).
    pub reason: String,
    /// Must be exactly `ERASE <public_id>`.
    pub confirmation: Option<String>,
}

#[utoipa::path(post, path = "/staff/v1/verified-reports/{public_id}/erase", tag = "verified", security(("staff" = [])),
    params(("public_id" = String, Path)), request_body = EraseRequest,
    responses((status = 200, description = "The PDF bytes were erased; the record and the anchor stay"),
              (status = 404, body = ErrorBody), (status = 409, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn erase(
    _: Staff,
    State(state): State<AppState>,
    Path(public_id): Path<String>,
    ApiJson(body): ApiJson<EraseRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    if !is_public_id(&public_id) {
        return Err(bad_request());
    }
    if !valid_text(&body.reason, 3, 500)
        || body.confirmation.as_deref() != Some(&format!("ERASE {public_id}"))
    {
        return Err(unprocessable());
    }
    let at = sqlx::query_scalar!(
        r#"SELECT app.erase_report_content($1, $2, $3) AS "erased_at!""#,
        public_id,
        crate::routes::staff::ACTOR,
        body.reason.trim()
    )
    .fetch_one(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok(Json(
        json!({ "publicId": public_id, "contentErasedAt": at.format(&time::format_description::well_known::Rfc3339).unwrap_or_default() }),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn public_ids_are_well_formed_and_random() {
        let a = new_public_id();
        let b = new_public_id();
        assert!(is_public_id(&a) && is_public_id(&b), "{a} {b}");
        assert_ne!(a, b);
        for bad in [
            "",
            "7k2m9x4p0q0",
            "7k2m9x4p0q011",
            "7K2M9X4P0Q01",
            "ilou00000000",
            "7k2m9x4p0q0 ",
        ] {
            assert!(!is_public_id(bad), "{bad}");
        }
    }

    #[test]
    fn hashes_parse_in_either_case_only_at_full_length() {
        let h = "ab".repeat(32);
        assert_eq!(parse_hash(&h), Some([0xab; 32]));
        assert_eq!(parse_hash(&h.to_uppercase()), Some([0xab; 32]));
        assert_eq!(parse_hash(&h[..62]), None);
        assert_eq!(parse_hash(&"g".repeat(64)), None);
    }
}
