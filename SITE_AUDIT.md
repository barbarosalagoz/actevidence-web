# Website audit — 11 October 2026

Recorded before implementation, against local `main` at `822d298`. Working tree was clean. No AGENTS.md was found in the repository or its ancestor directories. README.md, architecture, hosting/deployment configuration, pilot checklist, capability audit, website source and web checks were inspected. Work proceeds on `feat/actevidence-training-positioning-v1` from that local base; no remote fetch or production action is needed.

## Structure and boundaries

| Area | Location and finding |
| --- | --- |
| Website | `web/`: React 19, Vike, TypeScript, Vite; prerendered static HTML, self-hosted fonts, CSS modules, native details menu. Node 22.23.3 and dependencies are available locally. |
| Copy | `web/src/i18n/{en,tr}/`: typed modules per page; Turkish wrappers reuse English page components. Legal pages have independent translations. |
| Routes/navigation | `web/src/i18n/routes.ts`, `components/layout/{SiteHeader,SiteFooter,LanguageLink}.tsx`. Training already exists at `/team-training/` and `/tr/ekip-egitimi/`; retain both. |
| Prices | `web/src/config/pricing.ts`: review, launch offer, additional system, implementation and existing Article 50 workshop. No price for broader corporate programs is established. |
| SEO | Page `+config.ts`, shared `pages/+Head.tsx`, `lib/{meta,structured-data}.ts`; postbuild generates reciprocal hreflang checks and sitemap. Existing OG asset includes the previous transparency tagline. |
| Contact | `barbaros@actevidence.tech` already canonical. Default is mailto in both languages. English form is build-flagged, uses the existing review/workshop/other schema and API; Turkish remains static. |
| Hosting | `web/wrangler.jsonc`, static `_headers`, `.github/workflows/`, `docs/DEPLOY.md`. No hosting or production configuration change is required. |
| Protected product | `engine/`, `api/`, `db/`, `report/`, `infra/`, shared validation and operational/security scripts. These remain outside this change. No scan, review gate, masking, retention, report/hash or release change. |

## Claims compared with capability

- Home and navigation currently make Article 50 the main proposition. Training is an Article 50 workshop, not the proposed wider corporate offer.
- The 5 October capability audit and its post-fix note support one public page, desktop, recognised widget, first visible message/header/launcher, supported phrase lists and human approval before release. Preserve detailed review limitations, its prices and the fictional sample report.
- `docs/PILOT_CHECKLIST.md` documents supervised intake and manual delivery. Public scan intake and the email form are not enabled by default; the first supervised production pilot remains open. “Free scan” must not suggest immediate self-service results or universal widget coverage. Explain email request, scope/availability confirmation and human review.
- Existing founder copy distinguishes 16 years of teaching from technology work, but the engineering title dominates. Lead with educator, learning design and AI/technology practice; retain established qualifications without extending them.
- Institutional discussions are not partnership/customer evidence. Publish collaboration models and inquiry CTAs without names, logos or testimonials.
- Keep existing Article 50 workshop prices confined to that workshop; use custom proposals for new programs. No new regulatory applicability or timing statements are needed.

## Baseline and verification plan

Baseline: `npm test` **132 passed**; `npm run check` **passed**. Existing suite includes Vitest, Playwright/axe, metadata, internal links, bilingual routes, CSP, prices, brand fidelity and mobile overflow. Lint includes ESLint and Prettier. Production build enforces content rules, reciprocal language links and placeholder guards; `/terms/` is an existing unlisted legal draft exemption.

After implementation: run lint, typecheck, unit tests, production build and browser checks in both schemes, including new routes and both contact configurations. Inspect desktop, tablet and mobile screenshots. Verify protected files and review/sample body content against the baseline. Record local results separately from CI; no GitHub Actions result is asserted. Backend/live production checks are outside this website-only change.
