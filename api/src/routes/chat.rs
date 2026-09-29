//! The AI assistant (public listener). Three endpoints:
//!   GET  /v1/chat/status    is it available? (kill switch, daily spend cap) and the Turnstile site key
//!   POST /v1/chat/session   Turnstile check before the first message; returns a signed chat token
//!   POST /v1/chat/messages  one answer, streamed as server-sent events
//! No conversation is stored. The browser keeps the history in memory and sends it back each time;
//! every assistant turn in it must carry the signature the server issued with it.

use std::{convert::Infallible, net::SocketAddr};

use axum::{
    Json, Router,
    body::{Body, Bytes},
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tokio::sync::mpsc;

use crate::{
    chat::{
        anthropic::{self, Event, Turn, Usage},
        cost,
        prompt::{self, INSTRUCTIONS, SITE_CONTENT},
    },
    client_ip::client_ip,
    crypto::{self, ChatTokenCheck},
    error::{ApiError, ApiResult, ErrorBody},
    routes::public::{ApiJson, JsonBody, check_origin, check_turnstile, now_ms, rate_limit},
    state::AppState,
    turnstile,
};

const RL_STATUS: (&str, i32, i32) = ("chat_status:ip", 60, 600);
const RL_SESSION_IP: (&str, i32, i32) = ("chat_session:ip", 10, 3600);
const RL_SESSION_ALL: (&str, i32, i32) = ("chat_session:all", 300, 3600);
const RL_MESSAGE_IP: (&str, i32, i32) = ("chat_message:ip", 30, 600);
const RL_MESSAGE_ALL: (&str, i32, i32) = ("chat_message:all", 600, 600);
/// The per-conversation window matches the chat token's lifetime.
const CONVERSATION_WINDOW_SECS: i32 = 1800;
/// Longest assistant turn accepted back from the browser (a full reply is far shorter).
const MAX_ASSISTANT_CHARS: usize = 8000;
/// Request bodies carry the conversation so far.
pub const MAX_CHAT_BODY_BYTES: usize = 128 * 1024;
/// Reply text held back before it is forwarded, so a prompt fingerprint split across chunks is still
/// caught before any part of it reaches the browser.
const HOLD_BACK_BYTES: usize = 64;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/v1/chat/status", get(status))
        .route("/v1/chat/session", post(session))
        .route("/v1/chat/messages", post(messages))
}

fn global_subject(state: &AppState) -> [u8; 32] {
    crypto::subject_hash(&state.cfg.ip_hash_key, "chat", "all")
}

async fn budget_left(state: &AppState) -> ApiResult<bool> {
    Ok(sqlx::query_scalar!(
        r#"SELECT app.chat_budget_left($1) AS "ok!""#,
        state.cfg.chat.daily_cap_units
    )
    .fetch_one(&state.public_db)
    .await?)
}

/// Counts a conversation or an error code for today's metrics. Never fails the request.
async fn count(db: &sqlx::PgPool, what: &str) {
    if let Err(e) = sqlx::query!("SELECT app.chat_count($1)", what)
        .execute(db)
        .await
    {
        tracing::warn!(event = "chat.count_failed", error = %e.to_string().lines().next().unwrap_or(""), "chat counter failed");
    }
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChatStatusResponse {
    /// False when the assistant is switched off or today's spend cap is reached: the widget says it is
    /// unavailable today and gives the contact email.
    available: bool,
    /// Why it is unavailable: "disabled" or "cap_reached".
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<&'static str>,
    /// Cloudflare Turnstile site key, or null when Turnstile is disabled (development only).
    turnstile_site_key: Option<String>,
    turnstile_action: &'static str,
    max_message_chars: usize,
    max_turns: u32,
    /// Site paths the assistant may mention; the widget links them.
    paths: Vec<&'static str>,
}

#[utoipa::path(get, path = "/v1/chat/status", tag = "assistant",
    responses((status = 200, body = ChatStatusResponse), (status = 429, body = ErrorBody)))]
