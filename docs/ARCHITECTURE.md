# Architecture

Status: P1 implements `web/`. P2 implements `api/`, `db/` and the local stack in `infra/`. P3 implements `engine/` (the art50 scanner, the queue worker, the sandboxed browser and the SSRF egress proxy), the engine routes and their authentication. P4 adds the deployment configuration (`infra/deploy/`, runbook in docs/DEPLOY.md), the backup restore drill, staff access to evidence and the CI security jobs.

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
| `engine/` | Python 3.12, Playwright (client only) | Your machine at launch | API only (never the database); scan targets only through the egress proxy |
| `engine/browser/` | Chromium with its own sandbox, served over the Playwright protocol | Next to the worker | The egress proxy only |
| `infra/` | docker compose, Dockerfiles (multi-arch amd64 + arm64) | Both | — |

## Web (P1)

- **Rendering:** every marketing page is prerendered at build time. Pages are **HTML-only** by default: Vike's `Page` env is `{ server: true, client: false }`, so they ship no JavaScript. Only `/contact/` hydrates, for the form. The mobile menu is a `<details>` element and needs no JavaScript.
- **Build step:** `scripts/postbuild.mjs` fails the build if any page contains inline executable script, a `<style>` element, a `style=""` attribute or an inline event handler. That keeps the CSP at `script-src 'self'; style-src 'self'` with no hashes or nonces.
- **Brand:** the official marks in `/brand/` are the source of truth. `npm run brand` copies them byte-for-byte, embeds them unchanged in the lockups (the wordmark is outlined), and renders them for the favicon set and the OG image. Tests enforce all of this.
- **Content:** copy lives in `src/i18n/en/*.ts`, articles in `src/content/resources/<lang>/*.md` (schema-checked). Turkish can be added as a parallel locale.

## AI assistant (behind `PUBLIC_ENV__ASSISTANT`, off by default)

A showcase of Article 50 done right. Not live: it needs the API server and the reviews in DEPLOY.md
("AI assistant go-live").

- **Flag:** `PUBLIC_ENV__ASSISTANT=1` builds `/assistant/`, `/assistant/how-it-works/`, the footer link
  "Ask our AI assistant" and the assistant's parts of the privacy and cookies pages. Without it, Vike
  never sees the assistant's pages (`vite.config.ts` sets `VIKE_CRAWL`) and postbuild fails on any trace
  of it. The API has its own switch, `CHAT_ENABLED` (default off).
- **Where it runs:** only on `/assistant/`. Marketing pages carry a plain link and no script.
  `/assistant/` renders the "AI assistant" label and the first message (the disclosure, in the page's
  language) at build time, with the input disabled; `/chat/start.js` (a few hundred bytes) shows
  "Start the assistant", and only that press loads `/chat/chat.js`, fetches the status and loads
  Cloudflare Turnstile. Only `/assistant/` gets the API origin and Turnstile in its CSP.
- **Scope:** answers only from `content/assistant/knowledge.md` (site copy plus a FAQ in which every
  entry records the owner's review and, for Article 50 entries, counsel's). The API compiles it in as
  data; out-of-scope and legal-advice questions get a polite refusal and `barbaros@actevidence.tech`.
  Production refuses to start (API) or build (web) while an entry is unreviewed.
- **Model:** Claude Sonnet 5 (`claude-sonnet-5`) through the Messages API over plain HTTPS
  (`api/src/chat/anthropic.rs`), streamed, low effort, the knowledge file and instructions served from
  the prompt cache. A `refusal` stop is never shown or signed.
- **Flow:** `GET /v1/chat/status` (switch, daily cap, Turnstile site key) → Turnstile →
  `POST /v1/chat/session` (signed 30-minute chat token) → `POST /v1/chat/messages` with the history
  (server-sent events: `delta`, then `done` with a signature over the reply, or `blocked`, `refused`
  or `error`).
