//! ActEvidence API. Two listeners: the public one (behind Cloudflare Tunnel) and the staff one
//! (tailnet only). Each uses its own database role; see docs/ARCHITECTURE.md.

pub mod anchor;
pub mod chain;
pub mod client_ip;
pub mod config;
pub mod crypto;
pub mod engine_auth;
pub mod error;
pub mod http;
pub mod jobs;
pub mod openapi;
pub mod routes;
pub mod ssrf;
pub mod state;
pub mod turnstile;
pub mod validation;
pub mod verified;

use std::time::Duration;

use axum::{
    Router,
    extract::{DefaultBodyLimit, MatchedPath, Request},
    http::{HeaderName, HeaderValue, Method, StatusCode, header},
};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    limit::RequestBodyLimitLayer,
    request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer},
    sensitive_headers::SetSensitiveRequestHeadersLayer,
    timeout::TimeoutLayer,
    trace::TraceLayer,
};

use axum::response::IntoResponse;

use crate::state::AppState;

pub const MAX_BODY_BYTES: usize = 16 * 1024;

/// The 16 KB body limit for a router. The engine's completion route sets its own (larger) limit.
fn limited(router: Router<AppState>) -> Router<AppState> {
    router
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(RequestBodyLimitLayer::new(MAX_BODY_BYTES))
}

fn common(router: Router<AppState>, state: AppState) -> Router {
    let x_request_id = HeaderName::from_static("x-request-id");
    let mut app = router
        .with_state(state)
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(15),
        ));
    for layer in http::security_headers() {
        app = app.layer(layer);
    }
    app.layer(PropagateRequestIdLayer::new(x_request_id.clone()))
        // Logs the route template (never the raw URI, which can contain status tokens), status and latency.
        .layer(TraceLayer::new_for_http().make_span_with(|req: &Request| {
            let route = req
                .extensions()
                .get::<MatchedPath>()
                .map(MatchedPath::as_str)
                .unwrap_or("unmatched");
            let id = req
                .headers()
                .get("x-request-id")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("");
            tracing::info_span!("request", method = %req.method(), route, request_id = id)
        }))
        .layer(SetRequestIdLayer::new(x_request_id, MakeRequestUuid))
        .layer(SetSensitiveRequestHeadersLayer::new([
            header::AUTHORIZATION,
            header::COOKIE,
            HeaderName::from_static("x-csrf-token"),
        ]))
}

/// Public listener: strict CORS for our own origins only. The engine routes live here too (they are
/// reached through the tunnel), with their own token authentication and body limits.
pub fn public_app(state: AppState) -> Router {
    let origins: Vec<HeaderValue> = state
        .cfg
        .allowed_origins
        .iter()
        .filter_map(|o| o.parse().ok())
        .collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST])
        .allow_headers([
            header::CONTENT_TYPE,
            HeaderName::from_static("x-csrf-token"),
        ])
        .max_age(Duration::from_secs(600));
    let routes = limited(routes::public::router())
        .merge(limited(routes::verified::public_router()))
        .merge(routes::engine::router());
    common(routes, state).layer(cors)
}

/// Staff listener: no CORS at all (not for browsers on other origins). It is reached over the tailnet
/// only; a request that came through Cloudflare (it carries Cloudflare's headers) is answered 404, so a
/// tunnel ingress pointed at this listener by mistake exposes nothing.
pub fn staff_app(state: AppState) -> Router {
    // The PDF upload has its own body limit; every other staff route keeps the 16 KB limit.
    let upload = routes::verified::upload_router()
        .layer(DefaultBodyLimit::max(routes::verified::MAX_PDF_BYTES))
        .layer(RequestBodyLimitLayer::new(routes::verified::MAX_PDF_BYTES));
    let staff = limited(routes::staff::router())
        .merge(limited(routes::verified::staff_router()))
        .merge(upload);
    common(staff, state).layer(axum::middleware::from_fn(refuse_cloudflare))
}

async fn refuse_cloudflare(req: Request, next: axum::middleware::Next) -> axum::response::Response {
    let via_cloudflare = ["cf-ray", "cf-connecting-ip", "cf-visitor", "cdn-loop"]
        .iter()
        .any(|h| req.headers().contains_key(*h));
    if via_cloudflare {
        tracing::warn!(
            event = "staff.via_cloudflare",
            "staff listener reached through Cloudflare; refused"
        );
        return StatusCode::NOT_FOUND.into_response();
    }
    next.run(req).await
}