pub async fn status(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
) -> ApiResult<Json<ChatStatusResponse>> {
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        &state,
        RL_STATUS,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    let chat = &state.cfg.chat;
    let reason = if !chat.enabled {
        Some("disabled")
    } else if !budget_left(&state).await? {
        Some("cap_reached")
    } else {
        None
    };
    Ok(Json(ChatStatusResponse {
        available: reason.is_none(),
        reason,
        turnstile_site_key: state.cfg.turnstile_site_key().map(str::to_owned),
        turnstile_action: turnstile::CHAT_ACTION,
        max_message_chars: chat.max_message_chars,
        max_turns: chat.max_turns,
        paths: prompt::known_paths(),
    }))
}

/// Documentation schema for the session body.
#[derive(utoipa::ToSchema)]
#[allow(dead_code)]
#[schema(rename_all = "camelCase")]
pub struct ChatSessionBody {
    turnstile_token: Option<String>,
}

#[derive(Serialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct ChatSessionResponse {
    /// Send back with every message. Valid for 30 minutes.
    chat_token: String,
    expires_in_seconds: u64,
}

#[utoipa::path(post, path = "/v1/chat/session", tag = "assistant",
    request_body = ChatSessionBody,
    responses(
        (status = 200, body = ChatSessionResponse),
        (status = 403, body = ErrorBody, description = "rejected origin or verification_failed"),
        (status = 429, body = ErrorBody),
        (status = 503, body = ErrorBody, description = "disabled, cap_reached or unavailable")))]
pub async fn session(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    JsonBody(body): JsonBody,
) -> ApiResult<Json<ChatSessionResponse>> {
    check_origin(&state, &headers)?;
    if !state.cfg.chat.enabled {
        return Err(ApiError::Disabled);
    }
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        &state,
        RL_SESSION_IP,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    rate_limit(&state, RL_SESSION_ALL, &global_subject(&state)).await?;
    if !budget_left(&state).await? {
        return Err(ApiError::CapReached);
    }
    check_turnstile(&state, &body, &ip, turnstile::CHAT_ACTION).await?;
    count(&state.public_db, "conversation").await;
    Ok(Json(ChatSessionResponse {
        chat_token: crypto::issue_chat_token(&state.cfg.form_signing_key, now_ms()),
        expires_in_seconds: crypto::CHAT_TOKEN_TTL_MS / 1000,
    }))
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ChatMessagesBody {
    chat_token: String,
    /// The conversation so far, oldest first, ending with the visitor's new message.
    messages: Vec<ChatMessage>,
}

#[derive(Deserialize, utoipa::ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ChatMessage {
    /// "user" or "assistant".
    role: String,
    content: String,
    /// Required on assistant turns: the signature from that reply's `done` event.
    #[serde(default)]
    signature: Option<String>,
}

/// Checks the history: alternating roles starting and ending with the visitor, length caps, and a
/// valid signature on every assistant turn. Returns the turns to send to the model.
fn validate(
    state: &AppState,
    conversation: &[u8; 16],
    messages: &[ChatMessage],
) -> ApiResult<Vec<Turn>> {
    let chat = &state.cfg.chat;
    let max_messages = chat.max_turns as usize * 2 - 1;
    if messages.is_empty() || messages.len() > max_messages {
        return Err(if messages.len() > max_messages {
            ApiError::ConversationLimit
        } else {
            ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY)
        });
    }
    let mut turns = Vec::with_capacity(messages.len());
    for (i, m) in messages.iter().enumerate() {
        let expected = if i % 2 == 0 { "user" } else { "assistant" };
        if m.role != expected {
            return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
        }
        let content = if expected == "user" {
            let text = crate::validation::clean_text(Some(&json!(m.content)), true);
            let text = text.trim().to_owned();
            if text.is_empty() || text.chars().count() > chat.max_message_chars {
                return Err(ApiError::Rejected(StatusCode::UNPROCESSABLE_ENTITY));
            }
            text
        } else {
            let signed = m.signature.as_deref().is_some_and(|sig| {
                crypto::reply_signature_matches(
                    &state.cfg.form_signing_key,
                    conversation,
                    u32::try_from(i).unwrap_or(u32::MAX),
                    &m.content,
                    sig,
                )
            });
            if !signed || m.content.chars().count() > MAX_ASSISTANT_CHARS {
                return Err(ApiError::VerificationFailed);
            }
            m.content.clone()
        };
        turns.push(Turn {
            role: expected,
            content,
        });
    }
    Ok(turns)
}

