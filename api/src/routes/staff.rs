//! Staff listener: bound to the tailnet only, never routed through Cloudflare Tunnel.
//! Bearer token (SHA-256 compared in constant time) until passkeys arrive (docs/SECURITY.md §4).
//! Every state change writes an audit_log row, and so does every read of evidence or a report.

use axum::{
    Json, Router,
    extract::{FromRequestParts, Path, Query, State},
    http::{HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use time::{Date, OffsetDateTime};
use uuid::Uuid;

use crate::{
    crypto,
    error::{ApiError, ApiResult, ErrorBody},
    routes::public::ApiJson,
    state::AppState,
};

pub const ACTOR: &str = "staff";

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/staff/v1/leads", get(list_leads))
        .route("/staff/v1/leads/{id}/status", post(set_lead_status))
        .route("/staff/v1/engagements", post(create_engagement))
        .route("/staff/v1/engagements/{id}/end", post(end_engagement))
        .route("/staff/v1/scan-requests", get(list_scan_requests))
        .route(
            "/staff/v1/scan-requests/{id}/decision",
            post(decide_scan_request),
        )
        .route("/staff/v1/review-queue", get(review_queue))
        .route("/staff/v1/findings/{id}/review", post(review_finding))
        .route("/staff/v1/reports/{id}", get(get_report))
        .route(
            "/staff/v1/scan-requests/{id}/reports",
            get(list_reports).post(build_report),
        )
        .route("/staff/v1/reports/{id}/approve", post(approve_report))
        .route("/staff/v1/reports/{id}/release", post(release_report))
        .route("/staff/v1/findings/{id}/evidence", get(list_evidence))
        .route("/staff/v1/evidence/{id}/content", get(evidence_content))
        .route("/staff/v1/retention/run", post(run_retention))
        .route(
            "/staff/v1/engine-credentials",
            get(list_engine_credentials).post(register_engine_credential),
        )
        .route(
            "/staff/v1/engine-credentials/{id}/revoke",
            post(revoke_engine_credential),
        )
}

/// Requires `Authorization: Bearer <staff token>`.
pub struct Staff;

impl FromRequestParts<AppState> for Staff {
    type Rejection = ApiError;
    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let presented = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .unwrap_or_default();
        if !presented.is_empty()
            && crypto::staff_token_matches(presented, &state.cfg.staff_token_sha256)
        {
            Ok(Staff)
        } else {
            Err(ApiError::Unauthorized)
        }
    }
}

pub(crate) async fn audit(
    db: &sqlx::PgPool,
    action: &str,
    entity_type: &str,
    entity_id: Uuid,
    details: serde_json::Value,
) -> ApiResult<()> {
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
         VALUES ('staff', $1, $2, $3, $4, $5)",
        ACTOR,
        action,
        entity_type,
        entity_id,
        details
    )
    .execute(db)
    .await?;
    Ok(())
}

#[derive(Deserialize, utoipa::IntoParams)]
pub struct StatusFilter {
    status: Option<String>,
    #[param(maximum = 200)]
    limit: Option<i64>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Lead {
    id: Uuid,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    topic: String,
    name: String,
    email: String,
    company: String,
    website: String,
    system: String,
    touchpoint: String,
    markets: String,
    message: String,
    status: String,
}

#[utoipa::path(get, path = "/staff/v1/leads", tag = "staff", params(StatusFilter), security(("staff" = [])),
    responses((status = 200, body = Vec<Lead>), (status = 401, body = ErrorBody)))]
pub async fn list_leads(
    _: Staff,
    State(state): State<AppState>,
    Query(q): Query<StatusFilter>,
) -> ApiResult<Json<Vec<Lead>>> {
    let rows = sqlx::query_as!(
        Lead,
        "SELECT id, created_at, topic, name, email, company, website, system, touchpoint, markets, message, status
         FROM app.leads WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC LIMIT $2",
        q.status,
        q.limit.unwrap_or(50).clamp(1, 200)
    )
    .fetch_all(&state.staff_db)
    .await?;
    Ok(Json(rows))
}

