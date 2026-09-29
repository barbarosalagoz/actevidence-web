# Security

**Target:** OWASP ASVS 5.0.0, Level 2. **Status:** P4 (final before launch): everything built and tested
in CI; nothing provisioned yet. Deployment steps: [DEPLOY.md](DEPLOY.md).

This document records what is implemented, what is tested and what remains. It is not a claim that the
system is "secure". §8 lists every known gap; §7 the accepted exceptions process.

**Reporting:** send security reports to `hello@actevidence.tech` (see `/.well-known/security.txt`).

## 1. Threat model

### Assets

| # | Asset | Why it matters |
|---|---|---|
| A1 | Lead data (names, work emails, company details, messages) | Personal data under GDPR (and KVKK) |
| A2 | Scan evidence (masked screenshots, masked text, signals) and draft findings | Can contain third-party personal data (staff names, avatars) if masking misses; unreviewed findings could mislead if leaked |
| A3 | Released reports | Confidential to the client; integrity matters |
| A4 | Secrets: Turnstile secret, form signing and IP-hash keys, database passwords, tunnel credentials, R2 token, backup passphrase, engine private key, staff token, SMTP credentials, GHCR pull token | Compromise enables impersonation or data access |
| A5 | Website integrity (content, CSP, brand) | Defacement or script injection harms visitors and trust |
| A6 | Availability of the form and the API; the backups | Lost leads; lost data |
| A7 | Our reputation as a polite scanner | The scanner must not become an attack or abuse tool |

### Actors

- **Anonymous visitors and bots:** spam, scraping, DoS. There are no public logins.
- **Malicious scan requester:** tries to make the engine fetch internal addresses (SSRF), scan third parties at volume, or exfiltrate data through reports.
- **Hostile target website:** a page built to attack the browser (a Chromium exploit, drive-by download, crafted redirects, huge responses) or to probe the network behind it.
- **Compromised engine machine** (your laptop): can steal the engine key and use its four queue operations.
- **Staff-token theft, or insider error.**
- **Supply chain:** npm, crates.io, PyPI, container images, GitHub Actions.
- **Infrastructure providers:** Cloudflare, Hetzner, Tailscale, GitHub, the SMTP relay, Healthchecks.io. Trusted, under data processing agreements.

### Trust boundaries

| # | Boundary | Controls |
|---|---|---|
| B1 | Visitor browser → Cloudflare static site | TLS/HSTS, strict CSP, no inline code, zero JavaScript on HTML-only pages |
| B2 | Browser (`/contact/`) → API through Cloudflare Tunnel | CORS for our origin only, server-side Origin check, CSRF token, Turnstile, honeypot, signed dwell token, body limits, validation, rate limits |
| B3 | Cloudflare → server | Outbound-only tunnel whose ingress (in the repository, checked in CI) routes only `api.actevidence.tech` to the public listener; no inbound ports (cloud firewall with no rules, nftables default deny) |
| B4 | API → PostgreSQL | Internal network, TLS 1.3 (`verify-full`), five least-privilege roles, parameterised queries only (sqlx compile-time checked) |
| B5 | Engine → API | Outbound HTTPS; Ed25519-signed, 60-second, single-use tokens bound to method and path, scoped to the four queue operations, revocable; the routes' database role can only run the queue functions |
| B6 | Engine worker → browser → egress proxy → internet | Chromium with its own sandbox in a container (non-root, read-only, no capabilities, seccomp, limits) that refuses to start without the sandbox; its internal network reaches only the proxy; the proxy allows public addresses on ports 80/443 only, pins DNS per connection and checks every hop. The test-only allowlist works only in the proxy's e2e image |
| B7 | Staff → staff listener | Tailnet only (device identity plus ACL: only your devices, ports 22 and 8081); published on loopback and served by `tailscale serve`; refuses anything carrying Cloudflare's headers; bearer token (SHA-256, constant-time); every read of evidence and reports audited |
| B8 | Server → R2 backups | Client-side AES-256 encryption before upload; bucket-scoped token; restore drill in CI |
| B9 | CI → repository and artifacts | Actions pinned by SHA, least-privilege `permissions`, gitleaks, name guard, production guard, audits, SAST, image scans, SBOMs, Dependabot |
| B10 | Operator → server | SSH key-only, no root, `deploy` only, over the tailnet only; fail2ban |