fn sse(event: &str, data: serde_json::Value) -> Bytes {
    Bytes::from(format!("event: {event}\ndata: {data}\n\n"))
}

#[utoipa::path(post, path = "/v1/chat/messages", tag = "assistant",
    request_body = ChatMessagesBody,
    responses(
        (status = 200, content_type = "text/event-stream",
         description = "Server-sent events: `delta` {text}, then exactly one of `done` {signature, stopReason}, \
                        `blocked` {}, `refused` {} or `error` {status}."),
        (status = 403, body = ErrorBody, description = "rejected origin, verification_failed (token or history signature)"),
        (status = 422, body = ErrorBody, description = "rejected: malformed history or message too long"),
        (status = 429, body = ErrorBody, description = "rate_limited or conversation_limit"),
        (status = 503, body = ErrorBody, description = "disabled or cap_reached")))]
pub async fn messages(
    State(state): State<AppState>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ChatMessagesBody>,
) -> ApiResult<Response> {
    check_origin(&state, &headers)?;
    let chat = &state.cfg.chat;
    if !chat.enabled {
        return Err(ApiError::Disabled);
    }
    let conversation =
        match crypto::check_chat_token(&state.cfg.form_signing_key, &body.chat_token, now_ms()) {
            ChatTokenCheck::Ok { conversation } => conversation,
            ChatTokenCheck::Invalid | ChatTokenCheck::Expired => {
                return Err(ApiError::VerificationFailed);
            }
        };
    let ip = client_ip(&headers, peer, state.cfg.trust_cf_connecting_ip).to_string();
    rate_limit(
        &state,
        RL_MESSAGE_IP,
        &crypto::ip_hash(&state.cfg.ip_hash_key, &ip),
    )
    .await?;
    rate_limit(&state, RL_MESSAGE_ALL, &global_subject(&state)).await?;
    let turns = validate(&state, &conversation, &body.messages)?;
    // At most max_turns messages per conversation, whatever history the browser sends.
    let conversation_subject = crypto::subject_hash(
        &state.cfg.ip_hash_key,
        "chat_conversation",
        &hex::encode(conversation),
    );
    rate_limit(
        &state,
        (
            "chat_message:conversation",
            i32::try_from(chat.max_turns).unwrap_or(i32::MAX),
            CONVERSATION_WINDOW_SECS,
        ),
        &conversation_subject,
    )
    .await
    .map_err(|e| match e {
        ApiError::RateLimited => ApiError::ConversationLimit,
        other => other,
    })?;

    let input_chars = SITE_CONTENT.len()
        + INSTRUCTIONS.len()
        + turns.iter().map(|t| t.content.len()).sum::<usize>();
    let reserved = cost::worst_case_units(chat, input_chars);
    let day = sqlx::query_scalar!(
        r#"SELECT app.chat_reserve($1, $2) AS "day""#,
        reserved,
        chat.daily_cap_units
    )
    .fetch_one(&state.public_db)
    .await?;
    let Some(day) = day else {
        count(&state.public_db, "cap_reached").await;
        return Err(ApiError::CapReached);
    };

    // Everything from here runs in its own task, so the reservation is always settled, even if the
    // visitor goes away or the request times out.
    let (tx, rx) = mpsc::channel::<Bytes>(64);
    let index = u32::try_from(turns.len()).unwrap_or(u32::MAX);
    tokio::spawn(answer(
        state.clone(),
        conversation,
        index,
        turns,
        day,
        reserved,
        tx,
    ));

    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        rx.recv().await.map(|b| (Ok::<_, Infallible>(b), rx))
    });
    Ok((
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/event-stream; charset=utf-8"),
            (header::CACHE_CONTROL, "no-store"),
            (header::HeaderName::from_static("x-accel-buffering"), "no"),
        ],
        Body::from_stream(stream),
    )
        .into_response())
}

