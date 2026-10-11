# Changelog

## Training positioning v1 — 11 October 2026

Local branch: `feat/actevidence-training-positioning-v1`, based on `822d298`. No push, merge, release or deployment is authorized.

### Content and site architecture

| Routes | Files | Rationale |
| --- | --- | --- |
| `/`, `/tr/` | `web/pages/index/+Page.tsx`, `web/src/i18n/{en,tr}/home.ts` | Training-led hero, audience/program overview and learning approach. Move the preserved fictional report card into a specialized review section. |
| `/team-training/`, `/tr/ekip-egitimi/` | `web/pages/team-training/+Page.tsx`, `web/src/i18n/{en,tr}/training.ts` | Keep indexed addresses; broaden to three clearly proposed corporate programs. Separate the established Article 50 workshop and its price. |
| **New:** `/partnerships/`, `/tr/is-birlikleri/` | `web/pages/partnerships/*`, `web/pages/tr/is-birlikleri/*`, `web/src/i18n/{en,tr}/partnerships.ts` | Collaboration invitation and models without invented partnerships. |
| `/about/`, `/tr/hakkimizda/` | `web/src/i18n/{en,tr}/about.ts` | Lead with educator and learning design background; distinguish teaching duration from AI/software work. |
| `/contact/`, `/tr/iletisim/` | `web/pages/contact/+Page.tsx`, `web/src/i18n/{en,tr}/contact.ts` | Two visible, translated email journeys, distinct subjects and anchors. Existing optional English form remains supported. |
| `/pricing/`, `/tr/fiyatlar/` | `web/src/i18n/{en,tr}/pricing-page.ts`, `web/src/config/pricing.ts` | Preserve every amount; clarify Article 50-only prices and supervised free-scan fulfillment. Broader training uses proposals. |
| Every page | `web/src/i18n/{en,tr}/{ui,index}.ts`, `web/src/i18n/routes.ts`, `web/src/config/site.ts`, `web/src/components/layout/{SiteHeader,SiteFooter}.tsx` | Training-led navigation and tagline, bilingual registration, company schema slogan, footer access to resources/sample. Existing canonical/hreflang/sitemap machinery covers the added pair. |

### UI and verification

Layout/CSS refinements, social image and local verification evidence are recorded below after checks complete. No dependencies or hosting settings are added.

### Preserved boundaries

Article 50 review source, sample-report content, official logo assets, legal/privacy/cookie/imprint source, `api/`, `db/`, `engine/`, `report/`, `infra/`, release images, approval/masking/hash/retention logic and production configuration remain unchanged. Root README’s brand description is updated for discoverability; operational instructions remain intact.