#[derive(Deserialize, utoipa::ToSchema)]
pub struct LeadStatusBody {
    /// new, contacted or closed
    status: String,
}

#[utoipa::path(post, path = "/staff/v1/leads/{id}/status", tag = "staff", request_body = LeadStatusBody, security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn set_lead_status(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<LeadStatusBody>,
) -> ApiResult<StatusCode> {
    if !matches!(body.status.as_str(), "new" | "contacted" | "closed") {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    }
    let n = sqlx::query!(
        "UPDATE app.leads SET status = $2, last_activity_at = now() WHERE id = $1",
        id,
        body.status
    )
    .execute(&state.staff_db)
    .await?
    .rows_affected();
    if n == 0 {
        return Err(ApiError::NotFound);
    }
    audit(
        &state.staff_db,
        "lead.status",
        "lead",
        id,
        serde_json::json!({ "status": body.status }),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EngagementBody {
    lead_id: Option<Uuid>,
    client_name: String,
    #[schema(value_type = String, format = Date)]
    contract_start: Date,
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct Created {
    id: Uuid,
}

/// Marks a paying client. Their data is then kept for the contract term plus 12 months.
#[utoipa::path(post, path = "/staff/v1/engagements", tag = "staff", request_body = EngagementBody, security(("staff" = [])),
    responses((status = 201, body = Created), (status = 409, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn create_engagement(
    _: Staff,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<EngagementBody>,
) -> ApiResult<(StatusCode, Json<Created>)> {
    let name = body.client_name.trim();
    if name.is_empty() || name.chars().count() > 160 {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    }
    let id = Uuid::now_v7();
    let mut tx = state.staff_db.begin().await?;
    let inserted = sqlx::query!(
        "INSERT INTO app.engagements (id, created_by, lead_id, client_name, contract_start) VALUES ($1, $2, $3, $4, $5)",
        id,
        ACTOR,
        body.lead_id,
        name,
        body.contract_start
    )
    .execute(&mut *tx)
    .await;
    match inserted {
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => return Err(ApiError::Conflict),
        Err(sqlx::Error::Database(e)) if e.is_foreign_key_violation() => {
            return Err(ApiError::NotFound);
        }
        other => {
            other?;
        }
    }
    let attached = if let Some(lead_id) = body.lead_id {
        sqlx::query!("UPDATE app.scan_requests SET engagement_id = $1 WHERE lead_id = $2 AND engagement_id IS NULL", id, lead_id)
            .execute(&mut *tx)
            .await?
            .rows_affected()
    } else {
        0
    };
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
         VALUES ('staff', $1, 'engagement.created', 'engagement', $2, jsonb_build_object('lead_id', $3::uuid, 'scan_requests_attached', $4::bigint))",
        ACTOR,
        id,
        body.lead_id,
        i64::try_from(attached).unwrap_or(i64::MAX)
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(Created { id })))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EndEngagementBody {
    #[schema(value_type = String, format = Date)]
    contract_end: Date,
}

#[utoipa::path(post, path = "/staff/v1/engagements/{id}/end", tag = "staff", request_body = EndEngagementBody, security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn end_engagement(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<EndEngagementBody>,
) -> ApiResult<StatusCode> {
    let result = sqlx::query!(
        "UPDATE app.engagements SET contract_end = $2 WHERE id = $1",
        id,
        body.contract_end
    )
    .execute(&state.staff_db)
    .await;
    match result {
        Err(sqlx::Error::Database(e)) if e.is_check_violation() => {
            Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY))
        }
        Err(e) => Err(e.into()),
        Ok(r) if r.rows_affected() == 0 => Err(ApiError::NotFound),
        Ok(_) => {
            audit(
                &state.staff_db,
                "engagement.ended",
                "engagement",
                id,
                serde_json::json!({ "contract_end": body.contract_end.to_string() }),
            )
            .await?;
            Ok(StatusCode::NO_CONTENT)
        }
    }
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ScanRequest {
    id: Uuid,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    status: String,
    target_url: String,
    target_host: String,
    contact_email: String,
    engagement_id: Option<Uuid>,
}

#[utoipa::path(get, path = "/staff/v1/scan-requests", tag = "staff", params(StatusFilter), security(("staff" = [])),
    responses((status = 200, body = Vec<ScanRequest>)))]
