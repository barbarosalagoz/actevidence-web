# ActEvidence

Monorepo for **ActEvidence** (actevidence.tech): EU AI Act Article 50 education and human-reviewed transparency reviews. Tagline: _Make AI transparency visible._

| Folder | What | Status |
|---|---|---|
| `brand/` | Official marks (source of truth, never redrawn) | ✅ |
| `web/` | Marketing site: Vike + React 19 + TypeScript, prerendered, HTML-only pages | ✅ P1 |
| `api/` | Rust API (axum, sqlx, OpenAPI) | P2 |
| `db/` | PostgreSQL migrations and roles | P2 |
| `engine/` | ActEvidence Engine (Python), queue worker | P3 |
| `infra/` | docker compose, Dockerfiles, deploy runbooks | P2–P4 |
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

## Guards

- `scripts/name-guard.sh [artifact dirs]`: fails if the previous brand name appears in the tree, file names, refs, the full git history or build output. Runs in CI.
- gitleaks scans the full history in CI.