/// Calls the model, forwards the reply, and settles the cost. The visitor leaving does not stop it:
/// the call is read to the end so its real cost is known.
async fn answer(
    state: AppState,
    conversation: [u8; 16],
    index: u32,
    turns: Vec<Turn>,
    day: time::Date,
    reserved: i64,
    tx: mpsc::Sender<Bytes>,
) {
    let chat = &state.cfg.chat;
    let mut parser = anthropic::Parser::default();
    let mut full = String::new();
    let mut forwarded = 0usize;
    let mut blocked = false;
    let mut refused = false;
    let mut stop: Option<String> = None;
    let mut failure: Option<&'static str> = None;
    let mut upstream_code = String::new();

    match anthropic::start(&state.http, chat, &turns).await {
        Err(code) => failure = Some(code),
        Ok(mut response) => loop {
            match response.chunk().await {
                Ok(Some(bytes)) => {
                    for event in parser.push(&bytes) {
                        match event {
                            Event::Text(t) if !blocked => {
                                full.push_str(&t);
                                if prompt::leaks_prompt(&full) {
                                    blocked = true;
                                    continue;
                                }
                                let end = full.floor_char_boundary(
                                    full.len().saturating_sub(HOLD_BACK_BYTES),
                                );
                                if end > forwarded {
                                    let _ = tx
                                        .send(sse(
                                            "delta",
                                            json!({ "text": &full[forwarded..end] }),
                                        ))
                                        .await;
                                    forwarded = end;
                                }
                            }
                            Event::Text(_) | Event::Usage(_) => {}
                            // The model declined (a safety refusal): nothing it wrote is kept.
                            Event::Stop(s) if s == "refusal" => {
                                refused = true;
                                stop = Some(s);
                            }
                            Event::Stop(s) => stop = Some(s),
                            Event::Error(code) => {
                                upstream_code = code;
                                failure = Some("upstream_stream_error");
                            }
                        }
                    }
                }
                Ok(None) => break,
                Err(e) => {
                    failure = Some(if e.is_timeout() {
                        "timeout"
                    } else {
                        "upstream_stream_error"
                    });
                    break;
                }
            }
        },
    }

    let usage = parser.usage();
    let answered = !blocked && !refused && failure.is_none();
    if refused && !blocked && failure.is_none() {
        let _ = tx.send(sse("refused", json!({}))).await;
        count(&state.public_db, "refusal").await;
        tracing::info!(event = "chat.refused", "the model declined to answer");
    } else if blocked {
        let _ = tx.send(sse("blocked", json!({}))).await;
        count(&state.public_db, "blocked").await;
        tracing::warn!(
            event = "chat.blocked",
            "reply stopped: it quoted the instructions"
        );
    } else if let Some(code) = failure {
        let _ = tx
            .send(sse("error", json!({ "status": "unavailable" })))
            .await;
        count(&state.public_db, code).await;
        tracing::warn!(event = "chat.failed", code, upstream = %upstream_code, "assistant reply failed");
    } else {
        if forwarded < full.len() {
            let _ = tx
                .send(sse("delta", json!({ "text": &full[forwarded..] })))
                .await;
        }
        let signature =
            crypto::sign_reply(&state.cfg.form_signing_key, &conversation, index, &full);
        let _ = tx
            .send(sse(
                "done",
                json!({ "signature": signature, "stopReason": stop.as_deref().unwrap_or("end_turn") }),
            ))
            .await;
    }
    drop(tx);

    // A call that failed part-way may have been billed for tokens we never saw: count the reservation.
    let spent = if failure.is_some() && usage == Usage::default() {
        0
    } else if failure.is_some() {
        reserved.max(cost::cost_units(chat, usage))
    } else {
        cost::cost_units(chat, usage)
    };
    let settled = sqlx::query!(
        "SELECT app.chat_settle($1, $2, $3, $4, $5, $6, $7, $8)",
        day,
        reserved,
        spent,
        usage.input,
        usage.cache_write,
        usage.cache_read,
        usage.output,
        answered
    )
    .execute(&state.public_db)
    .await;
    if let Err(e) = settled {
        tracing::error!(event = "chat.settle_failed", error = %e.to_string().lines().next().unwrap_or(""), "chat cost not settled");
    }
    tracing::info!(
        event = "chat.answered",
        answered,
        input_tokens = usage.input,
        cache_read_tokens = usage.cache_read,
        cache_write_tokens = usage.cache_write,
        output_tokens = usage.output,
        "assistant call finished"
    );
}
