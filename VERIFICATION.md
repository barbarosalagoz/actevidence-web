# Local website verification — 11 October 2026

Branch: `feat/actevidence-training-positioning-v1`. Baseline: local `main` at `822d298`. Runtime: Node 22.23.3, existing lockfile/dependencies. No GitHub Actions run was started or inspected, so these are **local results only**, not a CI pass.

## Executed checks

Commands run from `web/`:

| Check | Command / method | Result |
| --- | --- | --- |
| Lint and formatting | `npm run lint` | Passed: zero errors. Two existing trusted-build-time-HTML warnings in `pages/resources/@slug/+Page.tsx` and `src/components/content/JsonLd.tsx`. |
| TypeScript | `npm run check` | Passed. |
| Unit tests | `npm test` | 10 files, **132 passed**. |
| Production build, default mailto site | `npm run build:production` | Passed: **29 pages**, **26 with a translation**, CSP/content/hreflang checks clean, **0 blocking markers**. Final preview output uses this configuration. |
| Default browser suite | `npm run test:e2e -- --workers=4` | **155 passed**, 125 intentionally skipped: 120 opt-in screenshot cases and five disabled-form cases. |
| Existing optional form build | `PUBLIC_ENV__CONTACT_FORM=1 npm run build` | Passed; no API configured or contacted. This is not a connected-form production-readiness claim. |
| Optional form browser checks | `PUBLIC_ENV__CONTACT_FORM=1 npm run test:e2e -- e2e/form.e2e.ts e2e/pages.e2e.ts e2e/training-positioning.e2e.ts --workers=4` | **160 passed**. Existing validation, no-storage and explicit “nothing was sent” behavior preserved. Both mailto journeys remain visible. |
| Responsive capture | Playwright: home, training, partnerships, about, contact, pricing, review and sample in EN/TR; 390×844, 768×1024, 1440×1000; light/dark | **96 captures**, zero horizontal overflow. Desktop/mobile overviews and selected full-page desktop/tablet/mobile layouts visually inspected; no clipping or layout defect found. |
| Baseline production comparison | Separately build archived `822d298` with the same dependencies; compare rendered `<main>` HTML | Byte-identical on both Article 50 review pages, both sample reports, privacy/cookies/imprint in EN/TR and English terms: **11 preserved main bodies**. |
| Pricing data comparison | Transpile baseline/current `pricing.ts`, compare complete EN/TR objects, allowing only the legacy workshop name change | All amounts, prices, units, labels, notes, taxes and launch-offer text/flag identical. |
| Scope / diff check | `git diff 822d298` on protected directories and review/sample/legal source; `git diff --check` | No protected source/config changes; whitespace check passed. No package or lockfile change. |

The page suite covers every registered bilingual route, the existing English-only pages, metadata, canonical/hreflang, sitemap, internal links, language switches, approved notices, WCAG 2.2 A/AA axe checks in both color schemes, 360px overflow, brand fidelity, strict CSP, no third-party requests, no cookies/storage and keyboard-operated menus. Additional positioning tests check actual contact destinations, distinct encoded mail subjects, anchored journeys and new-program price isolation.

The filesystem sandbox initially prevented Wrangler from reading network interfaces. Browser suites and screenshot captures succeeded when run with the approved local execution permission. No host security setting or project configuration was changed to work around it.

## Preview

The default production build is available locally at `http://127.0.0.1:4321/`, with Turkish at `/tr/`. Key pages:

- `/team-training/` and `/tr/ekip-egitimi/`
- `/partnerships/` and `/tr/is-birlikleri/`
- `/contact/` and `/tr/iletisim/`
- `/article-50-review/` and `/sample-report/` (and their existing Turkish equivalents)

To restart from the repository root:

```sh
cd web
npm run build:production
npm run preview
```

Do not set `PUBLIC_ENV__CONTACT_FORM=1` for the default preview. That flag remains reserved for the existing optional English form. `npm run dev` is also available for editing.

Screenshots and capture measurements are saved in the current chat's `actevidence-preview` visualization artifact directory; no generated screenshot bulk is added to the repository. Local detailed logs are `/tmp/actevidence-final-build.log`, `/tmp/actevidence-e2e.log`, `/tmp/actevidence-form-build.log`, `/tmp/actevidence-form-e2e.log` and `/tmp/actevidence-regression-check.json`.

## Remaining limits and deployment readiness

- [x] Bilingual website implementation and route parity complete; existing URLs retained.
- [x] Local lint, typecheck, unit tests, static production build, browser/accessibility checks and responsive review complete.
- [x] Review/sample/legal bodies, reviewed prices and protected product/deployment source verified against baseline.
- [x] New programs are proposed, separately quoted and subject to scope/trainer confirmation. Advanced delivery requires appropriate specialists/partners; none is represented as confirmed.
- [ ] Owner reviews positioning, program scope and proposed delivery arrangements before publication.
- [ ] Explicit authorization required before any push, PR merge, release or deployment. **No production action has been taken.**

Existing operational limits remain: the unlisted, noindex `/terms/` draft has four allowed counsel-review placeholders; the first supervised customer pilot and connected public intake remain open in the existing deployment/pilot records. The free scan is therefore presented as a supervised email request subject to scope and availability confirmation. No new claim of pilot completion, customer results or instant self-service fulfillment is made.

Not run: GitHub Actions, live-site checks, API-backed form delivery, engine/API/database/report suites or production scans. Protected product code was unchanged; this task verifies website behavior and baseline rendering, not production operations. Mailto subjects and destinations were checked without sending email. Legal copy and its existing review status are preserved, not newly approved.