pub async fn list_scan_requests(
    _: Staff,
    State(state): State<AppState>,
    Query(q): Query<StatusFilter>,
) -> ApiResult<Json<Vec<ScanRequest>>> {
    let rows = sqlx::query_as!(
        ScanRequest,
        "SELECT id, created_at, status, target_url, target_host, contact_email, engagement_id
         FROM app.scan_requests WHERE ($1::text IS NULL OR status = $1) ORDER BY created_at DESC LIMIT $2",
        q.status,
        q.limit.unwrap_or(50).clamp(1, 200)
    )
    .fetch_all(&state.staff_db)
    .await?;
    Ok(Json(rows))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct DecisionBody {
    /// approve or reject
    decision: String,
    engagement_id: Option<Uuid>,
}

/// The human approval gate: no page of a target site is loaded before this.
#[utoipa::path(post, path = "/staff/v1/scan-requests/{id}/decision", tag = "staff", request_body = DecisionBody, security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody), (status = 409, body = ErrorBody, description = "not pending approval")))]
pub async fn decide_scan_request(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<DecisionBody>,
) -> ApiResult<StatusCode> {
    let approve = match body.decision.as_str() {
        "approve" => true,
        "reject" => false,
        _ => return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY)),
    };
    let mut tx = state.staff_db.begin().await?;
    let current = sqlx::query_scalar!(
        "SELECT status FROM app.scan_requests WHERE id = $1 FOR UPDATE",
        id
    )
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(ApiError::NotFound)?;
    if current != "pending_approval" {
        return Err(ApiError::Conflict);
    }
    if approve {
        sqlx::query!(
            "UPDATE app.scan_requests SET status = 'queued', decided_by = $2, decided_at = now(),
                    engagement_id = coalesce($3, engagement_id) WHERE id = $1",
            id,
            ACTOR,
            body.engagement_id
        )
        .execute(&mut *tx)
        .await?;
        sqlx::query!(
            "INSERT INTO app.scan_jobs (id, scan_request_id) VALUES ($1, $2)",
            Uuid::now_v7(),
            id
        )
        .execute(&mut *tx)
        .await?;
    } else {
        sqlx::query!(
            "UPDATE app.scan_requests SET status = 'rejected', decided_by = $2, decided_at = now(), closed_at = now() WHERE id = $1",
            id,
            ACTOR
        )
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id)
         VALUES ('staff', $1, $2, 'scan_request', $3)",
        ACTOR,
        if approve {
            "scan_request.approved"
        } else {
            "scan_request.rejected"
        },
        id
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct QueuedFinding {
    id: Uuid,
    scan_request_id: Uuid,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    ai_likely: String,
    disclosure: String,
    confidence: i16,
    finding_sentence: String,
    greeting_redacted: String,
    name_detection: String,
}

/// Findings awaiting review. Greetings that look personal but could not be masked (name_detection =
/// needs_review) come first (docs/SECURITY.md §3).
#[utoipa::path(get, path = "/staff/v1/review-queue", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Vec<QueuedFinding>)))]
pub async fn review_queue(
    _: Staff,
    State(state): State<AppState>,
) -> ApiResult<Json<Vec<QueuedFinding>>> {
    let rows = sqlx::query_as!(
        QueuedFinding,
        "SELECT id, scan_request_id, created_at, ai_likely, disclosure, confidence, finding_sentence, greeting_redacted, name_detection
         FROM app.findings WHERE review_status IN ('pending_review', 'needs_changes')
         ORDER BY name_detection = 'needs_review' DESC, created_at LIMIT 200"
    )
    .fetch_all(&state.staff_db)
    .await?;
    Ok(Json(rows))
}

#[derive(Deserialize, utoipa::ToSchema)]
pub struct ReviewBody {
    /// approved, rejected or needs_changes
    status: String,
    note: Option<String>,
}

