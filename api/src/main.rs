use std::{net::SocketAddr, sync::Arc, time::Duration};

use actevidence_api::{config::Config, jobs, openapi, public_app, staff_app, state::AppState};
use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use sqlx::postgres::PgPoolOptions;
use tracing_subscriber::EnvFilter;
use utoipa::OpenApi;

#[derive(Parser)]
#[command(name = "actevidence-api", version, about = "ActEvidence API")]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Run both listeners and background jobs (default).
    Serve,
    /// Apply database migrations using DATABASE_URL_MIGRATOR (or _FILE).
    Migrate,
    /// Run the retention purge once and print the summary.
    Purge,
    /// Write the OpenAPI documents (public and staff) to a directory.
    Openapi {
        #[arg(long, default_value = "openapi")]
        out: std::path::PathBuf,
    },
    /// Read a staff token from stdin and print the SHA-256 to configure as STAFF_TOKEN_SHA256.
    HashStaffToken,
    /// Run the Stellar anchor worker (testnet only; docs/VERIFIED.md). It never holds a key: it asks the
    /// anchor signer on ANCHOR_SIGNER_SOCKET.
    AnchorWorker,
    /// Health probe for container healthchecks (the runtime image has no shell or curl).
    Probe {
        #[arg(long, default_value = "http://127.0.0.1:8080/readyz")]
        url: String,
    },
}

async fn pool(url: &str, max: u32) -> Result<sqlx::PgPool> {
    PgPoolOptions::new()
        .max_connections(max)
        .acquire_timeout(Duration::from_secs(5))
        .connect(url)
        .await
        .context("connecting to PostgreSQL")
}

fn secret_from_env(name: &str) -> Result<String> {
    if let Ok(v) = std::env::var(name) {
        return Ok(v);
    }
    let path = std::env::var(format!("{name}_FILE"))
        .with_context(|| format!("{name} or {name}_FILE is required"))?;
    Ok(std::fs::read_to_string(path)?.trim().to_owned())
}

async fn shutdown() {
    let ctrl_c = tokio::signal::ctrl_c();
    #[cfg(unix)]
    let term = async {
        if let Ok(mut s) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            s.recv().await;
        }
    };
    #[cfg(not(unix))]
    let term = std::future::pending::<()>();
    tokio::select! { _ = ctrl_c => {}, _ = term => {} }
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .json()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_current_span(true)
        .init();

    match Cli::parse().command.unwrap_or(Command::Serve) {
        Command::Openapi { out } => {
            std::fs::create_dir_all(&out)?;
            std::fs::write(
                out.join("public.json"),
                openapi::PublicApi::openapi().to_pretty_json()? + "\n",
            )?;
            std::fs::write(
                out.join("staff.json"),
                openapi::StaffApi::openapi().to_pretty_json()? + "\n",
            )?;
            Ok(())
        }
        Command::HashStaffToken => {
            let mut token = String::new();
            std::io::stdin().read_line(&mut token)?;
            let token = token.trim();
            anyhow::ensure!(token.len() >= 32, "use a token of at least 32 characters");
            println!(
                "{}",
                hex::encode(actevidence_api::crypto::sha256(token.as_bytes()))
            );
            Ok(())
        }
        Command::Probe { url } => {
            let ok = reqwest::Client::builder()
                .timeout(Duration::from_secs(3))
                .build()?
                .get(url)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success());
            std::process::exit(if ok { 0 } else { 1 });
        }
        Command::Migrate => {
            let db = pool(&secret_from_env("DATABASE_URL_MIGRATOR")?, 1).await?;
            sqlx::migrate!("../db/migrations").run(&db).await?;
            tracing::info!(event = "migrations.applied", "migrations applied");
            Ok(())
        }
        Command::Purge => {
            let cfg = Config::from_env()?;
            let summary = jobs::purge(&pool(&cfg.database_url_maintenance, 1).await?).await?;
            println!("{summary}");
            Ok(())
        }
        Command::Serve => serve(Config::from_env()?).await,
        Command::AnchorWorker => anchor_worker().await,
    }
}

/// `<hostname>:<pid>`, restricted to the characters the queue accepts for a worker id.
fn worker_id() -> String {
    let host = std::fs::read_to_string("/etc/hostname")
        .ok()
        .or_else(|| std::env::var("HOSTNAME").ok())
        .unwrap_or_else(|| "worker".into());
    let host: String = host
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .take(60)
        .collect();
    format!(
        "{}:{}",
        if host.is_empty() { "worker" } else { &host },
        std::process::id()
    )
}

async fn anchor_worker() -> Result<()> {
    let lookup = |name: &str| {
        if name == "DATABASE_URL_ANCHOR_WORKER" {
            secret_from_env(name).ok()
        } else {
            std::env::var(name).ok()
        }
    };
    let settings = actevidence_api::anchor::config::from_lookup(&lookup, worker_id())
        .map_err(anyhow::Error::msg)?;
    let http = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()?;
    let rpc = actevidence_api::chain::rpc::Rpc::new(http, settings.rpc_url.clone());
    let served = rpc
        .network_passphrase()
        .await
        .context("reading the RPC node's network")?;
    anyhow::ensure!(
        served == settings.worker.network.passphrase(),
        "the RPC node serves another network than STELLAR_NETWORK_PASSPHRASE"
    );
    let db = pool(&settings.database_url, 2).await?;
    tracing::info!(
        event = "anchor_worker.ready",
        worker = %settings.worker.worker_id,
        issuer = %settings.worker.issuer,
        signer = %settings.worker.signer_public,
        network = "testnet",
        "anchor worker started"
    );
    let worker = actevidence_api::anchor::worker::Worker::new(db, rpc, settings.worker);
    worker.run(settings.idle, shutdown()).await;
    Ok(())
}

async fn serve(cfg: Config) -> Result<()> {
    let cfg = Arc::new(cfg);
    let state = AppState {
        public_db: pool(&cfg.database_url_public, 10).await?,
        staff_db: pool(&cfg.database_url_staff, 3).await?,
        maintenance_db: pool(&cfg.database_url_maintenance, 2).await?,
        engine_db: pool(&cfg.database_url_engine, 4).await?,
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()?,
        resolver: actevidence_api::ssrf::Resolver::System,
        cfg: cfg.clone(),
    };
    tokio::spawn(jobs::retention_loop(
        state.maintenance_db.clone(),
        cfg.retention_interval,
    ));
    tokio::spawn(jobs::outbox_loop(state.maintenance_db.clone(), cfg.clone()));

    let public = tokio::net::TcpListener::bind(cfg.public_bind).await?;
    let staff = tokio::net::TcpListener::bind(cfg.staff_bind).await?;
    tracing::info!(public = %cfg.public_bind, staff = %cfg.staff_bind, env = ?cfg.env, "listening");
    let public_srv = axum::serve(
        public,
        public_app(state.clone()).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown());
    let staff_srv = axum::serve(
        staff,
        staff_app(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown());
    tokio::try_join!(public_srv, staff_srv)?;
    Ok(())
}
