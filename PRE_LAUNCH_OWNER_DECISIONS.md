# Pre-launch owner decisions — ActEvidence

Status: **open owner/counsel decisions; no public release approved**. Branch:
`feat/actevidence-training-positioning-v1`. Updated 11 October 2026.

This register records decisions and evidence still needed. It does not approve a claim, change a price,
provide legal advice, enable intake or authorize a push, merge, deployment or production operation.
The default contact experience remains email-only, with no new collection, storage or API integration.

| Decision | Current website / documented position | Evidence or approval required | Status |
| --- | --- | --- | --- |
| Historical qualifications and experience | About states 16 years of professional English teaching, Cambridge Train the Trainer, a Level 7 TESOL Diploma, and teaching for Rise In's first Stellar cohort and an Internet Computer cohort. It also describes Barkeep Arc and language skills. The duration does not describe professional software engineering. | Owner supplies credential records and verifies precise qualification names/awarding bodies, teaching duration and cohort roles, dates and permission for references; substantiate project and language claims. Approve the exact EN/TR wording. If records do not support a statement, authorize a separate correction before launch. No statement is silently changed here. | OPEN — owner |
| First-ten-client offer | Existing Article 50 launch offer remains enabled: €690 excluding VAT / 19.900 TL + KDV, for the first ten clients. Standard review starting prices remain €990 / 24.900 TL; other prices are unchanged. | Confirm continued availability, the qualifying definition of a client/engagement, how cancellations/repeats count, the number of places used and remaining, the tracking owner and how the offer ends. Keep evidence in an appropriate private business record, not customer data in this repository. | OPEN — owner |
| Per-system versus per-page billing | Prices use “per system” and “each additional system”; the technical review observes one public page, once on desktop, limited to the supported widget's first message, header and launcher. | Define the billable unit and how multiple pages, systems, widgets or domains affect scope. Confirm the exact page, system, exclusions and price in each written agreement before work. Do not broaden supported functionality or change advertised prices by inference. | OPEN — owner |
| Legal notice and terms approval | EN/TR privacy, cookies and imprint remain unchanged. `docs/LEGAL_REVIEW.md` records unreviewed Turkish legal translations and open Google Workspace entity/transfer, KVKK and imprint questions. Draft terms retain four counsel placeholders and are excluded from all generated public builds. | Counsel/owner decide whether the existing notices and separate written engagement agreement suffice for a limited inquiry-only launch; resolve applicable identity, transfer and notice questions and approve both languages. Draft exclusion is a technical containment measure, not legal approval or a waiver of obligations. Final terms need explicit legal/owner approval before source is re-registered as a public page and the draft-output guard is deliberately updated. | OPEN — owner + counsel |
| Form-phase privacy and data collection | The default site has no enabled web form. The unpublished `docs/legal/PRIVACY_NOTICE_DRAFT_EN.md` contains 13 open owner/counsel decisions; its approved Turkish twin is pending. | Keep `PUBLIC_ENV__CONTACT_FORM` unset. Before any future form/API-backed intake, separately authorize that phase, finalize and publish approved EN/TR notices, verify processing/retention/processor arrangements and test fulfillment. No form enablement or new processing is approved by this remediation. | OPEN — separate future phase |
| Supervised pilot readiness | `docs/PILOT_CHECKLIST.md` describes a supervised, manually arranged service, not an instant self-service scan. Historical checklist entries do not establish current readiness. | Name reviewer and supervisor in writing; verify the candidate page and supported scope, current system health and permissions through separately authorized operational checks; obtain written scope/customer approval, confirm price and availability, and demonstrate review, approved EN/TR report delivery and retention handling. Record outcomes privately. Do not promise a pilot date or advanced technical delivery without capacity and evidence. | OPEN — owner + reviewer/supervisor |
| Training / specialist availability | Three corporate programs are proposals with separate scope and quotations. Advanced evaluation/model-specific labs depend on suitable specialist expertise and confirmed arrangements. No institutional partner is claimed. | Confirm instructor fit, delivery capacity and any specialist arrangement before promising a specific engagement. Approve marketing and delivery scope; do not convert a partnership invitation into a confirmed affiliation. | OPEN — owner |
| CI and production verification | Local checks establish behavior of the generated static build. They do not establish a GitHub Actions pass, deployed-site behavior, current Cloudflare settings, production health or real email/report delivery. | After separate authorization to push, review actual CI results, including the website's draft-output/404 checks and unchanged verification requirements. After separate authorization to deploy, verify live EN/TR routes, metadata, headers, draft-route/artifact 404s, privacy behavior and owner-controlled mailto handling. Production credentials, infrastructure and backend operations are outside this remediation. | OPEN — owner authorization required |

## Requirements for a limited inquiry-only public launch

- [ ] Owner substantiates or authorizes accurate corrections to historical facts, confirms the offer and
      billing scope, and approves exact EN/TR positioning and deliverable limits.
- [ ] Owner/counsel explicitly approve the existing EN/TR notices and agreement arrangements for this
      limited launch, including whether unpublished terms are appropriate. Technical draft exclusion
      does not automatically clear the legal launch gate.
- [ ] Draft source and counsel placeholders remain private to the repository; the generated serving
      directory contains no terms HTML, pageContext JSON, route entries, bundled draft text or maps.
      `/terms/`, its direct artifact URLs and host-normalized variants return 404.
- [ ] Review CTAs preserve `?topic=review#review-inquiry`; training and review mailto destinations and
      their distinct subjects are verified in EN/TR on desktop/mobile, with JavaScript disabled too.
- [ ] `PUBLIC_ENV__CONTACT_FORM` remains unset; no form, analytics, cookies, browser storage or new
      collection is introduced. Existing legal notices and service-scope exclusions remain visible.
- [ ] Owner confirms who answers email and actual training/review availability. Requests are scoped
      manually; no automatic scan, advanced service or completed pilot is implied by publication.
- [ ] Local lint, TypeScript, unit tests, production build, route/browser checks, exposure checks and
      protected-path comparison pass for the reviewed revision; remote CI is subsequently verified.
- [ ] Owner separately authorizes push, merge and deployment of the exact reviewed revision. Existing
      release procedures and production configuration remain unchanged. Run live verification only
      after that authorization; do not treat a local commit as permission to publish.

## Technical status of the draft

The complete draft page is retained as `web/pages/terms/DraftPage.tsx`; its configuration is retained as
`web/pages/terms/draftConfig.ts`. Ordinary filenames prevent Vike page discovery, including route and
client metadata generation. Every normal build also rejects draft artifacts, route references and
distinctive text anywhere under `web/dist/client`, including source maps and unexpected file types.
No draft is approved automatically when placeholders disappear.

Older audit records and `docs/DEPLOY.md` describe an unlisted terms page and `LEGAL_DRAFTS` exemption.
This remediation replaces that technical exemption with complete public-output exclusion. Their open
legal/pilot requirements and existing release procedures remain in force; no historical checklist is
silently marked complete. The authorized live-check change expects terms to return 404 while all other
existing status, security, privacy and browser checks remain required.

The live-check workflow also runs for pull requests changing its workflow or live browser tests, and
checks the deployed site rather than the branch's local build. Its new terms-404 assertions will fail
if production still serves an older terms page. No live state was checked here. Owner review must
distinguish that deployment-state mismatch from a branch regression; do not weaken the assertions or
treat the mismatch as authorization to deploy. Re-run live verification after a separately authorized
publication of the reviewed revision.

Decision log: add dated owner/counsel decisions and evidence references here when supplied. Do not put
credential secrets, customer data, emails or private credential documents in this file.