#[utoipa::path(post, path = "/staff/v1/findings/{id}/review", tag = "staff", request_body = ReviewBody, security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody), (status = 422, body = ErrorBody)))]
pub async fn review_finding(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<ReviewBody>,
) -> ApiResult<StatusCode> {
    if !matches!(
        body.status.as_str(),
        "approved" | "rejected" | "needs_changes"
    ) || body.note.as_ref().is_some_and(|n| n.chars().count() > 2000)
    {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    }
    let n = sqlx::query!(
        "UPDATE app.findings SET review_status = $2, reviewed_by = $3, reviewed_at = now(), reviewer_note = $4 WHERE id = $1",
        id,
        body.status,
        ACTOR,
        body.note
    )
    .execute(&state.staff_db)
    .await?
    .rows_affected();
    if n == 0 {
        return Err(ApiError::NotFound);
    }
    audit(
        &state.staff_db,
        "finding.reviewed",
        "finding",
        id,
        serde_json::json!({ "status": body.status }),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    id: Uuid,
    scan_request_id: Uuid,
    version: i32,
    /// draft, approved or released
    status: String,
    #[schema(value_type = Object)]
    content: serde_json::Value,
    /// Hex SHA-256 of the content. Approving and releasing require it, so staff act on exactly what they reviewed.
    content_sha256: Option<String>,
    review_note: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    approved_by: Option<String>,
    #[serde(with = "time::serde::rfc3339::option")]
    approved_at: Option<OffsetDateTime>,
    released_by: Option<String>,
    #[serde(with = "time::serde::rfc3339::option")]
    released_at: Option<OffsetDateTime>,
}

#[utoipa::path(get, path = "/staff/v1/reports/{id}", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Report), (status = 404, body = ErrorBody)))]
pub async fn get_report(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Report>> {
    let report = sqlx::query_as!(
        Report,
        r#"SELECT id, scan_request_id, version, status, content, encode(content_sha256, 'hex') AS content_sha256,
                  review_note, created_at, approved_by, approved_at, released_by, released_at
           FROM app.reports WHERE id = $1"#,
        id
    )
    .fetch_optional(&state.staff_db)
    .await?
    .ok_or(ApiError::NotFound)?;
    audit(
        &state.staff_db,
        "report.viewed",
        "report",
        id,
        serde_json::json!({}),
    )
    .await?;
    Ok(Json(report))
}

/// Maps the lifecycle functions' errors (SQLSTATE AE404/AE409/AE422) to API errors.
pub(crate) fn lifecycle_error(e: sqlx::Error) -> ApiError {
    match &e {
        sqlx::Error::Database(db) => match db.code().as_deref() {
            Some("AE404") => ApiError::NotFound,
            Some("AE409") => ApiError::Conflict,
            Some("AE422") => ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY),
            _ => ApiError::Database(e),
        },
        _ => ApiError::Database(e),
    }
}

fn parse_sha256(hex_digest: &str) -> ApiResult<Vec<u8>> {
    hex::decode(hex_digest)
        .ok()
        .filter(|b| b.len() == 32)
        .ok_or(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY))
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ReportVersion {
    id: Uuid,
    version: i32,
    status: String,
    content_sha256: Option<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    approved_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    released_at: Option<OffsetDateTime>,
}

#[utoipa::path(get, path = "/staff/v1/scan-requests/{id}/reports", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Vec<ReportVersion>)))]
pub async fn list_reports(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Vec<ReportVersion>>> {
    let rows = sqlx::query_as!(
        ReportVersion,
        r#"SELECT id, version, status, encode(content_sha256, 'hex') AS content_sha256, created_at, approved_at, released_at
           FROM app.reports WHERE scan_request_id = $1 ORDER BY version"#,
        id
    )
    .fetch_all(&state.staff_db)
    .await?;
    Ok(Json(rows))
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct BuiltReport {
    id: Uuid,
    version: i32,
    content_sha256: String,
    findings: i32,
}

/// Builds a new draft version from the request's **approved** findings. Refused (409) while any
/// finding still needs a review decision, and (422) when nothing is approved. Never sends anything.
#[utoipa::path(post, path = "/staff/v1/scan-requests/{id}/reports", tag = "staff", security(("staff" = [])),
    responses((status = 201, body = BuiltReport), (status = 404, body = ErrorBody),
              (status = 409, body = ErrorBody, description = "findings still pending review"),
              (status = 422, body = ErrorBody, description = "no approved findings")))]
pub async fn build_report(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<(StatusCode, Json<BuiltReport>)> {
    let row = sqlx::query!(
        r#"SELECT report_id AS "id!", report_version AS "version!", report_sha256 AS "sha!", finding_count AS "findings!"
           FROM app.build_report($1, $2)"#,
        id,
        ACTOR
    )
    .fetch_one(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok((
        StatusCode::CREATED,
        Json(BuiltReport {
            id: row.id,
            version: row.version,
            content_sha256: hex::encode(row.sha),
            findings: row.findings,
        }),
    ))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ApproveBody {
    /// The `contentSha256` of the report you reviewed.
    content_sha256: String,
    note: Option<String>,
}

/// Records that a person reviewed this exact draft. Approval does not release anything.
#[utoipa::path(post, path = "/staff/v1/reports/{id}/approve", tag = "staff", request_body = ApproveBody, security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody), (status = 409, body = ErrorBody, description = "not a draft"),
              (status = 422, body = ErrorBody, description = "hash mismatch")))]
pub async fn approve_report(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<ApproveBody>,
) -> ApiResult<StatusCode> {
    if body.note.as_ref().is_some_and(|n| n.chars().count() > 2000) {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    }
    let sha = parse_sha256(&body.content_sha256)?;
    sqlx::query!(
        "SELECT app.approve_report($1, $2, $3, $4)",
        id,
        ACTOR,
        sha,
        body.note
    )
    .execute(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReleaseBody {
    /// The `contentSha256` of the approved report.
    content_sha256: String,
    /// Must be exactly `RELEASE <report id>`.
    confirm: String,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Released {
    /// Always "released".
    status: &'static str,
    #[serde(with = "time::serde::rfc3339")]
    released_at: OffsetDateTime,
}

/// Releases an approved report: a separate, explicitly confirmed staff action (the body must repeat
/// the content hash and the phrase `RELEASE <report id>`). Audited. Nothing calls this automatically;
/// delivering the report to the client remains a manual step.
#[utoipa::path(post, path = "/staff/v1/reports/{id}/release", tag = "staff", request_body = ReleaseBody, security(("staff" = [])),
    responses((status = 200, body = Released), (status = 404, body = ErrorBody),
              (status = 409, body = ErrorBody, description = "not approved, or another version already released"),
              (status = 422, body = ErrorBody, description = "confirmation missing or hash mismatch")))]
pub async fn release_report(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    ApiJson(body): ApiJson<ReleaseBody>,
) -> ApiResult<Json<Released>> {
    let sha = parse_sha256(&body.content_sha256)?;
    let released_at = sqlx::query_scalar!(
        r#"SELECT app.release_report($1, $2, $3, $4) AS "released_at!""#,
        id,
        ACTOR,
        sha,
        body.confirm
    )
    .fetch_one(&state.staff_db)
    .await
    .map_err(lifecycle_error)?;
    Ok(Json(Released {
        status: "released",
        released_at,
    }))
}

/// Runs the retention purge now (it also runs daily). Returns the per-table counts.
#[utoipa::path(post, path = "/staff/v1/retention/run", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Object)))]
pub async fn run_retention(
    _: Staff,
    State(state): State<AppState>,
) -> ApiResult<Json<serde_json::Value>> {
    Ok(Json(crate::jobs::purge(&state.maintenance_db).await?))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EngineCredentialBody {
    label: String,
    /// PASERK public key: "k4.public." followed by the base64url Ed25519 key (`actevidence-engine keygen`).
    public_key: String,
    /// Days until the credential expires; 1 to 90 (default 90).
    valid_days: Option<i64>,
    /// Subset of jobs:claim, jobs:heartbeat, jobs:complete, jobs:fail (default: all four).
    scopes: Option<Vec<String>>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EngineCredentialCreated {
    id: Uuid,
    #[serde(with = "time::serde::rfc3339")]
    not_after: OffsetDateTime,
}

/// Registers an engine public key. Only the public key is ever sent; the private key stays on the
/// engine machine.
#[utoipa::path(post, path = "/staff/v1/engine-credentials", tag = "staff", request_body = EngineCredentialBody,
    security(("staff" = [])),
    responses((status = 201, body = EngineCredentialCreated), (status = 409, body = ErrorBody, description = "key already registered"),
              (status = 422, body = ErrorBody)))]
pub async fn register_engine_credential(
    _: Staff,
    State(state): State<AppState>,
    ApiJson(body): ApiJson<EngineCredentialBody>,
) -> ApiResult<(StatusCode, Json<EngineCredentialCreated>)> {
    let label = body.label.trim();
    let days = body.valid_days.unwrap_or(90);
    let scopes: Vec<String> = body.scopes.unwrap_or_else(|| {
        crate::engine_auth::Scope::ALL
            .iter()
            .map(|s| (*s).to_owned())
            .collect()
    });
    let key = crate::engine_auth::parse_public_key(body.public_key.trim());
    let (Some(key), true, true, true) = (
        key,
        !label.is_empty() && label.chars().count() <= 100,
        (1..=90).contains(&days),
        !scopes.is_empty()
            && scopes
                .iter()
                .all(|s| crate::engine_auth::Scope::ALL.contains(&s.as_str())),
    ) else {
        return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
    };
    let id = Uuid::now_v7();
    let mut tx = state.staff_db.begin().await?;
    let not_after = sqlx::query_scalar!(
        "INSERT INTO app.engine_credentials (id, created_by, label, public_key, scopes, not_after)
         VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6)) RETURNING not_after",
        id,
        ACTOR,
        label,
        key.as_slice(),
        &scopes,
        i32::try_from(days).unwrap_or(90)
    )
    .fetch_one(&mut *tx)
    .await;
    let not_after = match not_after {
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => return Err(ApiError::Conflict),
        other => other?,
    };
    sqlx::query!(
        "INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
         VALUES ('staff', $1, 'engine_credential.registered', 'engine_credential', $2, jsonb_build_object('scopes', $3::text[]))",
        ACTOR,
        id,
        &scopes
    )
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(EngineCredentialCreated { id, not_after }),
    ))
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EngineCredential {
    id: Uuid,
    label: String,
    scopes: Vec<String>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    not_after: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339::option")]
    revoked_at: Option<OffsetDateTime>,
    #[serde(with = "time::serde::rfc3339::option")]
    last_used_at: Option<OffsetDateTime>,
}

