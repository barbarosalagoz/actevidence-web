# Architecture

Status: P1 implements `web/`. The API, database and engine sections describe the approved design for P2–P4.

## Components

```
                    ┌──────────────────── Cloudflare (free tier) ────────────────────┐
 Visitor ──HTTPS──▶ │ static site actevidence.tech   Turnstile   Tunnel api.actevidence.tech │
                    └──────────────────────────────────────────────────┬──────────────┘
                                                                        │ outbound-only tunnel
                                    ┌─────────── Hetzner CX23 (EU) ─────▼──────────────┐
                                    │ cloudflared ──▶ api (Rust, :8080 public listener) │
                                    │                  api (:8081 staff listener) ◀── tailnet only
                                    │                  │ TLS, api_role                   │
                                    │                  ▼                                  │
                                    │             PostgreSQL (private network only)       │
                                    │             pgBackRest ──encrypted──▶ Cloudflare R2 │
                                    └─────────────────────────────────────────────────────┘
                                                        ▲ HTTPS via Cloudflare, outbound only
 Your machine (WSL2 / Linux)                            │
 ┌──────────────────────────────────────────────────────┴───────────────┐
 │ engine-worker (Python) ── claims approved jobs, posts findings back   │
 │      │ Playwright protocol (internal network)                          │
 │      ▼                                                                 │
 │ browser (Chromium, non-root, read-only) ──only route──▶ egress-proxy ──▶ public internet
 └────────────────────────────────────────────────────────────────────────┘
```

| Part | Tech | Runs on | Talks to |
|---|---|---|---|
| `web/` | Vike + React 19 + TypeScript, prerendered | Cloudflare static assets | API (from `/contact/` only, P2) |
| `api/` | Rust, axum, tokio, sqlx, utoipa | VPS, behind Cloudflare Tunnel | PostgreSQL; Turnstile siteverify |
| `db/` | PostgreSQL 17, sqlx migrations | VPS, private network | API only |
| `engine/` | Python 3.12, Playwright | Your machine at launch | API only (never the database) |
| `infra/` | docker compose, Dockerfiles (multi-arch amd64 + arm64) | Both | — |

## Web (P1)

- **Rendering:** every marketing page is prerendered at build time. Pages are **HTML-only** by default: Vike's `Page` env is `{ server: true, client: false }`, so they ship no JavaScript. Only `/contact/` hydrates, for the form. The mobile menu is a `<details>` element and needs no JavaScript.
- **Build step:** `scripts/postbuild.mjs` fails the build if any page contains inline executable script, a `<style>` element, a `style=""` attribute or an inline event handler. That keeps the CSP at `script-src 'self'; style-src 'self'` with no hashes or nonces.
- **Brand:** the official marks in `/brand/` are the source of truth. `npm run brand` copies them byte-for-byte, embeds them unchanged in the lockups (the wordmark is outlined), and renders them for the favicon set and the OG image. Tests enforce all of this.
- **Content:** copy lives in `src/i18n/en/*.ts`, articles in `src/content/resources/<lang>/*.md` (schema-checked). Turkish can be added as a parallel locale.

## API routes (P2)

| Route | Listener | Purpose |
|---|---|---|
| `GET /v1/form-session` | public | Signed dwell token and CSRF token |
| `POST /v1/review-requests` | public | Contact form |
| `POST /v1/scan-requests` | public | Request a scan of one public URL; enters `pending_approval` |
| `GET /v1/scan-requests/{token}/status` | public | Coarse status only |
| `POST /v1/engine/jobs/claim`, `/{id}/heartbeat`, `/{id}/complete`, `/{id}/fail` | public (engine auth) | Engine queue operations, see below |
| `GET /v1/staff/review-queue`, `POST /v1/staff/scan-requests/{id}/approve`, `POST /v1/staff/findings/{id}/review`, `GET /v1/staff/reports/{id}` | **staff, tailnet only** | Human review gate |
| `GET /healthz`, `/readyz`, `/openapi.json` | public | Health and generated OpenAPI |

## Data model (P2)

Tables: `leads`, `scan_requests`, `scan_jobs`, `findings`, `evidence`, `reports`, `audit_log` (append-only), `rate_limits`, and `engine_credentials`.

**Human review gate:**
- A scan request is only queued after a staff approval.
- Every finding starts as `pending_review`.
- Reports are built only from approved findings, and are released only by an explicit staff action.
- Nothing is sent to a requester automatically.

**Database roles:**
- `migrator` owns the schema.
- `api_role` has the minimum table rights, plus EXECUTE on the queue functions.
- `backup_role` is used by pgBackRest.
- There is no engine database role at all: the engine never connects to the database.

## Queue (P2–P3)

The queue lives in PostgreSQL and is only reachable through the API.

- **Claiming a job:** `POST /v1/engine/jobs/claim` calls `claim_scan_job(worker_id)`. That is `UPDATE … WHERE id = (SELECT id FROM scan_jobs WHERE status = 'queued' AND run_after <= now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING …`, and it only returns jobs whose request was approved by staff.
- **Liveness:** heartbeats extend the lease. A reaper re-queues expired leases with backoff, or marks the job failed after `max_attempts`.
- **Completion:** `complete` writes findings and evidence in one transaction. Every finding is `pending_review`, and an audit row is written.
- **Politeness:** the "1 navigation per second per domain" rule is enforced per worker, and additionally by the API: a per-domain lease, so two workers never scan the same host at once.

## Engine authentication (P3)

The engine is an outbound-only client of the API with the narrowest scope.

- **Credential:** an Ed25519 key pair generated on the engine machine. Only the public key is registered with the API, in `engine_credentials` (id, public key, scopes, `not_after`, `revoked_at`). The private key never leaves the engine machine.
- **Scopes:** `jobs:claim`, `jobs:heartbeat`, `jobs:complete`, `jobs:fail`. Nothing else: the engine cannot read leads, other jobs, reports or staff endpoints.
- **Tokens:** for each request, the engine mints a short-lived signed token (PASETO v4.public). It carries the credential id, scope, `aud=api.actevidence.tech`, a 60-second expiry and a unique `jti`, and is bound to the HTTP method and path. The API checks the signature, expiry, audience, scope, the `jti` replay cache, and that the credential is not revoked.
- **Rotation:** register the new key, switch the engine over, then revoke the old one. Credentials also expire (`not_after`, 90 days suggested).
- **Revocation:** a staff endpoint or SQL sets `revoked_at`. It takes effect on the next request.
- **Defence in depth (optional):** Cloudflare Access with a service token in front of `/v1/engine/*`.

## Moving the engine to the server later

The worker only ever talks to the API over HTTPS, so moving it is configuration only:

1. **Server size:** upgrade to CX33 (8 GB). A CX23 has too little headroom for Chromium next to PostgreSQL.
2. **Start it:** enable the `engine` profile in `infra/compose.yml` on the server. It uses the same three containers and the same networks.
3. **Point it at the API:** set `ENGINE_API_BASE=http://api:8080` (the internal network), or keep going through the tunnel.
4. **Register a new credential** for the server-side worker and revoke the laptop one.

The browser and egress-proxy containers keep the same isolation: no route to the database network, and egress only through the proxy.
