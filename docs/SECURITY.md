# Security

**Target:** OWASP ASVS 5.0.0, Level 2.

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
| **Spam and lead-form abuse** | Turnstile checked on the server (action + hostname), honeypot, signed dwell token (≥ 3 s), CSRF token, per-IP rate limit, 16 KB body limit | P1 client validation; server side in P2 |
| **XSS or script injection on the site** | React escaping; build fails on any inline script, style or handler; CSP `script-src 'self'` with no `unsafe-inline`/`unsafe-eval`; raw-HTML use limited to build-time trusted content and flagged by lint | **Implemented and tested (P1)** |
| **Engine key theft** | Key only on the engine machine (file `0600` or OS keyring). Tokens expire in 60 s and are scope-limited (the engine cannot read leads or reports). Revocation and rotation. Optional Cloudflare Access service token in front | P3 |
| **Database exposure** | Never published; TLS; least-privilege roles; no engine database access; encrypted backups | P2 / P4 |
| **Leaked secrets in the repository** | Secrets only from environment or secret files; gitleaks on the full history in CI | **gitleaks implemented (P1)**; more in P4 |
| **Supply chain** | Exact version pins and lockfiles, Dependabot, npm audit (P1). cargo audit/deny, pip-audit, SBOM, CodeQL, Semgrep, Trivy (P4) | Partial (P1) |
| **Old brand name leaking** | `scripts/name-guard.sh` scans the tree, file names, refs, full history and build artifacts in CI | **Implemented and tested (P1)** |
| **Loss of data** | pgBackRest with point-in-time recovery to R2, encrypted; restore drill in CI | P4 |

## 2. ASVS 5.0 Level 2 mapping

**Status key:** ✅ implemented and tested · 🟡 partly implemented · 📋 planned (phase) · n/a not applicable.

| Chapter | Requirement area | How | Status |
|---|---|---|---|
| V1 Encoding and sanitisation | Output encoding, safe HTML | React escaping. Raw HTML only for build-time Markdown and JSON-LD (escaped `<`). Text-only notification email (P2) | 🟡 web ✅, API 📋 P2 |
| V2 Validation and business logic | Input validation, anti-automation | Shared field rules with length caps and control-character stripping (`web/src/lib/form/schema.ts`). Server re-validation, rate limits and human review gate in P2–P3 | 🟡 client ✅, server 📋 P2 |
| V3 Web frontend security | CSP, HSTS, framing, content types, cross-origin | CSP without `unsafe-inline`; HSTS `max-age=63072000; includeSubDomains; preload`; `frame-ancestors 'none'` + XFO; nosniff; Referrer-Policy; Permissions-Policy; COOP/CORP; security.txt. Verified by e2e tests | ✅ P1 |
| V4 API and web service | CORS, content types, body limits, OpenAPI | Strict CORS (our origin only); JSON only; 16 KB limit; OpenAPI generated from code; generic errors | 📋 P2 |
| V5 File handling | Uploads, stored files | No user uploads. Screenshots are produced by us, size-capped, stored with hashes | 📋 P3 |
| V6 Authentication | Staff and engine authentication | Engine: Ed25519/PASETO short-lived scoped tokens. Staff: tailnet plus token now, passkeys later (§4) | 📋 P2–P3 |
| V7 Session management | Staff sessions | No public sessions in v1. Staff sessions designed with passkeys (§4) | 📋 later |
| V8 Authorisation | Least privilege | Database roles; engine scopes; staff-only listener | 📋 P2–P3 |
| V9 Self-contained tokens | Dwell/CSRF tokens, engine tokens | HMAC-SHA-256 with expiry; PASETO v4.public with aud/exp/jti and replay cache | 📋 P2–P3 |
| V10 OAuth and OIDC | — | Not used | n/a |
| V11 Cryptography | Algorithms, randomness | Vetted libraries only (rustls, ring/`hmac`, ed25519-dalek); no custom crypto; AES-256 backups | 📋 P2–P4 |
| V12 Secure communication | TLS everywhere | Cloudflare TLS, HSTS; tunnel; PostgreSQL `verify-full` | 🟡 web ✅ |
| V13 Configuration | Secrets, hardening, dependencies | No secrets in repo or bundle (gitleaks); pinned versions; hardened containers | 🟡 P1 |
| V14 Data protection | Minimisation, retention, privacy | No analytics or cookies; nothing in browser storage (tested); IP stored only as keyed hash; retention below | 🟡 web ✅, retention jobs 📋 P2 |
| V15 Secure coding and architecture | Dependencies, SBOM, static analysis | Lint and typecheck (P1). clippy `-D warnings`, cargo audit/deny, pip-audit, Semgrep, CodeQL, SBOM (P4) | 🟡 P1 |
| V16 Logging and error handling | Structured logs, no personal data | JSON logs with request IDs, no personal data; append-only audit log; generic error responses | 📋 P2 |
| V17 WebRTC | — | Not used | n/a |

## 3. Data retention (proposed; to confirm with legal review)

| Data | Retention | Mechanism |
|---|---|---|
| Leads (form submissions) | 12 months after last contact, unless a contract follows | Nightly purge job on `retention_until` (P2) |
| Scan requests, jobs, findings, evidence (including screenshots) | 6 months after the report is released or the request is closed | Nightly purge (P3) |
| Released reports | For the duration of the engagement plus the statutory period for business records | Manual review |
| Audit log | 24 months, no personal data | Partition drop |
| IP-derived data | Keyed hashes only, for rate limiting; windows of 24 hours or less | Automatic expiry |
| Backups | About 4 weeks (4 full backup cycles) | pgBackRest retention |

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

## 6. Known gaps (P1)

- **No server side yet.** Spam protection, rate limiting and data storage start in P2. Until then the form never sends anything, and says so.
- **Cloudflare configuration** (WAF rules, Tunnel, Access) is documented but not provisioned.
- **npm install scripts** are allowed only for `esbuild` and `workerd` (build tools, `allowScripts` in `web/package.json`).
