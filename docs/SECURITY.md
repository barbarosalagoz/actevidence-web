# Security

**Target:** OWASP ASVS 5.0.0, Level 2. Current phase: **P3** (engine, queue, SSRF egress proxy and browser sandbox).

This document records what is implemented, what is tested and what remains. It is not a claim that the system is "secure". It is updated with every phase: P1 is the web site; P2 adds the API and database; P3 the engine and queue; P4 hardening, CI security jobs and deployment.

**Reporting:** send security reports to `hello@actevidence.tech` (see `/.well-known/security.txt`).

## 1. Threat model

### Assets

| # | Asset | Why it matters |
|---|---|---|
| A1 | Lead data (names, work emails, company details, messages) | Personal data under GDPR (and KVKK) |
| A2 | Scan evidence (masked screenshots, page text, signals) and draft findings | Can contain third-party personal data (staff names, avatars); unreviewed findings could mislead if leaked |
| A3 | Released reports | Confidential to the client; integrity matters |
| A4 | Secrets: Turnstile secret, CSRF/dwell signing key, DB role passwords, Cloudflare Tunnel token, R2 token, backup passphrase, engine private key, staff tokens | Compromise enables impersonation or data access |
| A5 | Website integrity (content, CSP, brand) | Defacement or script injection harms visitors and trust |
| A6 | Availability of the form and the API | Lost leads; cost |
| A7 | Our reputation as a polite scanner | The scanner must not become an attack or abuse tool |

### Actors

- **Anonymous visitors and bots:** spam, credential stuffing (there are no logins), scraping, DoS.
- **Malicious scan requester:** tries to make the engine fetch internal addresses (SSRF), scan third parties at volume, or exfiltrate data through reports.
- **Hostile target website:** a page designed to attack the browser, for example a Chromium exploit, drive-by download, crafted redirects, or a huge response.
- **Compromised engine machine** (your laptop or WSL): can steal the engine key.
- **Staff-account compromise, or insider error.**
- **Supply chain:** npm, crates.io, PyPI, container images, GitHub Actions.
- **Infrastructure providers:** Cloudflare, Hetzner, Tailscale, GitHub. Trusted, under data processing agreements.

### Trust boundaries

| # | Boundary | Controls |
|---|---|---|
| B1 | Visitor browser → Cloudflare static site | TLS/HSTS, strict CSP, no inline code, zero JavaScript on HTML-only pages |
| B2 | Browser (`/contact/`) → API through Cloudflare Tunnel | CORS for our origin only, CSRF token, Turnstile, honeypot, signed dwell token, body limits, validation, rate limits |
| B3 | Cloudflare → VPS | Outbound-only `cloudflared` tunnel; no open inbound ports; host firewall default-deny |
| B4 | API → PostgreSQL | Private network, TLS (`verify-full`), least-privilege roles, parameterised queries only (sqlx compile-time checked) |
| B5 | Engine → API | Outbound HTTPS; Ed25519-signed short-lived tokens, scoped to the four queue operations, revocable |
| B6 | Engine worker → browser → egress proxy → internet | Chromium with its own sandbox in a container (non-root, read-only, no capabilities, seccomp, limits), which refuses to start if the sandbox is not active; its internal network reaches only the proxy; the proxy blocks private, loopback, link-local, CGNAT, metadata and reserved ranges (IPv4 and IPv6), internal names and ports other than 80/443, pins DNS per connection and checks every hop |
| B7 | Staff → staff listener | Tailnet only (device identity plus ACL); bearer token now, passkeys later |
| B8 | Server → R2 backups | Client-side AES-256 encryption before upload; bucket-scoped token |
| B9 | CI → repository and artifacts | Actions pinned by SHA, least-privilege `permissions`, gitleaks, name guard, audits |

### Top risks and mitigations