#[utoipa::path(get, path = "/staff/v1/engine-credentials", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Vec<EngineCredential>)))]
pub async fn list_engine_credentials(
    _: Staff,
    State(state): State<AppState>,
) -> ApiResult<Json<Vec<EngineCredential>>> {
    let rows = sqlx::query_as!(
        EngineCredential,
        "SELECT id, label, scopes, created_at, not_after, revoked_at, last_used_at
         FROM app.engine_credentials ORDER BY created_at DESC LIMIT 200"
    )
    .fetch_all(&state.staff_db)
    .await?;
    Ok(Json(rows))
}

/// Revokes an engine credential. It takes effect on the engine's next request.
#[utoipa::path(post, path = "/staff/v1/engine-credentials/{id}/revoke", tag = "staff", security(("staff" = [])),
    responses((status = 204), (status = 404, body = ErrorBody)))]
pub async fn revoke_engine_credential(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let n = sqlx::query!(
        "UPDATE app.engine_credentials SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL",
        id
    )
    .execute(&state.staff_db)
    .await?
    .rows_affected();
    if n == 0 {
        return Err(ApiError::NotFound);
    }
    audit(
        &state.staff_db,
        "engine_credential.revoked",
        "engine_credential",
        id,
        serde_json::json!({}),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceItem {
    id: Uuid,
    /// screenshot, page_url or signals
    kind: String,
    /// Hex SHA-256 of the stored content (screenshots) or metadata.
    sha256: String,
    content_type: Option<String>,
    /// Size of the stored screenshot in bytes (0 for metadata evidence).
    size: i32,
    masked: bool,
    /// Masked signals (staff names already replaced by [name]); empty for screenshots.
    #[schema(value_type = Object)]
    metadata: serde_json::Value,
    /// The finding it belongs to, or null for job-level evidence (e.g. robots.txt).
    finding_id: Option<Uuid>,
    #[serde(with = "time::serde::rfc3339")]
    created_at: OffsetDateTime,
}

/// Evidence for a finding, and the job-level evidence of the same scan. Screenshot bytes are fetched
/// separately. Every call is written to the audit log.
#[utoipa::path(get, path = "/staff/v1/findings/{id}/evidence", tag = "staff", security(("staff" = [])),
    responses((status = 200, body = Vec<EvidenceItem>), (status = 404, body = ErrorBody)))]
