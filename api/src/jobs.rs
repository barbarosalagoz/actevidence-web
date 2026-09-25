//! Background jobs on the maintenance role: retention purge and notification outbox.

use std::time::Duration;

use base64::{Engine, engine::general_purpose::STANDARD as B64};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Mailbox, header::ContentType},
    transport::smtp::authentication::Credentials,
};
use sqlx::PgPool;

use crate::{
    config::{Config, SmtpConfig, SmtpTls},
    error::ApiResult,
};

/// Runs the retention purge (see db/migrations/*_functions.sql). Every deletion is audit-logged
/// by the database function itself.
pub async fn purge(db: &PgPool) -> ApiResult<serde_json::Value> {
    let mut summary = sqlx::query_scalar!(r#"SELECT app.purge_expired(now()) AS "summary!""#)
        .fetch_one(db)
        .await?;
    // The assistant's daily counters (no personal data): kept 13 months; stale reservations released.
    let chat_days =
        sqlx::query_scalar!(r#"SELECT app.chat_usage_maintenance(now()) AS "deleted!""#)
            .fetch_one(db)
            .await?;
    if let Some(map) = summary.as_object_mut() {
        map.insert("chat_usage_days".into(), chat_days.into());
    }
    tracing::info!(event = "retention.run", summary = %summary, "retention purge finished");
    Ok(summary)
}

pub async fn retention_loop(db: PgPool, every: Duration) {
    let mut tick = tokio::time::interval(every);
    loop {
        tick.tick().await;
        if let Err(e) = purge(&db).await {
            tracing::error!(event = "retention.failed", error = %e, "retention purge failed");
        }
    }
}

/// Notification text. Deliberately contains identifiers only, never personal data: the details
/// are read on the staff listener.
pub fn notification_text(
    kind: &str,
    entity_id: uuid::Uuid,
    staff_queue_url: &str,
) -> (String, String) {
    let (subject, what) = match kind {
        "lead_received" => ("New review request", "A new review or workshop request"),
        _ => ("New scan request", "A new scan request (awaiting approval)"),
    };
    let body = format!(
        "{what} was received.\n\nReference: {entity_id}\nOpen it in the staff queue: {staff_queue_url}\n\n\
         This notification intentionally contains no personal data.\n"
    );
    (format!("[ActEvidence] {subject}"), body)
}

/// The SMTP transport. Implicit TLS and STARTTLS verify the server certificate against the webpki
/// roots (lettre's default); there is deliberately no setting to skip verification. Without TLS
/// (Mailpit in development) the config refuses to load in production.
pub fn mailer(smtp: &SmtpConfig) -> anyhow::Result<AsyncSmtpTransport<Tokio1Executor>> {
    let builder = match smtp.tls {
        SmtpTls::Implicit => AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)?,
        SmtpTls::StartTls => AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)?,
        SmtpTls::None => AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&smtp.host),
    };
    let mut builder = builder
        .port(smtp.port)
        .timeout(Some(Duration::from_secs(15)));
    if let Some((user, password)) = &smtp.credentials {
        builder = builder.credentials(Credentials::new(user.clone(), password.expose().to_owned()));
    }
    Ok(builder.build())
}

/// Removes the SMTP password from a message before it is logged or stored: in plain text and in the
/// base64 forms SMTP AUTH sends (PLAIN and LOGIN), in case a server echoes the exchange in an error.
pub fn redact(message: &str, smtp: Option<&SmtpConfig>) -> String {
    let Some((user, password)) = smtp.and_then(|s| s.credentials.as_ref()) else {
        return message.to_owned();
    };
    let password = password.expose();
    if password.is_empty() {
        return message.to_owned();
    }
    let forms = [
        B64.encode(format!("\0{user}\0{password}")),
        B64.encode(password),
        password.to_owned(),
    ];
    forms.iter().fold(message.to_owned(), |m, f| {
        m.replace(f.as_str(), "[redacted]")
    })
}

/// Sends pending notifications. A failed send is retried; the stored lead is never affected.
pub async fn send_pending(
    db: &PgPool,
    cfg: &Config,
    mailer: &AsyncSmtpTransport<Tokio1Executor>,
) -> anyhow::Result<usize> {
    let Some(to) = cfg.lead_to_email.as_deref() else {
        return Ok(0);
    };
    let from = Mailbox::new(Some("ActEvidence".to_owned()), cfg.lead_from_email.parse()?);
    let mut tx = db.begin().await?;
    let pending = sqlx::query!(
        "SELECT id, kind, entity_id FROM app.notifications
         WHERE status = 'pending' AND attempts < 10 ORDER BY created_at LIMIT 20 FOR UPDATE SKIP LOCKED"
    )
    .fetch_all(&mut *tx)
    .await?;
    let mut sent = 0;
    for n in pending {
        let (subject, body) = notification_text(&n.kind, n.entity_id, &cfg.staff_queue_url);
        let message = Message::builder()
            .from(from.clone())
            .to(to.parse()?)
            .subject(subject)
            .header(ContentType::TEXT_PLAIN)
            .body(body)?;
        match mailer.send(message).await {
            Ok(_) => {
                sqlx::query!("UPDATE app.notifications SET status = 'sent', sent_at = now(), attempts = attempts + 1 WHERE id = $1", n.id)
                    .execute(&mut *tx)
                    .await?;
                sent += 1;
            }
            Err(e) => {
                let err: String = redact(&e.to_string(), cfg.smtp.as_ref())
                    .chars()
                    .take(300)
                    .collect();
                sqlx::query!(
                    "UPDATE app.notifications SET attempts = attempts + 1, last_error = $2,
                            status = CASE WHEN attempts + 1 >= 10 THEN 'failed' ELSE 'pending' END WHERE id = $1",
                    n.id,
                    err
                )
                .execute(&mut *tx)
                .await?;
                tracing::warn!(event = "notification.failed", notification_id = %n.id, "send failed");
            }
        }
    }
    tx.commit().await?;
    Ok(sent)
}

pub async fn outbox_loop(db: PgPool, cfg: std::sync::Arc<Config>) {
    let Some(smtp) = cfg.smtp.as_ref() else {
        tracing::warn!("SMTP_HOST not set: notifications stay in the outbox");
        return;
    };
    let mailer = match mailer(smtp) {
        Ok(m) => m,
        Err(e) => {
            let error = redact(&e.to_string(), Some(smtp));
            tracing::error!(error = %error, "invalid SMTP settings; notifications disabled");
            return;
        }
    };
    let mut tick = tokio::time::interval(cfg.outbox_interval);
    loop {
        tick.tick().await;
        match send_pending(&db, &cfg, &mailer).await {
            Ok(0) => {}
            Ok(n) => tracing::info!(event = "notification.sent", count = n, "notifications sent"),
            Err(e) => {
                let error = redact(&e.to_string(), Some(smtp));
                tracing::error!(event = "outbox.failed", error = %error, "outbox run failed");
            }
        }
    }
}