### Top risks and mitigations

| Risk | Mitigation | Status |
|---|---|---|
| **SSRF through scan requests** (internal IPs, metadata, DNS rebinding, redirects to private hosts) | Staff approval before any scan; a URL pre-check in the API; all engine egress through a proxy that pins the resolved address and checks every connection and redirect hop, with caps on redirects (5), time and size. The test exception cannot be enabled in the production image (it refuses to start) | ✅ Tested (unit, real Chromium, compose end to end, production guard) |
| **Browser exploit from a hostile page** | Chromium's own sandbox inside a hardened container; no database network, no secrets; egress only through the proxy; fresh context per job; images scanned weekly | ✅ Tested; the container checks its own sandbox at start |
| **Scanner abuse against third parties** | Staff approval gate; per-domain and per-IP request limits; robots.txt; 1 navigation per second per host across all workers; one running job per host; no form submission, logins or typing | ✅ Tested |
| **Unreviewed or incorrect findings reaching a client** | Findings start `pending_review`; the payload cannot set a review status; legal-conclusion words refused by the engine and the API. Reports are built only from approved findings, and only once every finding has a decision (`app.build_report`). Approval needs the hash of the reviewed content. Release is a separate staff call that repeats the hash and the phrase `RELEASE <report id>`, allows one released version per request, and is audited. The staff role cannot write reports directly, no other role can build or release, and a trigger blocks any other transition, even for the owner. Nothing is sent automatically: delivery to the client stays manual | ✅ Tested (`api/tests/reports.rs`) |
| **Personal data in evidence** | Images and detected staff names blacked out; uncertain greetings `needs_review` and shown first; the database refuses unmasked screenshots; staff can view only masked screenshots, and every view is audited | ✅ Tested (name detection is rule-based: §8) |
| **Spam and lead-form abuse** | Turnstile (server-side), honeypot, dwell token, CSRF, per-IP limit, 16 KB body limit | ✅ Tested (widget: §8) |
| **XSS or script injection on the site** | React escaping; no inline code (build fails); CSP `script-src 'self'` | ✅ Tested |
| **Engine key theft** | Key only on the laptop (0600, refused if writable by others); short-lived, single-use, bound, scoped tokens; the engine can read nothing; revocation and rotation through the staff API | ✅ Tested |
| **Staff token theft** | Only reachable over the tailnet from your devices (ACL); hash stored, not the token; rotation in DEPLOY.md | 🟡 One shared token, no per-person identity (§8) |
| **Database exposure** | Internal network; TLS 1.3; least-privilege roles tested as the real roles; encrypted backups | ✅ Tested |
| **Test settings reaching production** | `scripts/prod-guard.sh`: configuration files, rendered compose files and built images; a self-test proves each check can fail | ✅ In CI |
| **Leaked secrets** | Secrets only in secret files (0400, owned by the reading container's user) or the environment's file variables; gitleaks on the full history | ✅ In CI |
| **Supply chain** | Exact pins and lockfiles (hash-locked for Python), images by digest; Dependabot; cargo audit/deny, pip-audit, npm audit, Semgrep, CodeQL, Trivy; SBOMs; no package managers in the browser runtime. Release images are signed keyless with Sigstore cosign (GitHub OIDC, `images.yml` on `v*` tags). `infra/deploy/verify-images.sh` refuses any image that is not digest-pinned and signed by that workflow on a release tag; `sync.sh` runs it before the server pulls | ✅ In CI (signing path proven on every PR that touches it: `signing-check.yml`) |
| **Loss of data** | WAL archiving (RPO about 5 minutes) with weekly full and daily differential backups to R2, encrypted; point-in-time restore drill in CI weekly; quarterly drill against R2 | ✅ Drill in CI (against R2 after launch) |
| **Undetected outage** | Heartbeat checks every 10 minutes (disk, containers, API, backup age), backup heartbeat, external uptime check | 📋 Configured, active after launch |
| **Old brand name leaking** | `scripts/name-guard.sh` on the tree, names, refs, full history and build output | ✅ In CI |

## 2. ASVS 5.0 Level 2 mapping

**Status key:** ✅ implemented and tested · 🟡 partly · 📋 needs a manual step at launch · n/a not applicable.

| Chapter | Requirement area | How | Status |
|---|---|---|---|
| V1 Encoding and sanitisation | Output encoding, injection | React escaping; raw HTML only for build-time Markdown and JSON-LD. NFC normalisation and removal of control, zero-width and bidi characters on every text field; control characters refused in engine payloads. sqlx compile-time checked, parameterised queries only (no dynamic SQL). Plain-text notification email. The engine never interpolates page content into commands or SQL | ✅ |
| V2 Validation and business logic | Input validation, anti-automation, business flow | Identical rules in browser and server (shared cases). DB CHECK constraints as a second layer (including "screenshots are masked"). Rate limits per IP and per domain; honeypot; dwell token. Business flow enforced in the database: approval before a job exists, one running job per host, lease ownership for every queue operation, findings always `pending_review` | ✅ |
| V3 Web frontend security | CSP, HSTS, framing, content types | CSP without `unsafe-inline`; HSTS (ramping up, §3a; no preload yet); `frame-ancestors 'none'`; nosniff; Referrer-Policy; Permissions-Policy; COOP/CORP; security.txt; the API's responses carry `default-src 'none'` and `no-store`. Verified by e2e tests | ✅ |
| V4 API and web service | CORS, content types, body limits, schema | CORS for our origin only; Origin check; JSON only (415); 16 KB limit (3 MB on the one engine completion route) (413); 15 s timeout; unknown JSON fields refused on engine bodies and credential registration (older staff bodies ignore them); OpenAPI generated from code and drift-checked; generic error bodies | ✅ |
| V5 File handling | Stored and served files | No user uploads. Screenshots: PNG only, at most 2 MB, SHA-256 checked on arrival and again before serving, must be masked (API and database); served only on the staff listener as `image/png` with nosniff and `no-store` | ✅ |
| V6 Authentication | Staff and service authentication | Engine: Ed25519 key per credential, PASETO v4.public per request, expiry at most 90 days, revocation (✅). Staff: tailnet device identity plus ACL, then one bearer token (SHA-256, constant-time). No per-person accounts or MFA of our own; passkeys designed (§4) | 🟡 staff |
| V7 Session management | Sessions | No sessions: the site has no logins, the engine and staff send a credential with every request. Passkey sessions designed (§4) | n/a now |
| V8 Authorisation | Least privilege, object-level access | Five database roles tested as the real roles; the engine's role executes only the queue functions, each checking the lease owner (`credential:worker`); token scopes per operation; staff routes only on the staff listener, which also refuses Cloudflare-forwarded requests; reports are created and changed only through `build_report`, `approve_report` and `release_report`, which only the staff role can run | ✅ |
| V9 Self-contained tokens | Integrity, expiry, audience, replay | Form session: HMAC-SHA-256, 3 s–2 h, CSRF bound to the nonce, single use. Engine: PASETO v4.public with audience, issuer, scope, method and path binding, 60 s at most, single-use `jti`; cross-language interop vector | ✅ |
| V10 OAuth and OIDC | — | Not used | n/a |
| V11 Cryptography | Algorithms, keys, randomness | Vetted libraries only (RustCrypto, `subtle`, rustls, pasetors, pyseto, cryptography, pgBackRest's AES-256-CBC); OS randomness; no custom crypto. Keys and passphrases generated with 288 bits of randomness (`actevidence-secrets`) | ✅ |
| V12 Secure communication | TLS | Cloudflare edge TLS (Full strict) and HSTS; tunnel to Cloudflare is TLS; PostgreSQL TLS 1.3 `hostssl` only with `verify-full` (plain refused, tested); pgBackRest to R2 over verified TLS; SMTP over TLS (smtps). Inside the Docker networks: HTTP between the tunnel and the API, and between engine containers (internal networks, accepted in security/exceptions.yml for the latter) | ✅ |
| V13 Configuration | Secrets, hardening, build and deploy | Secrets as files (0400, per-container owner), never in images or the environment; the API refuses unsafe production settings; the production guard keeps test settings out of production configs and images; containers read-only, non-root (PostgreSQL included), no capabilities, `no-new-privileges`, limits; distroless runtimes for the API, the worker and the egress proxy (no shell, no package manager); images pinned by digest and multi-arch, release images signed with cosign (keyless) and verified before the server pulls them; host baseline generated from reviewed files and checked in CI | ✅ |
| V14 Data protection | Minimisation, retention, sensitive data | No analytics or cookies; nothing in browser storage; IPs only as keyed hashes; notification emails carry identifiers only; staff names masked in evidence; retention automated and audited (§3); backups encrypted before leaving the server | ✅ |
| V15 Secure coding and architecture | Dependencies, SBOM, static analysis | clippy `-D warnings`, ruff, TypeScript strict; cargo audit and deny (licenses included), pip-audit, npm audit, Semgrep, CodeQL (security-extended), Trivy; CycloneDX SBOMs per image and for the source; Dependabot; accepted exceptions with expiry (§7) | ✅ |
| V16 Logging and error handling | Security logging, no personal data | JSON logs with request IDs and route templates; sensitive headers redacted; no personal data in API logs (CI) or engine logs (end-to-end test); append-only audit log for every staff action and every evidence or report read, retained 24 months; token refusals logged with a reason. Container logs rotate locally; no central log store (§8) | 🟡 central logs |
| V17 WebRTC | — | Not used (WebRTC is limited to proxied UDP in the scanner's browser) | n/a |

## 3. Data retention (decided 25 Sep 2026; wording subject to legal review)

| Data | Retention | Mechanism |
|---|---|---|
| Leads that do not become clients | 12 months after last activity | `app.purge_expired()`, daily |
| Scan data without an engagement (requests, jobs, findings, evidence, reports) | 6 months after the request was closed (or created, if never closed) | `app.purge_expired()` |
| Paying clients (engagement, its lead, reports, findings, evidence) | Contract term plus 12 months after `contract_end` | `engagements` record; `app.purge_expired()` |
| Audit log | 24 months; identifiers and rules only, no personal data | `app.purge_expired()` |
| Rate-limit counters, nonces, engine token ids, navigation timestamps | 1 day / on expiry | `app.purge_expired()` |
| Sent notifications (no personal data) | 30 days | `app.purge_expired()` |
| ActEvidence Verified index (public ID, PDF hash, transaction hash, anchor time, status, anchor history) | Indefinitely; never purged (a purged report only unlinks it) | Not in `app.purge_expired()`; triggers stop deletion (docs/VERIFIED.md) |
| Issued report PDF bytes | No automatic purge until a contractual retention period is defined; erased earlier on a documented legal reason (for example a data subject's request), keeping the hash and the anchor | `app.report_files`, immutable; `app.erase_report_content()` (staff, reason required) |
| Backups | About 4 weeks (4 full cycles) | pgBackRest `repo1-retention-full=4` |
| Engine batch runs (outreach dry runs) | While the findings are live, then deleted by hand | docs/ART50_SCAN.md |

Every purged lead, scan request and engagement gets its own `audit_log` row, plus one summary per run
(tested in `api/tests/database.rs`). Data in backups expires with the backups (about 4 weeks later).

**Staff-name masking (approved):** names become `[name]` in every stored text and are blacked out in
screenshots; if a name cannot be located, the whole greeting and header are blacked out, and if that
fails no screenshot is kept. A greeting that looks personal without an isolable name is stored with
`name_detection = needs_review` and shown first. Rules and limits: docs/ART50_SCAN.md.

## 3a. HSTS ramp (decided 28 Sep 2026)

HSTS is set by the site's own headers (`web/public/_headers`), live since 26 September 2026 at
`max-age=86400` without `includeSubDomains` or `preload`. It goes up one step at a time, each after a
clean period at the previous one (no HTTPS errors, no subdomain that needs plain HTTP):

| Step | `max-age` | Earliest |
|---|---|---|
| 1 (now) | 86400 (1 day) | 26 Sep 2026 |
| 2 | 604800 (1 week) | after one clean week |
| 3 | 2592000 (1 month) | after one clean month at step 2 |
| 4 | 31536000 (1 year), with `includeSubDomains` | after one clean month at step 3 |

**Preload** only after step 4, and only once every subdomain is confirmed to serve HTTPS: it is hard to
undo and binds every subdomain. Each step is a one-line change to `_headers` and a redeploy
(docs/DEPLOY.md).

## 3b. Third-party requests from the website (decided 29 Sep 2026)

The site makes no third-party requests: fonts, scripts and images are served from actevidence.tech, and
every page's CSP has `connect-src 'self'`. The exceptions, each limited to the pages that need it by a
per-path CSP in `_headers`:

| Page | Request | Why | Sends |
|---|---|---|---|
| `/verify/` (behind `PUBLIC_ENV__VERIFY`) | `https://horizon-testnet.stellar.org` (Stellar Development Foundation's public Horizon; mainnet only with the owner's approval) | Tiers 1 and 2: the browser reads the anchor transaction, and for tier 2 the network's oldest kept ledger, from the network itself rather than from us | The transaction hash and ledger number, the visitor's IP address and user agent. No file, no fingerprint of a file the API does not already know, no cookies (`credentials: 'omit'`), no referrer |

First-party, not third-party: the API (`api.actevidence.tech`, same organisation, `connect-src` on
`/verify/` only) and `/.well-known/stellar.toml` (same origin). The StellarExpert link on the result is a
plain link: nothing is fetched from it unless the visitor follows it. `/verify/` sets no cookies and uses
no browser storage (`e2e/verify.e2e.ts` checks cookies, local and session storage, IndexedDB and the
Cache API, every request's host, and CSP violations).

## 4. Staff access

There is **no public admin UI**, and none is planned.

- **Now:** staff endpoints on a separate listener, reachable only over the tailnet from your devices, with
  a bearer token (only its SHA-256 on the server, compared in constant time). Every staff action, and
  every read of evidence or a report, is written to `audit_log` (actor: `staff`).
- **Next, before a second person gets access: passkeys (WebAuthn).** A `staff_users` and a
  `webauthn_credentials` table; one-time, short-lived invitation links; login with user verification;
  `__Host-` session cookies (`Secure`, `HttpOnly`, `SameSite=Strict`, 30-minute idle and 8-hour absolute
  timeouts); re-authentication before releasing a report or revoking credentials; two passkeys per
  person; per-person actors in the audit log. The UI stays on the tailnet-only listener.

## 5. Tests by phase

- **P1 (web):** CSP audit at build time; zero scripts on HTML-only pages; headers; axe WCAG 2.2 AA on every route; no browser storage. 60 unit and 51 Playwright tests.
- **P2 (API and database):** every rejection branch, Turnstile fail-closed, SSRF pre-checks, CORS, staff authentication and the approval gate, the privileges of each role as the real role, the append-only audit log, every retention rule; Playwright against the full stack (5).
- **P3 (engine):** engine tokens (every claim, replay, revocation, interop vector), the queue (approval, one job per host, leases, shared navigation slots, completion validation, retries, reaping), the engine role's privileges; SSRF against real sockets and in real Chromium (redirects to private addresses, DNS rebinding and pinning, mixed answers, CONNECT, caps); masking in five languages with a pixel check on real screenshots; the worker; the compose end-to-end test (masking, a canary that must receive nothing, container isolation, audit rows, logs).
- **P4:** staff evidence access (masked only, hash re-checked, audited; the database refuses unmasked screenshots), the staff listener's refusal of Cloudflare-forwarded requests, the production proxy's refusal of the test allowlist, the production guard and its self-test, the backup restore drill, the host configuration checks.
- **Counts today:** 52 Rust tests, 251 engine tests, 60 web unit tests, 51 site and 5 stack Playwright tests, plus the engine end-to-end run, the restore drill and the guard self-test.

## 6. CI security jobs

| Job | What blocks |
|---|---|
| `guards`: gitleaks, name guard, actionlint | Any secret in history; the old brand name anywhere; workflow errors |
| `security`: prod-guard (+ self-test) | A test-only setting in a production file, rendered compose file or image |
| `security`: rust | Any RustSec advisory (cargo audit `--deny warnings`); cargo deny (advisories, yanked, licenses outside the allow list, unknown sources) |
| `security`: python, npm | Any known vulnerability (pip-audit) in the engine and tool locks; npm audit high or critical, all web and browser dependencies |
| `security`: semgrep, codeql | Semgrep ERROR findings; CodeQL results with security severity ≥ 7.0 (actions, JS/TS, Python, Rust). SARIF and JSON kept as artifacts |
| `security`: images | Trivy HIGH or CRITICAL in any production image, fixed or not; CycloneDX SBOMs kept 90 days |
| `security`: exceptions | An expired, incomplete or unlisted exception |
| `deploy` | The restore drill; host configuration (nftables, sshd policy, fail2ban, systemd, cloud-init schema and drift); shellcheck |
| `images` | A production image that does not build for amd64 and arm64 |

The security and deploy workflows also run weekly, so a new advisory or an expired exception fails without
a code change.

**Actions usage:** a newer push to the same branch or PR cancels the older run of every workflow. The
heavy workflows (api, engine, images, security, deploy, web) skip changes that touch only documentation
(`docs/**`, top-level and component READMEs); guards always run, and release tags always build.

## 7. Accepted exceptions

`security/exceptions.yml` is the single register. Each entry has a reason, an owner and an expiry at most
180 days out; `scripts/check-exceptions.py` fails CI when one expires, is incomplete, or when a scanner
reports a blocking finding that is not listed. An exception in a tool's own configuration (for example
`api/deny.toml`) must also be in the register. Today there are four, expiring 2027-03-01:

- `ws://` between the worker and the browser container (internal network, no route, secret path, no credentials);
- a Python 3.7 compatibility rule (the engine requires Python 3.12);
- the public, expired engine-token test vector;
- a test that makes a temporary key file group-writable to prove the engine refuses it (CodeQL).

No dependency or image vulnerability is accepted. Base-image findings were removed rather than excepted:
the engine worker and the egress proxy run on distroless (`gcr.io/distroless/cc-debian13`) with a trimmed
Python 3.12 (no shell, no package manager, no curses/readline/dbm modules); the PostgreSQL image drops
gosu (an old Go build) and runs as the `postgres` user from the start; the browser image has no npm, yarn
or GStreamer WebKit plugins. All five production images scan with no HIGH or CRITICAL finding, fixed or
not.

## 8. Known gaps

- **Staff identity:** one shared bearer token; no per-person accounts, no MFA of our own (the tailnet ACL and device identity are the second factor), and the audit log records "staff", not a person. Passkeys (§4) before anyone else gets access.
- **Report delivery** is manual by design: releasing marks a report final and completes the request, but nothing is emailed or published. Staff send the released report themselves. Report content is a JSON snapshot; there is no client-facing PDF or portal yet.
- **Name detection** is rule-based: a name with no introduction cue is not detected (docs/ART50_SCAN.md). The review gate is what stops a missed name from leaving the system.
- **Egress proxy DNS** uses the container's resolver; answers are checked and pinned per connection, but not DNSSEC-validated.
- **Not provisioned yet:** the tunnel, Tailscale ACLs, the firewall, alerts and R2 backups are configured and checked (syntax, rendering, drill against an S3 stand-in), not yet run on the real server. DEPLOY.md's launch checklist covers each.
- **Turnstile widget:** its browser side is exercised against Cloudflare only after deployment; server-side verification is tested with a mock.
- **Server hardening trade-offs:** Docker is rootful (the `docker` group and the `deploy` user's passwordless sudo are root-equivalent; the tailnet, the key and the ACL are the gate). Secrets are files on the server's disk (0400, per-container owner), not a vault; the backup passphrase is on the server by necessity.
- **Image signing:**
  - Verification runs on the laptop (`sync.sh`, or `verify-images.sh` by hand) before the server pulls. The server itself has no cosign, so a digest edited directly on the server and then restarted would not be checked. The runbook forbids that.
  - Keyless signing records each release in the public Rekor transparency log: repository name, workflow, tag and image digests (no code or image content).
  - Engine images are built locally on the laptop and are not pulled from GHCR, so they are not signature-checked.
- **Logs:** container logs rotate locally; there is no central log store or alerting on log content. The audit log is in the database (and its backups).
- **CodeQL results** are artifacts, not in GitHub's Security tab (the repository has no Code Security).
- **No DAST or penetration test** against the deployed system yet; no Cloudflare WAF or edge rate-limit rules beyond the free defaults (the API enforces its own limits).
- **Availability:** one server, no failover. RPO about 5 minutes (WAL archiving); RTO a manual rebuild (hours: cloud-init, secrets, restore).
- **The engine machine** is your laptop: its key and its security (disk encryption, updates, screen lock) are outside what this repository can enforce.
- **Legal texts** (privacy, cookies, terms) still have placeholders pending legal review; the SMTP relay is not chosen yet.
- **npm install scripts** are allowed only for `esbuild` and `workerd` (build tools, `allowScripts` in `web/package.json`).
- **Browser image size:** about 3.5 GB (the official Playwright base, which also ships Firefox and WebKit binaries).