- **Controls:** Turnstile before the first message; per-IP, global and per-conversation limits; message
  and conversation length caps; a hard daily spend cap (`CHAT_DAILY_SPEND_CAP_USD`, default $3): the
  worst case is reserved in `chat_usage` before each call and settled after it. At the cap the widget
  says the assistant is unavailable today and gives the email address.
- **Prompt injection:** visitor text only in `user` messages; the knowledge file escaped and wrapped as
  data; assistant turns in the history must carry the server's HMAC; a canary and instruction
  fingerprints stop a reply before any part of it is forwarded. Plumbing tests in `api/tests/chat_api.rs`;
  real-model checks in `api/tests/chat_live.rs` (manual `chat-live` workflow).
- **Privacy:** no transcripts and no message content in logs: `chat_usage` holds daily counts, tokens,
  money and error codes (13 months). The conversation lives in the tab's memory; our code stores nothing
  in the browser. Turnstile keeps one security entry in its own frame, only after "Start the assistant"
  (measured by `web/e2e/storage-inventory.e2e.ts`).

## API routes (P2)

The generated OpenAPI documents are in `api/openapi/public.json` and `api/openapi/staff.json`.

| Route | Listener | Purpose |
|---|---|---|
| `GET /v1/form-session` | public | Signed dwell token and CSRF token (and the Turnstile site key) |
| `POST /v1/review-requests` | public | Contact form. Stores a lead, an audit row and an outbox notification in one transaction |
| `POST /v1/scan-requests` | public | Request a scan of one public URL. Enters `pending_approval` and returns a status token |
| `GET /v1/scan-requests/{token}/status` | public | Coarse status only (received, in_review, completed, closed) |
| `GET /v1/chat/status`, `POST /v1/chat/session`, `POST /v1/chat/messages` | public | The AI assistant (above; off unless `CHAT_ENABLED=true`) |
| `GET /healthz`, `/readyz` | public | Liveness, and readiness (database reachable) |
| `GET /staff/v1/leads`, `POST /staff/v1/leads/{id}/status` | **staff** | Read leads (only here), set status |
| `POST /staff/v1/engagements`, `POST /staff/v1/engagements/{id}/end` | **staff** | Mark paying clients; the contract end starts the 12-month clock |
| `GET /staff/v1/scan-requests`, `POST /staff/v1/scan-requests/{id}/decision` | **staff** | The approval gate. Approving creates the queue job |
| `GET /staff/v1/review-queue`, `POST /staff/v1/findings/{id}/review` | **staff** | Human review of every finding |
| `GET /staff/v1/reports/{id}` | **staff** | Report retrieval (audit-logged) |
| `POST /staff/v1/scan-requests/{id}/reports`, `GET` same path | **staff** | Build a draft report from **approved** findings only (refused while any finding is undecided); list versions |
| `POST /staff/v1/reports/{id}/approve` | **staff** | Approve the draft whose content hash the reviewer presents |
| `POST /staff/v1/reports/{id}/release` | **staff** | Separate, explicitly confirmed release (`RELEASE <report id>` plus the content hash); one released version per request; audited; never automatic |
| `GET /staff/v1/findings/{id}/evidence`, `GET /staff/v1/evidence/{id}/content` | **staff** | A finding's evidence, and the bytes of a masked screenshot (hash re-checked). Every call audit-logged (P4) |
| `POST /staff/v1/retention/run` | **staff** | Run the retention purge now (it also runs daily) |
| `POST /v1/engine/jobs/claim`, `/{id}/heartbeat`, `/{id}/complete`, `/{id}/fail` | public (engine token) | Engine queue operations (P3). The heartbeat also hands out navigation slots |
| `GET`/`POST /staff/v1/engine-credentials`, `POST /staff/v1/engine-credentials/{id}/revoke` | **staff** | Register, list and revoke engine public keys (P3) |

