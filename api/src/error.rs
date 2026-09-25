//! API errors map to short, generic JSON bodies. Details go to logs (without personal data).

use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;

use crate::validation::Errors;

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("rejected")]
    Rejected(StatusCode),
    #[error("invalid input")]
    Invalid(Errors),
    #[error("rate limited")]
    RateLimited,
    #[error("too fast")]
    TooFast,
    #[error("verification failed")]
    VerificationFailed,
    #[error("unauthorized")]
    Unauthorized,
    #[error("not found")]
    NotFound,
    #[error("conflict")]
    Conflict,
    #[error("upstream unavailable")]
    Unavailable,
    /// The assistant is switched off (kill switch).
    #[error("disabled")]
    Disabled,
    /// The assistant's daily spend cap is reached.
    #[error("cap reached")]
    CapReached,
    /// This conversation has used all its messages.
    #[error("conversation limit")]
    ConversationLimit,
    #[error("database error: {0}")]
    Database(#[from] sqlx::Error),
    #[error("internal error: {0}")]
    Internal(#[from] anyhow::Error),
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct ErrorBody {
    /// One of: rejected, invalid, rate_limited, too_fast, verification_failed, unauthorized, not_found,
    /// conflict, unavailable, disabled, cap_reached, conversation_limit, error.
    pub status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    #[schema(value_type = Option<Object>)]
    pub errors: Option<Errors>,
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (code, status, errors) = match self {
            ApiError::Rejected(code) => (code, "rejected", None),
            ApiError::Invalid(errors) => {
                (StatusCode::UNPROCESSABLE_ENTITY, "invalid", Some(errors))
            }
            ApiError::RateLimited => (StatusCode::TOO_MANY_REQUESTS, "rate_limited", None),
            ApiError::TooFast => (StatusCode::BAD_REQUEST, "too_fast", None),
            ApiError::VerificationFailed => (StatusCode::FORBIDDEN, "verification_failed", None),
            ApiError::Unauthorized => (StatusCode::UNAUTHORIZED, "unauthorized", None),
            ApiError::NotFound => (StatusCode::NOT_FOUND, "not_found", None),
            ApiError::Conflict => (StatusCode::CONFLICT, "conflict", None),
            ApiError::Unavailable => (StatusCode::SERVICE_UNAVAILABLE, "unavailable", None),
            ApiError::Disabled => (StatusCode::SERVICE_UNAVAILABLE, "disabled", None),
            ApiError::CapReached => (StatusCode::SERVICE_UNAVAILABLE, "cap_reached", None),
            ApiError::ConversationLimit => {
                (StatusCode::TOO_MANY_REQUESTS, "conversation_limit", None)
            }
            ApiError::Database(e) => {
                tracing::error!(error.kind = "database", error = %sanitize(&e.to_string()), "request failed");
                (StatusCode::INTERNAL_SERVER_ERROR, "error", None)
            }
            ApiError::Internal(e) => {
                tracing::error!(error.kind = "internal", error = %sanitize(&e.to_string()), "request failed");
                (StatusCode::INTERNAL_SERVER_ERROR, "error", None)
            }
        };
        let mut response = (code, Json(ErrorBody { status, errors })).into_response();
        if code == StatusCode::TOO_MANY_REQUESTS {
            response
                .headers_mut()
                .insert("retry-after", axum::http::HeaderValue::from_static("60"));
        }
        response
    }
}

/// Database errors can echo values (e.g. in constraint messages). Keep only the first line, bounded.
fn sanitize(message: &str) -> String {
    message
        .lines()
        .next()
        .unwrap_or_default()
        .chars()
        .take(200)
        .collect()
}

pub type ApiResult<T> = Result<T, ApiError>;
