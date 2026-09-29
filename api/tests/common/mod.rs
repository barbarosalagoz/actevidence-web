//! Test harness: a fresh migrated database per test (sqlx::test), and pools that `SET ROLE` to the
//! real application roles, so every test runs with production privileges, not as a superuser.
#![allow(dead_code, clippy::unwrap_used, clippy::expect_used)]

use std::{collections::HashMap, net::SocketAddr, sync::Arc, time::Duration};

use actevidence_api::{
    config::{AppEnv, Config, TurnstileMode},
    crypto, public_app,
    ssrf::Resolver,
    staff_app,
    state::AppState,
};
use axum::{
    Router,
    body::Body,
    extract::connect_info::MockConnectInfo,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use tower::ServiceExt;

pub const ORIGIN: &str = "https://actevidence.tech";
pub const STAFF_TOKEN: &str = "test-staff-token-with-at-least-32-characters";
/// Random per test binary: no key material in the source.
pub static SIGNING_KEY: std::sync::LazyLock<[u8; 32]> = std::sync::LazyLock::new(rand::random);
pub const ENGINE_AUDIENCE: &str = "api.actevidence.tech";

/// Role pools use their own options rather than sqlx::test's, whose shared parent pool caps all
/// tests in a binary at 20 connections in total.
pub async fn role_pool(
    _pool_opts: &PgPoolOptions,
    conn_opts: &PgConnectOptions,
    role: &'static str,
) -> PgPool {
    let set_role: &'static str = match role {
        "ae_api_public" => "SET ROLE ae_api_public",
        "ae_api_staff" => "SET ROLE ae_api_staff",
        "ae_maintenance" => "SET ROLE ae_maintenance",
        "ae_api_engine" => "SET ROLE ae_api_engine",
        "ae_anchor_worker" => "SET ROLE ae_anchor_worker",
        other => panic!("unknown role {other}"),
    };
    PgPoolOptions::new()
        .max_connections(2)
        .after_connect(move |conn, _| {
            Box::pin(async move {
                sqlx::query(set_role).execute(&mut *conn).await?;
                sqlx::query("SET search_path = app")
                    .execute(&mut *conn)
                    .await?;
                Ok(())
            })
        })
        .connect_with(conn_opts.clone())
        .await
        .expect("role pool")
}

pub fn config(turnstile: TurnstileMode) -> Config {
    Config {
        env: AppEnv::Test,
        public_bind: "127.0.0.1:0".parse().unwrap(),
        staff_bind: "127.0.0.1:0".parse().unwrap(),
        allowed_origins: vec![ORIGIN.into()],
        turnstile_hostnames: vec!["actevidence.tech".into()],
        trust_cf_connecting_ip: true,
        database_url_public: String::new(),
        database_url_staff: String::new(),
        database_url_maintenance: String::new(),
        database_url_engine: String::new(),
        engine_audience: ENGINE_AUDIENCE.into(),
        form_signing_key: SIGNING_KEY.to_vec(),
        ip_hash_key: rand::random::<[u8; 32]>().to_vec(),
        staff_token_sha256: crypto::sha256(STAFF_TOKEN.as_bytes()),
        turnstile,
        smtp_url: None,
        notify_from: "ActEvidence <forms@actevidence.tech>".into(),
        notify_to: Some("staff@example.com".into()),
        staff_queue_url: "http://staff.tailnet/queue".into(),
        retention_interval: Duration::from_secs(3600),
        outbox_interval: Duration::from_secs(3600),
        verified: Some(actevidence_api::config::VerifiedConfig {
            network: "testnet".into(),
            issuer: actevidence_stellar::Keypair::from_seed(&[1; 32]).public(),
            max_attempts: 3,
            pdf_max_bytes: 64 * 1024,
            verify_base_url: "https://actevidence.tech/verify/".into(),
        }),
    }
}

pub struct TestApp {
    pub public: Router,
    pub staff: Router,
    pub state: AppState,
    /// Superuser pool for assertions and fixtures only.
    pub admin: PgPool,
}

