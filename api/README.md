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
| `SMTP_URL`, `NOTIFY_TO`, `NOTIFY_FROM` | for notifications | Notifications carry identifiers only |
| `STAFF_QUEUE_URL` | no | Link in notifications |
| `RETENTION_INTERVAL_SECS`, `OUTBOX_INTERVAL_SECS` | no | Defaults 86400 and 30 |
| `CHAT_ENABLED` | no | `true` turns the AI assistant on (kill switch; default off). Refused in production while `content/assistant/knowledge.md` has unreviewed entries |
| `ANTHROPIC_API_KEY` | when `CHAT_ENABLED=true` | Secret file on the server (`anthropic_api_key`); never in the environment |
| `CHAT_MODEL` | no | Default `claude-sonnet-5` |
| `CHAT_DAILY_SPEND_CAP_USD` | no | Hard daily cap on model spend, default `3` |
| `CHAT_PRICE_INPUT_USD_PER_MTOK`, `CHAT_PRICE_OUTPUT_USD_PER_MTOK` | no | Defaults 2 and 10 (Sonnet 5); change with `CHAT_MODEL` |
| `CHAT_MAX_OUTPUT_TOKENS`, `CHAT_MAX_MESSAGE_CHARS`, `CHAT_MAX_TURNS` | no | Defaults 1200, 500 and 10 |
| `ANTHROPIC_BASE_URL`, `TURNSTILE_TEST_ACCEPT_TESTING_KEYS` | tests only | Refused in production |

## Tests

```sh
# Needs a PostgreSQL 18 with db/bootstrap/*.sql applied. The URL is a superuser on the migrated database.
DATABASE_URL=postgres://postgres:…@127.0.0.1:5432/actevidence cargo test
SQLX_OFFLINE=true cargo clippy --all-targets -- -D warnings
cargo sqlx prepare -- --all-targets   # after changing any query (cargo install sqlx-cli --version =0.9.0 --no-default-features --features postgres,rustls --locked)
```