The public listener sits behind Cloudflare Tunnel. The staff listener is published on loopback and served on the tailnet by `tailscale serve`; it has no CORS and answers 404 to anything carrying Cloudflare's headers. Staff routes do not exist on the public listener (tested).

## Data model (P2)

Tables: `leads`, `scan_requests`, `scan_jobs`, `findings`, `evidence`, `reports`, `audit_log` (append-only), `rate_limits`, and (P3) `engine_credentials`, `engine_token_jtis` (token replay cache) and `host_navigations` (the shared politeness clock).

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
- `ae_api_engine` (P3) is used by the API's engine routes. It can execute the queue functions (`app.claim_scan_job` and friends, `SECURITY DEFINER`, each checking the caller's lease) and nothing else: it cannot select from or write to any table.
- There is no database role for the engine itself: the engine never connects to the database.
- The audit log is append-only, enforced by a trigger that also stops the owner.

## Local development (P2–P3)

- **With Docker:** `./infra/dev-secrets.sh`, then `docker compose -f infra/compose.yml up -d --build --wait`. The compose file runs:
  - PostgreSQL 18 (TLS 1.3, `hostssl` only, private CA);
  - the migration job;
  - the API (public listener on `127.0.0.1:8080`, staff listener on `:8081`);
  - Mailpit (`http://127.0.0.1:8025`).
  Then `cd web && PUBLIC_ENV__API_BASE=http://127.0.0.1:8080 npm run build && npm run preview`.
- **Engine:** build the images (`docker compose -f infra/compose.yml -f infra/compose.engine.yml build`), run `./infra/engine-credential.sh` (a local key, registered with the local API), then `docker compose -f infra/compose.yml -f infra/compose.engine.yml up -d --wait`. An existing local database from before P3 lacks the `ae_api_engine` role: recreate it with `docker compose -f infra/compose.yml down -v` (the bootstrap runs only on an empty data directory).
- **Without Docker:** run a PostgreSQL 18, apply `db/bootstrap/*.sql` as a superuser, run `actevidence-api migrate`, then `actevidence-api serve`. `api/README.md` lists the environment variables.
- **Tests:**
  - `cd api && DATABASE_URL=postgres://<superuser>@…/actevidence cargo test`. The integration tests create a database per test and run as the real roles.
  - `cd web && E2E_API=1 STAFF_TOKEN=… npm run test:e2e` runs Playwright against the running stack.
  - `cd engine && .venv/bin/pytest` (engine/README.md). `./infra/engine-e2e.sh` runs the engine end to end on the stack with `infra/compose.e2e.yml`.

## Queue (P3)

The queue lives in PostgreSQL and is only reachable through the API (`db/migrations/20260926000001_engine.sql`).

