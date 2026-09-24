# actevidence-web

Website for **ActEvidence** (actevidence.tech), an independent EU AI Act education and Article 50 transparency review service. Tagline: _Make AI transparency visible._

- **Framework:** Astro 7, static output. Every page is prerendered HTML with almost no JavaScript.
- **Hosting:** Cloudflare Workers with static assets. One on-demand route, `/api/review-request/`, handles the lead form.
- **Fonts:** Newsreader, IBM Plex Sans and IBM Plex Mono, self-hosted as woff2 (OFL). No runtime third-party requests, except Cloudflare Turnstile on `/contact/` once the form is configured.
- **Analytics:** none. The site sets no cookies and never stores form data in the browser.

## Commands

| Command                    | What it does                                                                                                         |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                   | Install dependencies (Node ≥ 22.12, see `.nvmrc`).                                                                   |
| `npm run dev`              | Dev server at http://localhost:4321. The CSP is not applied in dev.                                                  |
| `npm run build`            | Preview build into `dist/`. Placeholders outside legal pages produce **warnings**.                                   |
| `npm run build:production` | Production build (`DEPLOY_ENV=production`). **Fails** if any placeholder remains outside `/privacy/`, `/cookies/` and `/terms/`. |
| `npm run preview`          | Serves `dist/` on workerd with `_headers`, the API route and the bindings.                                           |
| `npm run lint`             | ESLint and Prettier check.                                                                                           |
| `npm run check`            | Typecheck (`astro check`).                                                                                           |
| `npm test`                 | Unit tests (Vitest).                                                                                                 |
| `npm run test:e2e`         | Playwright: every page, axe WCAG 2.2 AA, CSP, links, headers, 360px layout and form states. Build first.             |
| `npm run screenshots`      | Regenerates `docs/screenshots/`. Build first.                                                                        |
| `npm run brand`            | Regenerates the logo SVGs, favicons and OG image from `scripts/build-brand-assets.mjs`.                              |
| `npm run deploy`           | `build:production` followed by `wrangler deploy`. See [docs/DEPLOY.md](docs/DEPLOY.md).                              |

## Structure

```
src/
  config/site.ts          Brand, legal entity, contact email, price, official sources
  i18n/en/*.ts            All page copy (typed). Add src/i18n/tr/ later for Turkish
  content/resources/en/   Articles (Markdown + schema in content.config.ts)
  components/             brand/, layout/, ui/, report/, form/, content/
  layouts/                BaseLayout (SEO, OG, fonts), LegalLayout (draft banner)
  pages/                  Routes; pages/api/review-request.ts is the only server route
  lib/form/               Shared validator, signed dwell ticket, Turnstile, email, handler
  scripts/review-form.ts  The only page script (contact page)
integrations/             Placeholder guard (build hook)
public/                   _headers, favicons, brand SVGs, OG image, robots.txt
tests/  e2e/              Vitest unit tests, Playwright end-to-end tests
```

## Content

- **Copy:** edit `src/i18n/en/*.ts`. The `Copy` type makes a future `tr` locale mirror the same shape. Do not publish partial or machine-translated Turkish.
- **Articles:** add Markdown files under `src/content/resources/en/`. `status: draft` never builds. Keep `lastReviewed` and each source's `accessed` date current. The co-authored article slot is `co-authored-article.md` (draft).
- **Placeholders:** use `<Placeholder label="…">` (or `[TO COMPLETE: …]` in text). The production build lists and blocks any that remain outside the legal pages.
- **Legal claims:** quote official sources verbatim and link them with dates. Label every example as illustrative or fictional.

## Lead form

Order of checks on the server: origin → JSON → 16 KB body limit → per-IP rate limit → honeypot → HMAC-signed dwell ticket (≥ 3 s) → validation → configuration → Turnstile (action and hostname checked, fails closed) → email via Cloudflare Email Routing (`send_email`).

Until all secrets are set, the form runs in **not configured** mode. It validates fully, then tells the visitor plainly that nothing was sent and gives the contact email. Submissions are never stored. See [docs/DEPLOY.md](docs/DEPLOY.md#4-lead-form-secrets) for the exact variables.

## Performance

Pages are static files behind Cloudflare's CDN. The home page does no per-visit computation and uses no database. No load test has been run, so this README makes no claims about concurrent-user capacity.
