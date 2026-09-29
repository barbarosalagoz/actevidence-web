# ActEvidence

Monorepo for **ActEvidence** (actevidence.tech): EU AI Act Article 50 education and human-reviewed transparency reviews. Tagline: _Make AI transparency visible._

| Folder | What | Status |
|---|---|---|
| `brand/` | Official marks (source of truth, never redrawn) | ✅ |
| `web/` | Marketing site: Vike + React 19 + TypeScript, prerendered, HTML-only pages | ✅ P1 |
| `api/` | Rust API (axum, sqlx, OpenAPI), see [api/README.md](api/README.md) | ✅ P2 |
| `db/` | PostgreSQL 18 bootstrap roles and sqlx migrations | ✅ P2 |
| `engine/` | ActEvidence Engine (Python): art50 scanner, queue worker, sandboxed browser, SSRF egress proxy, see [engine/README.md](engine/README.md) | ✅ P3 |
| `infra/` | Local compose (PostgreSQL with TLS, API, Mailpit; engine in `compose.engine.yml`), production server stack and host baseline (`infra/deploy/`), backup restore drill (`infra/backup/`) | ✅ P4 |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [Hosting](docs/HOSTING.md), [Deploy runbook](docs/DEPLOY.md), [Security](docs/SECURITY.md), [art50-scan](docs/ART50_SCAN.md) | |

## Web

```sh
cd web
npm ci
npm run dev                # local dev server
npm run build              # prerender + CSP audit + sitemap; placeholders warn
npm run build:production   # same, but fails on placeholders outside /privacy/, /cookies/, /terms/
npm run preview            # serves dist/client with Cloudflare's static-asset rules (wrangler)
npm run lint && npm run check && npm test
npm run test:e2e           # Playwright + axe, against the preview server (build first)
npm run brand              # regenerate lockups, favicons and OG image from ../brand/
```

Pages ship **no JavaScript** except `/contact/`. The build fails if any page needs inline scripts or styles, which keeps the CSP at `'self'`.

**AI assistant (off by default):** `PUBLIC_ENV__ASSISTANT=1 PUBLIC_ENV__API_BASE=… npm run build` adds `/assistant/` (the only page with the assistant; marketing pages just link to it). Its answers come only from `content/assistant/knowledge.md`; see docs/ARCHITECTURE.md ("AI assistant") and the go-live checklist in docs/DEPLOY.md.

## Local stack (API + PostgreSQL + Mailpit)

```sh
./infra/dev-secrets.sh
docker compose -f infra/compose.yml up -d --build --wait
cd web && PUBLIC_ENV__API_BASE=http://127.0.0.1:8080 npm run build && npm run preview
# Form: http://127.0.0.1:4321/contact/   Mail: http://127.0.0.1:8025   Staff: http://127.0.0.1:8081 (Bearer infra/secrets/staff_token)
```

## Engine (worker + sandboxed browser + egress proxy)

```sh
docker compose -f infra/compose.yml -f infra/compose.engine.yml build
./infra/engine-credential.sh                  # local engine key, registered with the local API
docker compose -f infra/compose.yml -f infra/compose.engine.yml up -d --wait
# End-to-end test (fixture site, canary, SSRF and masking checks):
docker compose -f infra/compose.yml -f infra/compose.engine.yml -f infra/compose.e2e.yml up -d --wait && ./infra/engine-e2e.sh
```

## Guards

- `scripts/name-guard.sh [artifact dirs]`: fails if the previous brand name appears in the tree, file names, refs, the full git history or build output. Runs in CI.
- gitleaks scans the full history in CI.
- `scripts/prod-guard.sh [--images IMG...] [--self-test]`: fails if a test-only setting reaches a production configuration or image.
- `scripts/check-exceptions.py`: accepted security findings (`security/exceptions.yml`) must have a reason and a current expiry.
- Security CI (`security.yml`): cargo audit/deny, pip-audit, npm audit, Semgrep, CodeQL, Trivy, SBOMs. See docs/SECURITY.md §6.