- **Claiming a job:** `POST /v1/engine/jobs/claim` calls `claim_scan_job(owner, lease)`, where the owner is `<credential id>:<worker id>`. It takes the oldest queued job whose `run_after` has passed, with `FOR UPDATE SKIP LOCKED`, and only jobs whose request staff approved (the approval creates the job) and did not close.
- **One job per host:** a partial unique index allows one `running` job per host, so two workers never scan the same site at once. A worker that loses that race simply gets the next job.
- **Liveness:** the worker heartbeats every 30 seconds; the lease is 120 seconds. Expired leases are reaped when the next claim runs: back to the queue with exponential backoff, or `failed` after `max_attempts` (3). A worker that lost its lease can no longer heartbeat, complete or fail the job.
- **Politeness:** before each top-level request (robots.txt, the page load) the worker asks for a navigation slot with `heartbeat {navigation: true}`. The API grants one per host per second across every worker (`host_navigations`, "www." ignored), or answers how long to wait. The browser's subresources are not throttled (decided 2026-09-24).
- **Completion:** `complete` validates the payload in the API (enums, lengths, control characters, PNG screenshots of at most 2 MB whose SHA-256 matches and which must be masked, the engine's own invariants, and no legal-conclusion words), then writes findings and evidence in one transaction. Every finding is `pending_review`; the request moves to `in_review`, and an audit row is written. The payload cannot set a review status.
- **Failure:** `fail` takes an error code (`[a-z_]`, never page text) and whether to retry. Retries back off; a job that fails for good leaves its request `in_review`, so staff see it. Nothing is sent to the requester either way.

## Engine authentication (P3)

The engine is an outbound-only client of the API with the narrowest scope.

- **Credential:** an Ed25519 key pair generated on the engine machine (`actevidence-engine keygen`). Only the public key is registered, as a PASERK `k4.public.…` string through `POST /staff/v1/engine-credentials`, into `engine_credentials` (id, public key, scopes, `not_after`, `revoked_at`, `last_used_at`). The private key never leaves the engine machine.
- **Scopes:** `jobs:claim`, `jobs:heartbeat`, `jobs:complete`, `jobs:fail` (a credential can be limited to a subset). Nothing else: the engine cannot read leads, other jobs, reports or staff endpoints, and the routes run as a database role that cannot either.
- **Tokens:** for each request, the engine mints a PASETO v4.public token. The footer carries the credential id (`{"kid": …}`); the payload carries `iss`, `aud=api.actevidence.tech`, `iat`/`nbf`/`exp` (at most 60 seconds apart), a random 16-byte `jti`, one `scope`, and the HTTP method (`htm`) and path (`htu`) it is for. The API (`api/src/engine_auth.rs`, pasetors for the signature) checks the signature against the registered key, the lifetime, expiry and clock skew (30 s), audience and issuer, that the scope matches the route and the credential, the method and path binding, and records the `jti` (a replay is refused). Every refusal is a generic 401; the reason is logged.
- **Interop:** `shared/engine-token-vector.json` is minted by the Python engine (deterministic Ed25519) and verified by the Rust tests.
- **Rotation:** register the new key, switch the engine over, then revoke the old one. Credentials expire (`not_after`, at most 90 days).
- **Revocation:** `POST /staff/v1/engine-credentials/{id}/revoke`. It takes effect on the next request.
- **Defence in depth (optional):** Cloudflare Access with a service token in front of `/v1/engine/*`.

## Engine (P3)

Three containers (`infra/compose.engine.yml`):

- **`engine-worker`** (`engine/`, Python 3.12): claims jobs, drives the browser over the Playwright protocol, masks staff names, posts results. Networks: `browser` (internal) and one with a route to the API.
- **`browser`** (`engine/browser/`): Chromium launched by the container itself with its sandbox on and the proxy fixed (`<-loopback>`, so nothing bypasses it). Non-root, read-only, no capabilities, `no-new-privileges`, memory, CPU and PID limits, and `infra/engine/seccomp-chromium.json` (Docker's default seccomp profile plus the four namespace syscalls Chromium's sandbox needs). It refuses to start unless its renderer is in its own PID and user namespaces. Network: `browser` only, which is internal: the proxy is the only thing it can reach. A fresh browser context per job.
- **`egress-proxy`** (`engine/src/actevidence_engine/egress/`, standard library only): the enforcing SSRF control. See docs/SECURITY.md (B6).

The worker never launches a browser, and the batch command (`actevidence-engine art50-scan`) uses the same containers.

## Moving the engine to the server later

The worker only ever talks to the API over HTTPS, so moving it is configuration only:

1. **Server size:** upgrade to CX33 (8 GB). A CX23 has too little headroom for Chromium next to PostgreSQL.
2. **Start it:** enable the `engine` profile in `infra/compose.yml` on the server. It uses the same three containers and the same networks.
3. **Point it at the API:** set `ENGINE_API_BASE=http://api:8080` (the internal network), or keep going through the tunnel.
4. **Register a new credential** for the server-side worker and revoke the laptop one.

The browser and egress-proxy containers keep the same isolation: no route to the database network, and egress only through the proxy.
