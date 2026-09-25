# ActEvidence

Monorepo for **ActEvidence** (actevidence.tech): EU AI Act Article 50 education and human-reviewed transparency reviews. Tagline: _Make AI transparency visible._

| Folder | What | Status |
|---|---|---|
| `brand/` | Official marks (source of truth, never redrawn) | ✅ |
| `web/` | Marketing site: Vike + React 19 + TypeScript, prerendered, HTML-only pages | ✅ P1 |
| `api/` | Rust API (axum, sqlx, OpenAPI), see [api/README.md](api/README.md) | ✅ P2 |
| `db/` | PostgreSQL 18 bootstrap roles and sqlx migrations | ✅ P2 |
| `engine/` | ActEvidence Engine (Python), queue worker | P3 |
| `infra/` | Local docker compose (PostgreSQL with TLS, API, Mailpit); deploy runbooks in P4 | 🟡 P2 |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [Hosting](docs/HOSTING.md), [Security](docs/SECURITY.md) | |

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

## Local stack (API + PostgreSQL + Mailpit)

```sh
./infra/dev-secrets.sh
docker compose -f infra/compose.yml up -d --build --wait
cd web && PUBLIC_ENV__API_BASE=http://127.0.0.1:8080 npm run build && npm run preview
# Form: http://127.0.0.1:4321/contact/   Mail: http://127.0.0.1:8025   Staff: http://127.0.0.1:8081 (Bearer infra/secrets/staff_token)
```

## Guards

- `scripts/name-guard.sh [artifact dirs]`: fails if the previous brand name appears in the tree, file names, refs, the full git history or build output. Runs in CI.
- gitleaks scans the full history in CI.
