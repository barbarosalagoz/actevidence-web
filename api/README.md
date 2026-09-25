# actevidence-api

The ActEvidence API. It is written in Rust with axum, tokio and sqlx (compile-time checked queries) against PostgreSQL 18.

It has two listeners:
- **Public**, on `PUBLIC_BIND`: reached through Cloudflare Tunnel in production.
- **Staff**, on `STAFF_BIND`: tailnet only.

Each listener uses its own database role, and the engine routes (`/v1/engine/*`, on the public listener) use a fourth that can only execute the queue functions. See `docs/ARCHITECTURE.md` and `docs/SECURITY.md`.

## Commands

```sh
actevidence-api serve              # both listeners, retention job (daily), notification outbox
actevidence-api migrate            # apply ../db/migrations as DATABASE_URL_MIGRATOR
actevidence-api purge              # run the retention purge once
actevidence-api openapi --out openapi
echo "$TOKEN" | actevidence-api hash-staff-token   # value for STAFF_TOKEN_SHA256
actevidence-api probe              # container healthcheck
```

## Configuration

Every secret can be given directly, or as `NAME_FILE` pointing to a file (Docker secrets).

| Variable | Required | Notes |
|---|---|---|
| `APP_ENV` | no | `production` (default), `development` or `test` |
| `PUBLIC_BIND` / `STAFF_BIND` | no | Defaults `0.0.0.0:8080` / `127.0.0.1:8081` |
| `ALLOWED_ORIGINS` | no | Comma-separated. Default `https://actevidence.tech`; https only in production |
| `TRUST_CF_CONNECTING_IP` | no | `true` only behind Cloudflare Tunnel |
| `DATABASE_URL_PUBLIC` / `_STAFF` / `_MAINTENANCE` / `_ENGINE` | yes | Use `sslmode=verify-full&sslrootcert=…` |
| `DATABASE_URL_MIGRATOR` | for `migrate` | |
| `FORM_SIGNING_KEY`, `IP_HASH_KEY` | yes | At least 32 characters each |
| `STAFF_TOKEN_SHA256` | yes | Hex SHA-256 of the staff bearer token |
| `ENGINE_TOKEN_AUDIENCE` | no | `aud` every engine token must carry. Default `api.actevidence.tech` |
| `TURNSTILE_MODE` | no | `enforce` (default). `disabled` is refused in production |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | when enforcing | |
| `TURNSTILE_ALLOWED_HOSTNAMES` | no | Defaults to the hosts of `ALLOWED_ORIGINS` |
| `TURNSTILE_TEST_ACCEPT_TESTING_KEYS` | no | Test stacks only: accept Cloudflare's public testing-key results. Refused in production, where they are always rejected |
| `SMTP_HOST`, `SMTP_PORT` | in production | mailbox.org: `smtp.mailbox.org`, 465 (implicit TLS) or 587 (STARTTLS); certificates are verified |
| `SMTP_USER`, `SMTP_PASSWORD` (or `_FILE`) | with TLS | The mailbox.org login and an app-specific password. Never logged: errors are redacted (tested) |
| `SMTP_TLS` | no | `implicit` / `starttls` (implied by 465 / 587), or `none` for Mailpit (refused in production) |
| `LEAD_FROM_EMAIL`, `LEAD_TO_EMAIL` | `LEAD_TO_EMAIL` in production | Default sender `notifications@actevidence.tech`. Notifications carry identifiers only |
| `CHAT_ENABLED` | no | The AI assistant's kill switch: `true` turns it on; otherwise the widget shows the contact form |
| `ANTHROPIC_API_KEY` (or `_FILE`) | when the assistant is on | Server secret; never sent to the browser. An empty file counts as unset |
| `CHAT_MODEL` | no | Default `claude-haiku-4-5` |
| `CHAT_DAILY_SPEND_CAP_USD` | no | Default `3`. Each call's worst case is reserved before it runs |
| `CHAT_PRICE_INPUT_USD_PER_MTOK`, `CHAT_PRICE_OUTPUT_USD_PER_MTOK` | no | Defaults 1 and 5 (Haiku 4.5); set them with `CHAT_MODEL` |
| `CHAT_MAX_MESSAGE_CHARS`, `CHAT_MAX_TURNS`, `CHAT_MAX_OUTPUT_TOKENS` | no | Defaults 500, 10, 600 |
| `ANTHROPIC_BASE_URL` | no | Test stacks only (the mock in `infra/e2e/`); refused in production |
| `STAFF_QUEUE_URL` | no | Link in notifications |
| `RETENTION_INTERVAL_SECS`, `OUTBOX_INTERVAL_SECS` | no | Defaults 86400 and 30 |

## Tests

```sh
# Needs a PostgreSQL 18 with db/bootstrap/*.sql applied. The URL is a superuser on the migrated database.
DATABASE_URL=postgres://postgres:…@127.0.0.1:5432/actevidence cargo test
SQLX_OFFLINE=true cargo clippy --all-targets -- -D warnings
# Real-model checks of the assistant: never automatic, they cost money (workflow chat-live)
ANTHROPIC_API_KEY=… cargo test --test chat_live -- --ignored --test-threads=1
cargo sqlx prepare -- --all-targets   # after changing any query (cargo install sqlx-cli --version =0.9.0 --no-default-features --features postgres,rustls --locked)
```
