# Security

**Target:** OWASP ASVS 5.0.0, Level 2. Current phase: **P2** (API, database and the form end to end).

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
| B6 | Engine worker → browser → egress proxy → internet | Chromium isolated (non-root, read-only, seccomp, limits); the internal network reaches only the proxy; the proxy blocks private and metadata ranges and pins DNS |
| B7 | Staff → staff listener | Tailnet only (device identity plus ACL); bearer token now, passkeys later |
| B8 | Server → R2 backups | Client-side AES-256 encryption before upload; bucket-scoped token |
| B9 | CI → repository and artifacts | Actions pinned by SHA, least-privilege `permissions`, gitleaks, name guard, audits |

### Top risks and mitigations

| Risk | Mitigation | Status |
|---|---|---|
| **SSRF through scan requests** (internal IPs, metadata, DNS rebinding, redirects to private hosts) | Staff approval before any scan. A URL pre-check in the API (http/https only, ports 80/443, resolve and reject private ranges). All engine egress goes through a proxy that pins the resolved IP and re-checks every connection and redirect hop, with caps on redirects (5), response size and time | Design (P2–P3), implemented and tested in P3 |
| **Browser exploit from a hostile page** | Chromium in its own container: non-root, read-only filesystem, no capabilities, seccomp, resource and time limits, fresh context per job. No database network, no secrets inside. Egress only through the proxy | P3 |
| **Scanner abuse against third parties** | Staff approval gate; per-domain and per-IP rate limits; robots.txt respected; 1 navigation per second per domain; no form submission, logins or typing | P2–P3 |
| **Unreviewed or incorrect findings reaching a client** | Human review gate: findings start `pending_review`, only approved findings go into a report, release is manual, nothing is sent automatically. Banned-words validator (no legal conclusions); "unknown" instead of guessing | P2–P3 |
| **Spam and lead-form abuse** | Turnstile checked on the server (action + hostname), honeypot, signed dwell token (≥ 3 s, single use), CSRF token, per-IP rate limit, 16 KB body limit | **Implemented and tested (P2)** |
| **XSS or script injection on the site** | React escaping; build fails on any inline script, style or handler; CSP `script-src 'self'` with no `unsafe-inline`/`unsafe-eval`; raw-HTML use limited to build-time trusted content and flagged by lint | **Implemented and tested (P1)** |
| **Engine key theft** | Key only on the engine machine (file `0600` or OS keyring). Tokens expire in 60 s and are scope-limited (the engine cannot read leads or reports). Revocation and rotation. Optional Cloudflare Access service token in front | P3 |
| **Database exposure** | Never published (internal network); TLS 1.3 only; least-privilege roles, tested per role; no engine database access; encrypted backups | **P2 implemented** (backups P4) |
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
| V5 File handling | Uploads, stored files | No user uploads. Screenshots are produced by us, size-capped, stored with hashes | 📋 P3 |
| V6 Authentication | Staff and engine authentication | Staff: tailnet-only listener plus bearer token; only its SHA-256 is configured, compared in constant time (P2 ✅); passkeys later (§4). Engine: Ed25519/PASETO short-lived scoped tokens (P3) | 🟡 P2 |
| V7 Session management | Staff sessions | No public sessions in v1. Staff sessions designed with passkeys (§4) | 📋 later |
| V8 Authorisation | Least privilege | Four database roles. `ae_api_public` can insert submissions but cannot read them; `ae_api_staff` has narrow column updates; `ae_maintenance` runs retention only. Staff routes exist only on the tailnet listener. All tested as the real roles in `api/tests/database.rs`. Engine scopes in P3 | ✅ P2 (engine 📋 P3) |
| V9 Self-contained tokens | Dwell/CSRF tokens, engine tokens | Form session: HMAC-SHA-256, versioned, 3 s–2 h validity, CSRF bound to the same nonce, single use (`app.consume_nonce`). Engine: PASETO v4.public (P3) | ✅ P2 (engine 📋 P3) |
| V10 OAuth and OIDC | — | Not used | n/a |
| V11 Cryptography | Algorithms, randomness | Vetted libraries only: RustCrypto `hmac`/`sha2`, `subtle` for constant-time comparison, OS randomness via `rand`, rustls (ring) for TLS. No custom crypto. AES-256 backups (P4); Ed25519 engine keys (P3) | 🟡 P2 |
| V12 Secure communication | TLS everywhere | Cloudflare TLS, HSTS. PostgreSQL: TLS 1.3 minimum, `hostssl` only (plain connections rejected by `pg_hba`, tested in CI), clients use `sslmode=verify-full` against a private CA | ✅ P2 (tunnel 📋 P4) |
| V13 Configuration | Secrets, hardening, dependencies | Secrets only from env or `*_FILE` (Docker secrets); the API refuses unsafe production config (Turnstile disabled, verify URL override, http origins, keys under 32 characters). gitleaks. Exact pins for crates, npm and images (tag + digest). Containers: distroless non-root, read-only, `cap_drop: ALL`, `no-new-privileges`, limits; internal-only database network | ✅ P2 (image scanning 📋 P4) |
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

**Staff-name masking (approved):** the engine replaces staff names in chat greetings with `[name]` and blacks them out in screenshots. When a greeting looks personal but no name can be detected, the finding is stored with `name_detection = needs_review`, and it is shown to staff before anything else (P3).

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

## 7. Known gaps (after P2)

- **Engine:** the engine, its SSRF egress proxy and its sandbox arrive in P3. The API's SSRF check is a first line only.
- **Turnstile widget:** the browser side of the widget is exercised against Cloudflare only after deployment (P4). Server-side verification is tested with a mock.
- **Security CI jobs:** cargo audit/deny, pip-audit, Semgrep, CodeQL, Trivy and the SBOM arrive in P4.
- **Deployment:** Cloudflare Tunnel, Tailscale, host hardening and backups are documented but not provisioned (P4).
- **npm install scripts:** allowed only for `esbuild` and `workerd` (build tools, `allowScripts` in `web/package.json`).
