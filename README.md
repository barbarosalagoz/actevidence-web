# ActEvidence

Monorepo for **ActEvidence** (actevidence.tech): practical corporate AI training, responsible adoption and evidence-based learning, with a separate human-reviewed Article 50 transparency review service. See [SITE_AUDIT.md](SITE_AUDIT.md), [POSITIONING_V2.md](POSITIONING_V2.md), [CONTENT_CAPABILITY_MATRIX.md](CONTENT_CAPABILITY_MATRIX.md) and [CHANGELOG.md](CHANGELOG.md) for the website evolution and its boundaries.

| Folder | What | Status |
|---|---|---|
| `brand/` | Official marks (source of truth, never redrawn) | ✅ |
| `web/` | Marketing site in English and Turkish (`/tr/`): Vike + React 19 + TypeScript, prerendered, HTML-only pages | ✅ P1 |
| `api/` | Rust API (axum, sqlx, OpenAPI), see [api/README.md](api/README.md) | ✅ P2 |
| `db/` | PostgreSQL 18 bootstrap roles and sqlx migrations | ✅ P2 |
| `engine/` | ActEvidence Engine (Python): art50 scanner, queue worker, sandboxed browser, SSRF egress proxy, see [engine/README.md](engine/README.md) | ✅ P3 |
| `infra/` | Local compose (PostgreSQL with TLS, API, Mailpit; engine in `compose.engine.yml`), production server stack and host baseline (`infra/deploy/`), backup restore drill (`infra/backup/`) | ✅ P4 |
| `docs/` | [Architecture](docs/ARCHITECTURE.md), [Hosting](docs/HOSTING.md), [Deploy runbook](docs/DEPLOY.md), [Security](docs/SECURITY.md), [art50-scan](docs/ART50_SCAN.md), [Legal review notes](docs/LEGAL_REVIEW.md) | |

## Web

```sh
cd web
npm ci
npm run dev                # local dev server
npm run build              # prerender + CSP audit + content rules + hreflang check + sitemap; [TO COMPLETE] markers warn
npm run build:production   # same, but public [TO COMPLETE] markers block the production build
npm run preview            # serves dist/client with Cloudflare's static-asset rules (wrangler)
npm run lint && npm run check && npm test
npm run test:e2e           # Playwright + axe, against the preview server (build first)
npm run brand              # regenerate lockups, favicons and OG image from ../brand/
```

Both builds exclude draft terms from all generated public output, including HTML, pageContext JSON,
route metadata and bundled draft text. Draft source and unresolved counsel placeholders remain in the
private repository; `/terms/` and its direct artifacts must return 404. Production permits no public
placeholder exemption. See the [deploy runbook](docs/DEPLOY.md#13-the-website) and
[owner decision register](PRE_LAUNCH_OWNER_DECISIONS.md) for verification and unresolved release gates.

Pages ship **no JavaScript** except `/contact/`. The build fails if any page needs inline scripts or styles, which keeps the CSP at `'self'`.

### Two languages

English lives at the root and Turkish under `/tr/`, with Turkish addresses (`/tr/fiyatlar/`, `/tr/hakkimizda/`). The address alone decides the language: the switch is a plain link, with no JavaScript, no cookie and no redirect by browser language.

- `web/src/i18n/routes.ts`: every page that exists in both languages, with both addresses. The header, the footer, the language link, the hreflang tags (`en`, `tr`, `x-default` = English) and the sitemap all follow it.
- `web/src/i18n/en/` and `web/src/i18n/tr/`: one copy module per page, same shape in both (the `Copy` type enforces it). A Turkish page re-uses the English page component, which reads its copy from the address.
- Legal pages (`/tr/gizlilik/`, `/tr/cerezler/`, `/tr/kunye/`) are written out per language. See [docs/LEGAL_REVIEW.md](docs/LEGAL_REVIEW.md): the Turkish texts are translations, and a lawyer review follows.

### Prices

`web/src/config/pricing.ts` is the only place prices live, stored as text for each language (EUR excluding VAT, TL plus KDV). `launchOfferEnabled` in the same file switches the launch offer on the Article 50 Review on or off everywhere.

### Content rules

`web/scripts/content-rules.mjs` runs on every built page and fails the build on:

- a banned phrase, even negated. English: certified, fully compliant, full compliance, guarantee(d), tamper-proof, immutable, "places left". Turkish: sertifikalı, tam uyum, garanti, değiştirilemez, hukuki danışmanlık, yer kaldı, kontenjan;
- a missing approved sentence. Footer, every page: "Not a legal opinion, a formal audit or a compliance certificate." / "Hukuki görüş, resmî denetim ya da uyum sertifikası değildir." Review page: "This is a technical readiness review, not legal advice." / "Bu bir teknik hazırlık incelemesidir, hukuki görüş değildir." These exact sentences are the allowlist: they are exempt from the phrase scan;
- "ve" straight after a comma on a Turkish page;
- the old starting price, €490, anywhere in the output.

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