pub async fn list_evidence(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Vec<EvidenceItem>>> {
    let job = sqlx::query_scalar!("SELECT scan_job_id FROM app.findings WHERE id = $1", id)
        .fetch_optional(&state.staff_db)
        .await?
        .ok_or(ApiError::NotFound)?;
    let rows = sqlx::query!(
        r#"SELECT id, kind, sha256, content_type, coalesce(octet_length(content), 0) AS "size!", masked, metadata,
                  finding_id, created_at
           FROM app.evidence
           WHERE finding_id = $1 OR (finding_id IS NULL AND scan_job_id = $2)
           ORDER BY created_at, id"#,
        id,
        job
    )
    .fetch_all(&state.staff_db)
    .await?;
    audit(
        &state.staff_db,
        "evidence.listed",
        "finding",
        id,
        serde_json::json!({ "items": rows.len() }),
    )
    .await?;
    Ok(Json(
        rows.into_iter()
            .map(|r| EvidenceItem {
                id: r.id,
                sha256: hex::encode(&r.sha256),
                metadata: if r.kind == "screenshot" {
                    serde_json::json!({})
                } else {
                    r.metadata
                },
                kind: r.kind,
                content_type: r.content_type,
                size: r.size,
                masked: r.masked,
                finding_id: r.finding_id,
                created_at: r.created_at,
            })
            .collect(),
    ))
}

/// The bytes of one masked screenshot (image/png). Only masked screenshots are ever served, and only if
/// their content still matches the stored SHA-256. Every view is written to the audit log.
#[utoipa::path(get, path = "/staff/v1/evidence/{id}/content", tag = "staff", security(("staff" = [])),
    responses((status = 200, content_type = "image/png", body = Vec<u8>),
              (status = 404, body = ErrorBody, description = "Unknown, not a screenshot, or not masked")))]
pub async fn evidence_content(
    _: Staff,
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> ApiResult<Response> {
    let row = sqlx::query!(
        r#"SELECT finding_id, sha256, content AS "content!" FROM app.evidence
           WHERE id = $1 AND kind = 'screenshot' AND masked AND content IS NOT NULL AND content_type = 'image/png'"#,
        id
    )
    .fetch_optional(&state.staff_db)
    .await?
    .ok_or(ApiError::NotFound)?;
    if crypto::sha256(&row.content).as_slice() != row.sha256.as_slice() {
        tracing::error!(event = "evidence.hash_mismatch", evidence_id = %id, "stored evidence does not match its hash");
        return Err(ApiError::Internal(anyhow::anyhow!(
            "evidence hash mismatch"
        )));
    }
    audit(
        &state.staff_db,
        "evidence.viewed",
        "evidence",
        id,
        serde_json::json!({ "finding_id": row.finding_id }),
    )
    .await?;
    let mut response = row.content.into_response();
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("image/png"));
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("inline; filename=\"evidence.png\""),
    );
    Ok(response)
}
