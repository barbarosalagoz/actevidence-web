//! Lead notifications over SMTP: the password never appears in logs, stored errors or the config's
//! debug output, even when the server echoes the authentication exchange in its error reply.
#![allow(clippy::unwrap_used, clippy::expect_used)]
mod common;

use std::sync::{Arc, Mutex};

use actevidence_api::{
    config::{Secret, SmtpConfig, SmtpTls, TurnstileMode},
    jobs,
};
use base64::{Engine, engine::general_purpose::STANDARD as B64};
use common::*;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    net::TcpListener,
};
use uuid::Uuid;

const USER: &str = "notifications@actevidence.tech";
const PASSWORD: &str = "app-specific-Pa55word-that-must-never-leak";

/// A hostile SMTP server: advertises AUTH, then rejects it and echoes the client's AUTH line (which
/// carries the password in base64) back in the error reply.
async fn echoing_smtp_server() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        loop {
            let Ok((socket, _)) = listener.accept().await else {
                return;
            };
            tokio::spawn(async move {
                let (read, mut write) = socket.into_split();
                let mut lines = BufReader::new(read).lines();
                write.write_all(b"220 fake ESMTP\r\n").await.ok();
                while let Ok(Some(line)) = lines.next_line().await {
                    let reply = if line.starts_with("EHLO") {
                        "250-fake\r\n250 AUTH PLAIN LOGIN\r\n".to_owned()
                    } else if line.starts_with("AUTH") {
                        format!("535 5.7.8 Authentication failed: {line} {PASSWORD}\r\n")
                    } else if line.starts_with("QUIT") {
                        "221 bye\r\n".to_owned()
                    } else {
                        "500 unexpected\r\n".to_owned()
                    };
                    if write.write_all(reply.as_bytes()).await.is_err() {
                        return;
                    }
                }
            });
        }
    });
    port
}

#[derive(Clone, Default)]
struct Captured(Arc<Mutex<Vec<u8>>>);

impl std::io::Write for Captured {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

fn smtp(port: u16) -> SmtpConfig {
    SmtpConfig {
        host: "127.0.0.1".into(),
        port,
        tls: SmtpTls::None,
        credentials: Some((USER.into(), Secret::new(PASSWORD))),
    }
}

fn leaks(text: &str) -> Vec<&'static str> {
    let plain = B64.encode(format!("\0{USER}\0{PASSWORD}"));
    let login = B64.encode(PASSWORD);
    let mut found = vec![];
    if text.contains(PASSWORD) {
        found.push("plain password");
    }
    if text.contains(&plain) {
        found.push("AUTH PLAIN");
    }
    if text.contains(&login) {
        found.push("AUTH LOGIN");
    }
    found
}

#[sqlx::test(migrations = "../db/migrations")]
async fn smtp_password_never_reaches_logs_or_stored_errors(
    opts: PgPoolOptions,
    conn: PgConnectOptions,
) {
    let t = app(opts, conn, TurnstileMode::Disabled).await;
    let port = echoing_smtp_server().await;
    let mut cfg = config(TurnstileMode::Disabled);
    cfg.smtp = Some(smtp(port));
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO app.notifications (id, kind, entity_id) VALUES ($1, 'lead_received', $2)",
    )
    .bind(id)
    .bind(Uuid::now_v7())
    .execute(&t.admin)
    .await
    .unwrap();

    let logs = Captured::default();
    let subscriber = tracing_subscriber::fmt()
        .json()
        .with_max_level(tracing::Level::TRACE)
        .with_writer({
            let logs = logs.clone();
            move || logs.clone()
        })
        .finish();
    let _guard = tracing::subscriber::set_default(subscriber);

    let mailer = jobs::mailer(cfg.smtp.as_ref().unwrap()).unwrap();
    let sent = jobs::send_pending(&t.state.maintenance_db, &cfg, &mailer)
        .await
        .unwrap();
    assert_eq!(sent, 0, "the server rejects authentication");

    let stored: Option<String> =
        sqlx::query_scalar("SELECT last_error FROM app.notifications WHERE id = $1")
            .bind(id)
            .fetch_one(&t.admin)
            .await
            .unwrap();
    let stored = stored.expect("the failure is recorded");
    assert!(
        stored.contains("[redacted]"),
        "the server did echo the credentials: {stored}"
    );
    assert_eq!(leaks(&stored), Vec::<&str>::new(), "stored error: {stored}");

    let logged = String::from_utf8(logs.0.lock().unwrap().clone()).unwrap();
    assert!(logged.contains("notification.failed"), "logs: {logged}");
    assert_eq!(leaks(&logged), Vec::<&str>::new(), "logs: {logged}");

    // Debug output of the whole configuration (e.g. a stray `?cfg`) never shows it either.
    assert_eq!(leaks(&format!("{cfg:?}")), Vec::<&str>::new());
}

#[test]
fn redact_covers_plain_and_base64_forms() {
    let cfg = smtp(465);
    let message = format!(
        "535 {} / {} / {PASSWORD}",
        B64.encode(format!("\0{USER}\0{PASSWORD}")),
        B64.encode(PASSWORD)
    );
    let redacted = jobs::redact(&message, Some(&cfg));
    assert_eq!(leaks(&redacted), Vec::<&str>::new());
    assert_eq!(redacted.matches("[redacted]").count(), 3);
}