pub async fn app(
    pool_opts: PgPoolOptions,
    conn_opts: PgConnectOptions,
    turnstile: TurnstileMode,
) -> TestApp {
    app_with(pool_opts, conn_opts, turnstile, |_| {}).await
}

/// `app` with the configuration adjusted by `adjust`.
pub async fn app_with(
    pool_opts: PgPoolOptions,
    conn_opts: PgConnectOptions,
    turnstile: TurnstileMode,
    adjust: impl FnOnce(&mut Config),
) -> TestApp {
    let mut cfg = config(turnstile);
    adjust(&mut cfg);
    let resolver = Resolver::Static(Arc::new(HashMap::from([
        (
            "example.com".to_owned(),
            vec!["93.184.216.34".parse().unwrap()],
        ),
        (
            "internal.example".to_owned(),
            vec!["10.0.0.7".parse().unwrap()],
        ),
    ])));
    let state = AppState {
        cfg: Arc::new(cfg),
        public_db: role_pool(&pool_opts, &conn_opts, "ae_api_public").await,
        staff_db: role_pool(&pool_opts, &conn_opts, "ae_api_staff").await,
        maintenance_db: role_pool(&pool_opts, &conn_opts, "ae_maintenance").await,
        engine_db: role_pool(&pool_opts, &conn_opts, "ae_api_engine").await,
        http: reqwest::Client::new(),
        resolver,
    };
    let peer: SocketAddr = "10.9.9.9:4000".parse().unwrap();
    TestApp {
        public: public_app(state.clone()).layer(MockConnectInfo(peer)),
        staff: staff_app(state.clone()).layer(MockConnectInfo(peer)),
        admin: pool_opts
            .max_connections(2)
            .connect_with(conn_opts)
            .await
            .unwrap(),
        state,
    }
}

pub struct Response {
    pub status: StatusCode,
    pub headers: axum::http::HeaderMap,
    pub body: Value,
}

pub async fn send(router: &Router, req: Request<Body>) -> Response {
    let res = router.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let headers = res.headers().clone();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    Response {
        status,
        headers,
        body,
    }
}

/// A form session issued 10 seconds ago (past the minimum dwell time).
pub fn aged_session() -> crypto::FormSession {
    let now = u64::try_from(time::OffsetDateTime::now_utc().unix_timestamp() * 1000).unwrap();
    crypto::issue_form_session(&*SIGNING_KEY, now - 10_000)
}

pub fn review_body(session: &crypto::FormSession) -> Value {
    json!({
        "topic": "review",
        "name": "Ada Lovelace",
        "email": "ada@example.com",
        "company": "Example Ltd",
        "website": "example.com",
        "system": "Help-centre chat assistant",
        "touchpoint": "Website chat",
        "markets": "EU",
        "message": "Please review the first-message disclosure.",
        "consent": true,
        "fax": "",
        "dwellToken": session.dwell_token,
        "turnstileToken": "test-turnstile-token-xyz",
    })
}

pub fn post_json(path: &str, body: &Value, csrf: &str, client_ip: &str) -> Request<Body> {
    Request::post(path)
        .header("content-type", "application/json")
        .header("origin", ORIGIN)
        .header("x-csrf-token", csrf)
        .header("cf-connecting-ip", client_ip)
        .body(Body::from(body.to_string()))
        .unwrap()
}

pub fn staff_req(method: &str, path: &str, body: Option<Value>) -> Request<Body> {
    let builder = Request::builder()
        .method(method)
        .uri(path)
        .header("authorization", format!("Bearer {STAFF_TOKEN}"))
        .header("content-type", "application/json");
    builder
        .body(
            body.map(|b| Body::from(b.to_string()))
                .unwrap_or_else(Body::empty),
        )
        .unwrap()
}

/// Sends a request and returns the raw body (for binary responses such as a PDF).
pub async fn send_bytes(
    router: &Router,
    req: Request<Body>,
) -> (StatusCode, axum::http::HeaderMap, Vec<u8>) {
    let res = router.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let headers = res.headers().clone();
    let bytes = res.into_body().collect().await.unwrap().to_bytes().to_vec();
    (status, headers, bytes)
}
