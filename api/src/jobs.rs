//! Background jobs on the maintenance role: retention purge and notification outbox.

use std::time::Duration;

use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor, message::header::ContentType,
};
use sqlx::PgPool;

use crate::{config::Config, error::ApiResult};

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

/// Sends pending notifications. A failed send is retried; the stored lead is never affected.
pub async fn send_pending(
    db: &PgPool,
    cfg: &Config,
    mailer: &AsyncSmtpTransport<Tokio1Executor>,
) -> anyhow::Result<usize> {
    let Some(to) = cfg.notify_to.as_deref() else {
        return Ok(0);
    };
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
            .from(cfg.notify_from.parse()?)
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
                let err: String = e.to_string().chars().take(300).collect();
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
    let Some(url) = cfg.smtp_url.clone() else {
        tracing::warn!("SMTP_URL not set: notifications stay in the outbox");
        return;
    };
    let mailer = match AsyncSmtpTransport::<Tokio1Executor>::from_url(&url) {
        Ok(b) => b.timeout(Some(Duration::from_secs(15))).build(),
        Err(e) => {
            tracing::error!(error = %e, "invalid SMTP_URL; notifications disabled");
            return;
        }
    };
    let mut tick = tokio::time::interval(cfg.outbox_interval);
    loop {
        tick.tick().await;
        match send_pending(&db, &cfg, &mailer).await {
            Ok(0) => {}
            Ok(n) => tracing::info!(event = "notification.sent", count = n, "notifications sent"),
            Err(e) => tracing::error!(event = "outbox.failed", error = %e, "outbox run failed"),
        }
    }
}