| Risk | Mitigation | Status |
|---|---|---|
| **SSRF through scan requests** (internal IPs, metadata, DNS rebinding, redirects to private hosts) | Staff approval before any scan. A URL pre-check in the API (http/https only, ports 80/443, resolve and reject private ranges). All engine egress goes through a proxy that pins the resolved IP and re-checks every connection and redirect hop, with caps on redirects (5), response size and time | **Implemented and tested (P3)**: 86 proxy and policy tests, a hostile page in real Chromium, and the compose end-to-end test |
| **Browser exploit from a hostile page** | Chromium in its own container, with its own sandbox on (renderers in separate user and PID namespaces, seccomp-BPF): non-root, read-only filesystem, no capabilities, `no-new-privileges`, a seccomp profile that is Docker's default plus four namespace syscalls, memory/CPU/PID limits, a fresh context per job, 45 s per site. No database network, no secrets inside. Egress only through the proxy | **Implemented and tested (P3)**; the container checks its own sandbox at start |
| **Scanner abuse against third parties** | Staff approval gate; per-domain and per-IP rate limits; robots.txt respected; 1 navigation per second per domain, enforced by the API across all workers; one running job per host; no form submission, logins or typing | **Implemented and tested (P2–P3)** |
| **Unreviewed or incorrect findings reaching a client** | Human review gate: findings start `pending_review`, only approved findings go into a report, release is manual, nothing is sent automatically. Banned-words validator (no legal conclusions) in the engine and again in the API; "unknown" instead of guessing | **Implemented and tested (P2–P3)** |
| **Spam and lead-form abuse** | Turnstile checked on the server (action + hostname), honeypot, signed dwell token (≥ 3 s, single use), CSRF token, per-IP rate limit, 16 KB body limit | **Implemented and tested (P2)** |
| **XSS or script injection on the site** | React escaping; build fails on any inline script, style or handler; CSP `script-src 'self'` with no `unsafe-inline`/`unsafe-eval`; raw-HTML use limited to build-time trusted content and flagged by lint | **Implemented and tested (P1)** |
| **Engine key theft** | Key only on the engine machine (file `0600`, refused if others can write it). Tokens expire in 60 s, are single-use, bound to one method and path, and scope-limited (the engine cannot read leads or reports). Revocation and rotation through the staff API. Optional Cloudflare Access service token in front (P4) | **Implemented and tested (P3)** |
| **Database exposure** | Never published (internal network); TLS 1.3 only; least-privilege roles, tested per role; no engine database access (the engine routes' role can only execute the queue functions); encrypted backups | **P2–P3 implemented** (backups P4) |
| **Leaked secrets in the repository** | Secrets only from environment or secret files; gitleaks on the full history in CI | **gitleaks implemented (P1)**; more in P4 |
| **Supply chain** | Exact version pins and lockfiles, Dependabot, npm audit (P1). cargo audit/deny, pip-audit, SBOM, CodeQL, Semgrep, Trivy (P4) | Partial (P1) |
| **Old brand name leaking** | `scripts/name-guard.sh` scans the tree, file names, refs, full history and build artifacts in CI | **Implemented and tested (P1)** |
| **Loss of data** | pgBackRest with point-in-time recovery to R2, encrypted; restore drill in CI | P4 |

## 2. ASVS 5.0 Level 2 mapping

**Status key:** ✅ implemented and tested · 🟡 partly implemented · 📋 planned (phase) · n/a not applicable.

| Chapter | Requirement area | How | Status |
|---|---|---|---|
| V1 Encoding and sanitisation | Output encoding, safe HTML | React escaping. Raw HTML only for build-time Markdown and JSON-LD (escaped `<`). NFC normalisation and removal of control, zero-width and bidi characters on every text field. sqlx compile-time checked, parameterised queries only (dynamic SQL is rejected by sqlx 0.9 unless explicitly audited; none is used). Plain-text notification email | ✅ P2 |
| V2 Validation and business logic | Input validation, anti-automation | Identical rules in the browser (`web/src/lib/form/schema.ts`) and the server (`api/src/validation.rs`), enforced by shared cases (`shared/validation-cases.json`). DB CHECK constraints as a second layer. Per-IP and per-domain rate limits in PostgreSQL; honeypot; signed dwell token (≥ 3 s, single use); human approval gate before any scan | ✅ P2 |
| V3 Web frontend security | CSP, HSTS, framing, content types, cross-origin | CSP without `unsafe-inline`; HSTS `max-age=63072000; includeSubDomains; preload`; `frame-ancestors 'none'` + XFO; nosniff; Referrer-Policy; Permissions-Policy; COOP/CORP; security.txt. Verified by e2e tests | ✅ P1 |
| V4 API and web service | CORS, content types, body limits, OpenAPI | CORS for our origin only (no credentials); server-side Origin check; JSON only (415); 16 KB limit (413); 15 s timeout; CSRF token in a custom header; OpenAPI generated from code (`api/openapi/*.json`, drift-checked in CI); generic error bodies | ✅ P2 |
| V5 File handling | Uploads, stored files | No user uploads. Screenshots are produced by the engine; the API accepts only PNGs of at most 2 MB whose SHA-256 matches and which are marked masked, and stores them with their hash | ✅ P3 |
| V6 Authentication | Staff and engine authentication | Staff: tailnet-only listener plus bearer token; only its SHA-256 is configured, compared in constant time (P2 ✅); passkeys later (§4). Engine: Ed25519 key per credential, PASETO v4.public per request (P3 ✅) | 🟡 staff passkeys later |
| V7 Session management | Staff sessions | No public sessions in v1. Staff sessions designed with passkeys (§4) | 📋 later |
| V8 Authorisation | Least privilege | Five database roles. `ae_api_public` can insert submissions but cannot read them; `ae_api_staff` has narrow column updates; `ae_maintenance` runs retention only. `ae_api_engine` can only execute the queue functions, each of which checks the caller holds the job's lease. Staff routes exist only on the tailnet listener. Engine tokens carry one of four scopes, and a credential can be limited further. All tested as the real roles (`api/tests/database.rs`, `api/tests/engine_api.rs`) | ✅ P3 |
| V9 Self-contained tokens | Dwell/CSRF tokens, engine tokens | Form session: HMAC-SHA-256, versioned, 3 s–2 h validity, CSRF bound to the same nonce, single use (`app.consume_nonce`). Engine: PASETO v4.public, 60 s at most, audience, issuer, scope, method and path binding, single-use `jti`; an interop vector minted by the Python engine is verified by the Rust tests | ✅ P3 |
| V10 OAuth and OIDC | — | Not used | n/a |
| V11 Cryptography | Algorithms, randomness | Vetted libraries only: RustCrypto `hmac`/`sha2`, `subtle` for constant-time comparison, OS randomness via `rand`, rustls (ring) for TLS. No custom crypto. Ed25519 engine keys and PASETO v4.public (pasetors in the API, pyseto and cryptography in the engine). AES-256 backups (P4) | 🟡 backups P4 |
| V12 Secure communication | TLS everywhere | Cloudflare TLS, HSTS. PostgreSQL: TLS 1.3 minimum, `hostssl` only (plain connections rejected by `pg_hba`, tested in CI), clients use `sslmode=verify-full` against a private CA | ✅ P2 (tunnel 📋 P4) |
| V13 Configuration | Secrets, hardening, dependencies | Secrets only from env or `*_FILE` (Docker secrets); the API refuses unsafe production config (Turnstile disabled, verify URL override, http origins, keys under 32 characters). gitleaks. Exact pins for crates, npm and images (tag + digest). Containers: non-root, read-only, `cap_drop: ALL`, `no-new-privileges`, limits; internal-only database and browser networks. Engine Python dependencies are hash-locked and installed as wheels only | ✅ P3 (image scanning 📋 P4) |
| V14 Data protection | Minimisation, retention, privacy | No analytics or cookies; nothing in browser storage (tested); IP stored only as an HMAC keyed hash; notification emails carry identifiers only (tested); retention per §3, automated and audited | ✅ P2 |
| V15 Secure coding and architecture | Dependencies, SBOM, static analysis | Lint and typecheck (P1). clippy `-D warnings`, cargo audit/deny, pip-audit, Semgrep, CodeQL, SBOM (P4) | 🟡 P1 |
| V16 Logging and error handling | Structured logs, no personal data | JSON logs with request ID and route template (never the raw URI); sensitive headers redacted; database error messages truncated; CI checks API logs contain no submitted personal data; append-only audit log (trigger blocks UPDATE, DELETE and TRUNCATE, even for the owner) | ✅ P2 |
| V17 WebRTC | — | Not used | n/a |

## 3. Data retention (decided 25 Sep 2026; wording subject to legal review)

| Data | Retention | Mechanism |
|---|---|---|
| Leads that do not become clients | 12 months after last activity | `app.purge_expired()`, daily (P2 ✅) |
| Scan data without an engagement (requests, jobs, findings, evidence, reports) | 6 months after the request was closed (or created, if never closed) | `app.purge_expired()` (P2 ✅) |
| Paying clients (engagement, its lead, reports, findings, evidence) | Contract term plus 12 months after `contract_end` | `engagements` record; `app.purge_expired()` (P2 ✅) |
| Audit log | 24 months; identifiers and rules only, no personal data | `app.purge_expired()` (P2 ✅) |
| Rate-limit counters, used nonces | 1 day / on expiry | `app.purge_expired()` (P2 ✅) |
| Sent notifications (no personal data) | 30 days | `app.purge_expired()` (P2 ✅) |
| Backups | About 4 weeks (4 full cycles) | pgBackRest retention (P4) |

Every purged lead, scan request and engagement gets its own `audit_log` row (`retention.purge`, entity id, rule), plus one `retention.run` summary per run. This is tested in `api/tests/database.rs`.

**Staff-name masking (approved, implemented in P3):** the engine replaces staff names in chat greetings with `[name]` (in the greeting, header and launcher text, the finding sentence and the evidence file) and blacks them out in screenshots; if a name's position cannot be found, the whole greeting and header are blacked out, and if that fails no screenshot is kept. When a greeting looks personal but no name can be detected, the finding is stored with `name_detection = needs_review`, and it is shown to staff before anything else (the review queue sorts it first). Rules and limits: docs/ART50_SCAN.md.

## 4. Staff access plan

In this phase there is **no public admin UI**.

- **Now:** staff endpoints run on a separate listener reachable only over the tailnet, with a bearer token loaded from a secret file and compared in constant time. Every staff action is written to `audit_log`.
- **Next: passkeys (WebAuthn).**
  1. A `staff_users` table and a `webauthn_credentials` table.
  2. Registration by invitation link, one-time and short-lived.
  3. Login with a passkey (`webauthn-rs`), user verification required.
  4. Session cookie `__Host-` prefixed, `Secure`, `HttpOnly`, `SameSite=Strict`, idle timeout 30 minutes, absolute timeout 8 hours.
  5. Re-authentication before releasing a report or revoking credentials.
  6. At least two passkeys per staff member, for recovery.
  7. The UI stays on the tailnet-only listener.

## 5. What is implemented and tested in P1

- **CSP audit:** the build fails if any page needs inline script, style, `style=""`, event handlers or `javascript:` URLs (`web/scripts/html-audit.mjs`, unit-tested). e2e tests assert the CSP header has no `unsafe-inline` or `unsafe-eval`, and that there are no CSP violations or console errors on any page.
- **Scripts:** HTML-only pages load **zero scripts** (e2e). No third-party requests on any page (e2e).
- **Headers:** HSTS (preload-ready), frame-ancestors/XFO, nosniff, Referrer-Policy, Permissions-Policy, COOP/CORP, all asserted in e2e. `security.txt` is published.
- **Accessibility:** axe WCAG 2.2 A/AA passes on all 12 routes. The mobile menu works without JavaScript and by keyboard.
- **Privacy:** nothing is written to cookies, localStorage or sessionStorage by the form (e2e).
- **Repository hygiene:** gitleaks over the full history, and the name guard over the tree, history and build output (both in CI). All dependencies are pinned exactly. GitHub Actions are pinned by commit SHA with `contents: read`.

## 6. Implemented and tested in P2

- **Tests:** 30 Rust tests (`cargo test`). The integration tests run on a fresh database per test, connecting as the real roles (`SET ROLE`). They cover:
  - every rejection branch: origin, content type, size, JSON, honeypot, CSRF, dwell time, replay, validation codes, rate limits per IP and per domain;
  - Turnstile success and fail-closed behaviour, against a mock siteverify;
  - SSRF pre-checks: metadata IP, loopback, private DNS answers, ports, schemes, credentials;
  - CORS;
  - staff authentication and the approval gate;
  - the privilege boundaries for each role;
  - the append-only audit log;
  - every retention rule and its audit rows.
- **Real stack:** Playwright runs against the full stack (site, API, PostgreSQL with TLS, Mailpit). It checks storage, notifications without personal data, server-side dwell enforcement, the contact CSP and the staff-listener separation. CI runs it on docker compose.

## 7. Implemented and tested in P3

- **Tests:** 49 Rust tests (19 new) and 249 engine tests (`engine/tests`; 88 migrated with the scanner, 161 new). They cover:
  - **engine tokens:** every claim (audience, issuer, lifetime, expiry, clock skew, scope, method and path binding, jti format), signatures from another key, forged footers, replay, unknown, expired and revoked credentials, credentials limited to some scopes; the shared interop vector;
  - **the queue:** only staff-approved jobs are claimed; one running job per host; leases belong to one worker (and one credential); navigation slots are shared by every worker (1 per second per host, "www." ignored); completion validation (unmasked or oversized screenshots, hash mismatch, non-PNG, the "absent" and finding-sentence invariants, legal-conclusion words, unknown fields, control characters, oversized bodies); retries with backoff, final failure, lease reaping;
  - **privileges:** the engine role cannot read or write any table or run anything but the queue functions; the public and staff roles cannot run the queue;
  - **SSRF:** the address policy (IPv4 and IPv6, NAT64, 6to4, mapped, Teredo, ULA, metadata addresses of the major clouds), internal names, ports; the proxy against real sockets: private destinations, redirects to private addresses (refused at the next hop), DNS rebinding (the internal server receives nothing), DNS pinning (one lookup per connection, only checked addresses dialled), mixed answers, CONNECT, Host-header tricks, response and idle caps, logs without paths; a hostile page in real Chromium (subresources, frames, fetch, redirects) and a full scan through the proxy;
  - **masking:** names in five languages, what must not be masked (AI products, AI wording, greetings), `needs_review`, and in real Chromium a pixel check that a name drawn in pure green leaves no green pixel in the saved screenshot, including the fallback path;
  - **the worker:** API navigation slots, payloads, job target checks, error codes without page text.
- **End to end (CI job `engine-e2e`):** the compose stack plus the three engine containers and a fixture site. Three approved scans run through the worker, the sandboxed browser and the proxy. The script checks the stored finding (pending review, name masked in text and screenshot), that a canary service received nothing from a hostile page or a redirect, the proxy's refusals, network isolation between containers (the browser reaches only the proxy; neither the worker nor the proxy reaches PostgreSQL), the audit rows, and that no staff name appears in any log.
- **Sandbox:** the browser container starts only if its renderer is in its own PID and user namespaces under seccomp; under Docker's default seccomp profile Chromium does not start at all (checked by hand; there is no fallback to `--no-sandbox`).

## 8. Known gaps (after P3)

- **Staff review of evidence:** screenshots and signals are stored, but the staff API has no endpoint to fetch them yet; reviewers need one before findings are reviewed at volume.
- **Name detection** is rule-based (docs/ART50_SCAN.md, "Known limits"). The review gate is what stops a missed name from leaving the system.
- **Egress proxy DNS** uses the container's resolver (Docker's, forwarding to the host's). Answers are checked and pinned per connection, but there is no DNSSEC validation or fixed upstream resolver.
- **Browser image size:** the official Playwright image (about 3.5 GB) also ships Firefox and WebKit.
- **Turnstile widget:** the browser side of the widget is exercised against Cloudflare only after deployment (P4). Server-side verification is tested with a mock.
- **Security CI jobs:** cargo audit/deny, pip-audit, Semgrep, CodeQL, Trivy and the SBOM arrive in P4.
- **Deployment:** Cloudflare Tunnel, Tailscale, host hardening and backups are documented but not provisioned (P4).
- **npm install scripts:** allowed only for `esbuild` and `workerd` (build tools, `allowScripts` in `web/package.json`).
