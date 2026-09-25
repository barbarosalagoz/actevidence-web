# Architecture

Status: P1 implements `web/`. P2 implements `api/`, `db/` and the local stack in `infra/`. The engine sections describe the approved design for P3–P4.

## Components

```
                    ┌──────────────────── Cloudflare (free tier) ────────────────────┐
 Visitor ──HTTPS──▶ │ static site actevidence.tech   Turnstile   Tunnel api.actevidence.tech │
                    └──────────────────────────────────────────────────┬──────────────┘
                                                                        │ outbound-only tunnel
                                    ┌─────────── Hetzner CX23 (EU) ─────▼──────────────┐
                                    │ cloudflared ──▶ api (Rust, :8080 public listener) │
                                    │                  api (:8081 staff listener) ◀── tailnet only
                                    │                  │ TLS, per-listener DB roles      │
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
| `db/` | PostgreSQL 18, sqlx migrations | VPS, private network | API only |
| `engine/` | Python 3.12, Playwright | Your machine at launch | API only (never the database) |
| `infra/` | docker compose, Dockerfiles (multi-arch amd64 + arm64) | Both | — |

## Web (P1)

- **Rendering:** every marketing page is prerendered at build time. Pages are **HTML-only** by default: Vike's `Page` env is `{ server: true, client: false }`, so they ship no JavaScript. Only `/contact/` hydrates, for the form. The mobile menu is a `<details>` element and needs no JavaScript.
- **Build step:** `scripts/postbuild.mjs` fails the build if any page contains inline executable script, a `<style>` element, a `style=""` attribute or an inline event handler. That keeps the CSP at `script-src 'self'; style-src 'self'` with no hashes or nonces.
- **Brand:** the official marks in `/brand/` are the source of truth. `npm run brand` copies them byte-for-byte, embeds them unchanged in the lockups (the wordmark is outlined), and renders them for the favicon set and the OG image. Tests enforce all of this.
- **Content:** copy lives in `src/i18n/en/*.ts`, articles in `src/content/resources/<lang>/*.md` (schema-checked). Turkish can be added as a parallel locale.

## API routes (P2)

The generated OpenAPI documents are in `api/openapi/public.json` and `api/openapi/staff.json`.

| Route | Listener | Purpose |
|---|---|---|
| `GET /v1/form-session` | public | Signed dwell token and CSRF token (and the Turnstile site key) |
| `POST /v1/review-requests` | public | Contact form. Stores a lead, an audit row and an outbox notification in one transaction |
| `POST /v1/scan-requests` | public | Request a scan of one public URL. Enters `pending_approval` and returns a status token |
| `GET /v1/scan-requests/{token}/status` | public | Coarse status only (received, in_review, completed, closed) |
| `GET /healthz`, `/readyz` | public | Liveness, and readiness (database reachable) |
| `GET /staff/v1/leads`, `POST /staff/v1/leads/{id}/status` | **staff** | Read leads (only here), set status |
| `POST /staff/v1/engagements`, `POST /staff/v1/engagements/{id}/end` | **staff** | Mark paying clients; the contract end starts the 12-month clock |
| `GET /staff/v1/scan-requests`, `POST /staff/v1/scan-requests/{id}/decision` | **staff** | The approval gate. Approving creates the queue job |
| `GET /staff/v1/review-queue`, `POST /staff/v1/findings/{id}/review` | **staff** | Human review of every finding |
| `GET /staff/v1/reports/{id}` | **staff** | Report retrieval (audit-logged) |
| `POST /staff/v1/retention/run` | **staff** | Run the retention purge now (it also runs daily) |
| `POST /v1/engine/jobs/claim`, `/{id}/heartbeat`, `/{id}/complete`, `/{id}/fail` | public (engine auth) | Engine queue operations (P3) |

The public listener sits behind Cloudflare Tunnel. The staff listener binds to the tailnet address only and has no CORS. Staff routes do not exist on the public listener (tested).

## Data model (P2)

Tables: `leads`, `scan_requests`, `scan_jobs`, `findings`, `evidence`, `reports`, `audit_log` (append-only), `rate_limits`, and `engine_credentials`.

**Human review gate:**
- A scan request is only queued after a staff approval.
- Every finding starts as `pending_review`.
- Reports are built only from approved findings, and are released only by an explicit staff action.
- Nothing is sent to a requester automatically.

**Database roles** (`db/bootstrap/roles.sql`, grants in `db/migrations/*_grants.sql`):
- `ae_migrator` owns the schema and runs migrations only.
- `ae_api_public` is used by the public listener. It can **insert** leads and scan requests, but it cannot read them, and it can only execute the rate-limit, nonce and status functions.
- `ae_api_staff` is used by the staff listener. It can read everything for review, and has column-level updates (lead status, review decisions, engagement end, report release).
- `ae_maintenance` runs the retention purge and the notification outbox, and cannot read leads.
- There is no engine database role: the engine never connects to the database.
- The audit log is append-only, enforced by a trigger that also stops the owner.

## Local development (P2)

- **With Docker:** `./infra/dev-secrets.sh`, then `docker compose -f infra/compose.yml up -d --build --wait`. The compose file runs:
  - PostgreSQL 18 (TLS 1.3, `hostssl` only, private CA);
  - the migration job;
  - the API (public listener on `127.0.0.1:8080`, staff listener on `:8081`);
  - Mailpit (`http://127.0.0.1:8025`).
  Then `cd web && PUBLIC_ENV__API_BASE=http://127.0.0.1:8080 npm run build && npm run preview`.
- **Without Docker:** run a PostgreSQL 18, apply `db/bootstrap/*.sql` as a superuser, run `actevidence-api migrate`, then `actevidence-api serve`. `api/README.md` lists the environment variables.
- **Tests:**
  - `cd api && DATABASE_URL=postgres://<superuser>@…/actevidence cargo test`. The integration tests create a database per test and run as the real roles.
  - `cd web && E2E_API=1 STAFF_TOKEN=… npm run test:e2e` runs Playwright against the running stack.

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
