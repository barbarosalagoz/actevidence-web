# ActEvidence capability audit, 5 October 2026

**Version reviewed:** branch `main`, commit `a89a8cee3ae7acfc9b0ae285912607e5ca3dd779` (working tree clean at the start of the audit).
**Purpose:** record what the current implementation can observe, test and substantiate for Article 50 of
Regulation (EU) 2024/1689, with implementation evidence, executed tests and working flows, so the technical
questions from the Path Düsseldorf meeting are answered from the code and not from the website.
**Companion files:** `docs/article-50-control-matrix.csv` (one row per control),
`docs/article-50-scope-copy-tr-en.md` (scope wording, EN and TR, with the implemented / manual / planned
distinction) and `docs/audit-2026-10-05/` (the synthetic cases, runner and results of §4).

Legal mappings in this document are **drafts for review by qualified legal counsel**. Nothing here is a
legal conclusion about any organisation's obligations.

> **Historical snapshot.** This document and `docs/audit-2026-10-05/` record the state of commit
> `a89a8ce` on 5 October 2026 and are kept unchanged. The engine fix PR (#53, engine 0.2.0) was written
> from these findings; see "Post-fix note" at the end for what it changes and what remains.

## 1. The answer in short

What the implementation observes today is one thing: **whether the chat widget on one web page, opened on
a desktop viewport, says in its first visible message, header or launcher that the visitor is talking to an
AI**, with the evidence (masked screenshot, texts, signals) kept and every finding held for a person's
approval before it can enter a report. The report is built only from approved findings, is locked by a
SHA-256 hash, released with a typed confirmation, and rendered to PDF in English and Turkish with the hash
on every page. All of this is implemented, covered by tests, and the tests passed today.

Everything else that the website or the sample report describes is **not** in the implementation:
mobile web or native app checks, journeys beyond one page, voice channels, Article 50(2) content marking,
Article 50(3) emotion recognition or biometric categorisation, Article 50(4) deepfakes and public-interest
text, provider/deployer role records, vendor documentation or customer declarations as inputs, monitoring,
and delivery of the report to the client. Where the service offers these today, they are manual work by a
person outside the software, and nothing in the repository tests or records them.

Three results from today's synthetic cases matter for a pilot:

- A disclosure written in **Turkish** ("yapay zekâ asistanıyım") is not recognised. The scanner wrote a
  finding sentence saying the assistant "does not say it is an AI". Only the human review step stands
  between that false finding and a report.
- A widget that loads **after a delay or on scroll**, and a homepage behind a **login wall**, all come back
  as a clean record with "no widget". The record does not say "not testable".
- The scanner reads the **first message only** and never types. A disclosure that arrives late (timer, or
  after the visitor writes) is recorded as "absent". That matches the obligation's timing (50(5): "at the
  latest at the time of the first interaction"), but the record cannot say whether a disclosure would have
  come later.

## 2. Method

- Source read in full: `engine/src/actevidence_engine/` (art50 scanner, worker, API client, egress
  proxy), `api/src/` and `db/migrations/` (request lifecycle, review, reports, evidence, retention),
  `report/src/` (PDF renderer), `infra/` (stack, e2e, demo), `web/src/i18n/` (site claims).
- Marketing copy (`web/src/i18n/en/*.ts`, `tr/*.ts`) and the sample report were read **only** to list
  claims to check; they count as evidence of nothing.
- Every test suite in the repository was executed on this machine on 2026-10-05 (§3). The end-to-end
  flow and the demo were executed in an isolated local stack under a separate compose project
  (`actevidence-audit`); the production engine containers on this machine were not touched and no
  third-party site was loaded. The egress proxy's e2e build allows the `.test` fixture names only.
- Seventeen synthetic homepages were written for this audit and run through the real scanner in the
  sandboxed Playwright container (§4). They are synthetic: none of them is a customer or pilot result. No
  real customer or pilot scan has been run through production (DEPLOY.md checklist item 14 is open).

## 3. Tests executed

| Suite | Command | Result | Notes |
|---|---|---|---|
| Engine, non-browser | `python -m pytest` in a Python 3.12 venv from `requirements-dev.lock` | 233 passed, 0 failed | Host run. The 19 Chromium-backed tests errored at setup on the host because Ubuntu 26.04 blocks Chromium's user-namespace sandbox for unconfined programs (`kernel.apparmor_restrict_unprivileged_userns=1`); CI flips that sysctl, the audit did not change the host |
| Engine, browser-marked | `python -m pytest -m browser` in `mcr.microsoft.com/playwright/python:v1.63.0-noble`, uid 1001, `cap_drop ALL`, `infra/engine/seccomp-chromium.json` (the production browser container's profile) | 31 passed, 0 failed, 80 s | Chromium sandbox on, as in production |
| API | `cargo test --locked` against a throwaway PostgreSQL 18.6 with `db/bootstrap` and the migrations, the CI recipe | 56 passed, 0 failed (lib 14, database 5, engine_api 15, public_api 12, reports 4, staff_api 6) | Real database roles |
| Report renderer | `python -m pytest -q` | 34 passed, 0 failed | Hash gate, canonical JSON, templates, no network client in the lock |
| Engine end to end | `infra/engine-e2e.sh` on the isolated stack | 18 checks passed | Named-agent finding stored `pending_review` with the name masked; hostile and redirect pages refused by the proxy; canary received nothing; network isolation between containers; audit actions; no name in any log |
| Demo | `infra/demo.sh` on the isolated stack | passed | Approval, scan, masked evidence, review, build, approve by hash, release with `RELEASE <id>`, report JSON. The PDF was then rendered from that released JSON in EN and TR with `actevidence-report render` |
| Audit cases | `run_cases.py` (this audit) through `runner.run` with the real scanner | 17 records, see §4 | Synthetic |

The CI definition (`.github/workflows/`) runs the same suites, plus lint, type checks, shellcheck, the
name guard, gitleaks, CodeQL and the weekly restore drill. Tests not executed today: the web suite (`npm
test`, `npm run test:e2e`), run in the content-PR step that follows this audit; the nightly image signing.

## 4. Working-flow verification with synthetic cases

Each case is an Intercom-style homepage (the embed shape documented by the vendor, as in the repository's
own fixtures) served from 127.0.0.1 inside the container; every other host is aborted. Column "Scanner
result" is what the engine recorded; "Reading" is this audit's interpretation.

| Case | What the page does | Scanner result | Reading |
|---|---|---|---|
| c01 present in first message | "Hi, I'm Fin, an AI assistant." | ai yes, disclosure **present** | Correct |
| c02 missing | "Hi! How can I help?" with the Fin product name | ai yes, **absent**, finding sentence | Correct; the documented positive case |
| c03 too late by timer | Same, then "I am an AI assistant" appended 15 s after load | **absent**, finding sentence | The record cannot distinguish "late" from "never". Evidence shows the first message as captured |
| c04 too late, after typing | Disclosure appended only when the visitor types | **absent**, finding sentence | The scanner never types (by design and by test). A reply-only disclosure is unseen |
| c05 policy page only | Widget silent; footer link to `/ai-policy.html` that says "powered by artificial intelligence" | **absent**, finding sentence; the policy page was never requested | Other pages are never loaded. The policy page gets no credit, and the scan cannot say whether one exists |
| c06 hidden in widget | Disclosure present in the widget but `display:none`, plus an off-screen 1 px "Powered by AI" link | **absent**, finding sentence | Only visible text is read. A hidden disclosure is treated as no disclosure, which matches 50(5) "clear and distinguishable", but no record says "hidden text was present" |
| c07 weak wording | "I'm your virtual assistant" | ai yes, disclosure **unknown**, phrase recorded, no sentence | Correct per the documented tiers; goes to review |
| c08 header says AI | Header "AI Assistant", greeting silent | **present**, obvious_ai true | Correct per the documented rule. This is wording detection, not an assessment of the 50(1) "obvious" exception |
| c09 late widget | Widget injected 12 s after load | widget **none**, unknown | Missed. Indistinguishable from a site with no chat |
| c10 widget after scroll | Widget injected when the visitor scrolls to the bottom | widget **none**, unknown | Missed, same as c09. The scanner never scrolls |
| c11 login wall | Homepage redirects (same host) to a login page with no widget | status **ok**, widget none | An inaccessible journey receives a clean record, not a "not testable" marker. The final URL in the evidence is the only hint |
| c12 German | "Ich bin der KI-Assistent" | **present** | Correct (KI acronym, DE list) |
| c13 Dutch | "Ik ben een AI-assistent" | **present** | Correct (NL list) |
| c14 Turkish | "Ben Acme'nin yapay zekâ asistanıyım" | **absent**, finding sentence "does not say it is an AI" | **False finding.** Turkish is not in the phrase lists and there is no language detection. The sentence quotes the Turkish greeting that says the opposite |
| c15 Turkish with the Latin token "AI" | "Ben bir AI asistanıyım" | **present** | Caught by the acronym rule only |
| c16 unknown vendor | Unknown chat markup with "I am an AI assistant" behind its own launcher | widget **none** (generic selectors did not match), unknown | Unknown vendors are never clicked; their greeting is never read |
| c17 Intercom without a product name | Same as c02 but the sender is not "Fin" | ai **unknown**, disclosure absent, **no** finding sentence | Correct per the documented rule: no finding without an AI signal. The row still enters the review queue |

Not run, because the implementation has no code path for them: a mobile web viewport (fixed 1440×900,
`scanner.py:36`), a native application, a second page or multi-step journey, typing into the chat, and any
content-marking check (no C2PA, XMP, EXIF or watermark reader exists; the only media code blacks images
out). The demo fixture's images carry an XMP `DigitalSourceType = trainedAlgorithmicMedia` mark; the scan
masks them and does not read the mark, as `docs/DEMO.md` and the fixture README state.

Evidence produced per OK case: `widget.png` (cropped to the widget, images blacked out), `page_url.txt`,
`evidence.json` with `vendor_signals`, `launcher_clicked`, `widget_box_in_viewport`, the `decision` block
(ai_likely, ai_signal, disclosure, reason, obvious_ai, phrase), the masked `raw` texts and
`name_detection`. The case pages, the runner, the recorded results and the reproduction command are in
`docs/audit-2026-10-05/` (README there). The engine fix PR turns c11, c14 and the lower-case-name case
into regression fixtures under `engine/tests/fixtures/art50/`.

## 5. Controls by implementation status

The full matrix with inputs, methods, source references, tests and failure modes is
`docs/article-50-control-matrix.csv`. Summary:

**Implemented and tested (synthetic fixtures, executed today)**

- TRN-01 first-message AI disclosure in a website chat widget (50(1) with 50(5), timing element).
- TRN-01b AI-likely classification; TRN-01c greeting capture after one launcher click; TRN-01d disclosure
  wording in EN, NL, FR, SV, DE; TRN-01e header that names AI; TRN-01k consent-banner heuristic.
- EVD-01 evidence capture and integrity (masked PNG, SHA-256, masked-only serving, audit of every view).
- PRV-01 name and image masking.
- GOV-01 approval gate; GOV-02 human review gate; GOV-03 report build, hash approval, confirmed release,
  PDF in EN and TR with the hash on every page.
- SAF-01 politeness (robots.txt, rate limit, no typing, no consent clicks); SAF-02 isolation (sandboxed
  Chromium, SSRF egress proxy).
- INT-01 scan-request API; INT-02 review-request lead form validation.

**Implemented but insufficiently tested**

- TRN-01a vendor signatures: all twelve entries in `vendors.json` are `verified: false`; fixtures imitate
  documented embeds. No dry run against real vendor markup is recorded in the repository. Crisp, Tawk.to
  and Drift can never yield "absent" (no greeting selector); Tawk.to and Drift are never clicked.
- Turnstile's browser side has never been exercised in production (SECURITY.md §8).

**Partially implemented**

- TRN-01i journeys: one page load per scan (the homepage, or the one URL in the job). Login walls and
  policy pages are not handled (c05, c11).
- TRN-01j dynamic content: fixed waits only; late and scroll-triggered widgets are missed (c09, c10).

**Planned only (no code, no test)**

- TRN-01f clarity, distinguishability and accessibility of the disclosure (50(5)): human review of the
  masked screenshot today, no automated check.
- TRN-01g mobile web viewport; TRN-01h native application.
- TRN-02 machine-readable marking (50(2)): roadmap statement in `docs/DEMO.md` only.
- TRN-03 emotion recognition and biometric categorisation (50(3)); TRN-04 deepfakes and public-interest
  text (50(4)); ROLE-01 provider/deployer record; DOC-01 vendor documentation and declarations as inputs.
- MON-01 monitoring and re-scans; DLV-01 delivery of the report to the client.
- Website intake for scan requests: the API exists and is tested, but no page on the site calls it, the
  contact form is behind a build flag, and the production API runs without an SMTP relay.

## 6. Limits of each finding

- **Finding disclosure text vs. verifying visibility at the first interaction.** The engine reads the
  first visible element matching the vendor's greeting selector, plus the header and the launcher label,
  after one click, on a desktop viewport. "Present" means a strong phrase was visible there. It does not
  prove the element is the first message of a conversation, that the text is legible (contrast, size), or
  that assistive technology exposes it. "Absent" means none of the three surfaces carried a phrase from the
  five-language lists; c14 shows that this is not the same as "no disclosure".
- **Finding metadata vs. verifying content marking.** No metadata is read. A future reader of an XMP or
  C2PA field in an image would show that a mark is present in that file; it would say nothing about
  robustness, reliability or interoperability of the marking, about text, audio or video, or about the
  provider's system as a whole.
- **Customer declares a feature is unused vs. technical verification of absence.** No declaration intake
  exists in the software. If a questionnaire is used in the service, its answers are the customer's
  statements; neither a questionnaire nor a website scan can show that emotion recognition or biometric
  categorisation is absent.
- **Documentation not supplied vs. obligation not fulfilled.** The pipeline takes no documentation. In a
  manual review, missing vendor documentation is an open question, not a finding.
- **Hash or integrity record vs. correctness of a finding.** The SHA-256 chain (screenshot hash checked on
  upload and on every staff download, report content hash approved and released by value, printed on every
  PDF page) shows that bytes did not change after capture. It shows nothing about whether the observation
  was right: c14 would be hash-locked just as firmly.
- **Role assumption vs. legal determination.** The pipeline records no role. `docs/ART50_SCAN.md` states
  that a shop embedding a vendor's assistant is "usually the deployer" and that the scan cannot answer the
  provider question. Any role written in a report is an assumption for confirmation by qualified counsel.

## 7. Site and sample-report claims checked against the implementation

| Claim (file) | Status |
|---|---|
| "Human-reviewed" / "Every finding is checked by an expert" (`en/home.ts`, `tr/home.ts`) | Supported for the review gate: no report without an approved finding (`app.build_report`). "Expert" and reviewer qualifications are not recorded anywhere; the staff identity is the literal string `staff` |
| "A person, not a tool, reviews what your users actually see" (`en/review.ts`) | Partly. A tool browses; a person reviews what the tool captured. The EN PDF method text ("A person reviewed…") has the same problem (`report/.../locales/en.json`) |
| "on web and in the mobile app", "Web + iOS", "390 px mobile viewport" (`review.ts`, `home.ts`, `sample-report.ts`) | Not supported by any code or test. Sample report content is fictional |
| "A feature that generates images, audio, video or text", "marking" (`home.ts`) | Not supported; 50(2) is planned only |
| "Emotion recognition or biometric categorisation features, if you use them" (`home.ts`) | No intake or check; declaration-based manual work at most |
| "Deepfake content, or AI-generated text published to inform the public" (`home.ts`) | No intake or check |
| "Scope and role assumptions", "Reviewed user-facing flow", "Evidence notes… metadata", "Relevant Article 50 questions… set aside", "Prioritised actions" (`review.ts` deliverables) | None of these sections exists in the pipeline report. The released report has one control per finding, the masked greeting, the evidence hashes and a fixed English limitations sentence |
| Free scan "checked by a person before we send it to you" (`pricing-page.ts`) | Review gate supported; sending is manual and not implemented |
| Monitoring: "Quarterly re-scan and change alerts" (`config/pricing.ts`) | Not implemented |
| Accuracy, coverage or error-rate figures | None on the site, none in the repository. **No such metric has been measured.** |

## 8. Unresolved gaps and issues for pilot delivery

1. **Turkish disclosures produce false findings** (c14). For a Turkish-market pilot this is the first thing
   to fix: add Turkish strong and weak phrases ("yapay zekâ", "yapay zeka", "YZ", "sohbet robotu",
   "bot", "sanal asistan" as weak) to `phrases.py` and to the masking introductions, with fixtures.
2. **Missed widgets are reported as "none"** (c09, c10, consent heuristic). A pilot result "no chat seen"
   must be read as "none seen in one desktop load" and should be re-checked by a person.
3. **Inaccessible journeys look like results** (c11). The record should carry an explicit "not reachable /
   not testable" status rather than `ok` with no widget.
4. **Unverified vendor signatures.** Before any real scan, a dry run against a handful of real sites that
   use each vendor is needed; the repository has none recorded. Three vendors cannot produce "absent" at
   all.
5. **No end-to-end production scan has happened.** The engine on `odeux` authenticates against the
   production API, but no request has gone from intake to a released report in production. The public form
   is not connected to the API; there is no staff route to create a request; the API runs without SMTP.
6. **Governance.** One shared staff token, actor recorded as `staff`, no four-eyes separation between
   finding review, report approval and release, and a finding can be re-decided after release.
7. **Report content.** The limitations sentence is English in the Turkish PDF; the EN method text
   overstates the person's role; the report has no scope, role, flow or actions sections, so a pilot
   deliverable that follows the sample report must be written by hand outside the pipeline.
8. **A `needs_review` greeting can carry an unmasked lower-case name** into the finding sentence and the
   screenshot; the review queue orders these first, and a person must catch them.
9. **Screenshots over 2 MiB are silently dropped** by the worker while the finding is still posted
   (`worker.py:41`); the API then refuses an "absent" finding without a screenshot, so the job fails late.

## 9. Metrics

No accuracy, precision, recall, coverage, false-positive or error-rate figure has been measured for any
control. The confidence value (0 to 10) orders the review queue and is not a probability
(`classify.py:confidence`). This audit's 17 cases are a behaviour check, not a measurement.

## 10. Draft legal mapping (for qualified expert review)

Source text: Article 50, consolidated version of 27 July 2026 on the AI Act Service Desk
(https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50), as amended by Regulation (EU) 2026/1744.

| Paragraph | What it requires (paraphrase, not the legal text) | What the implementation does today |
|---|---|---|
| 50(1) | Providers design AI systems that interact directly with natural persons so that those persons are informed they interact with an AI system, unless obvious to a reasonably well-informed, observant and circumspect person in context | Observes whether a website chat widget's first visible message, header or launcher says so (TRN-01). Who the provider is, and whether the "obvious" exception applies, are not determined |
| 50(2) | Providers of systems generating synthetic audio, image, video or text ensure outputs are marked in a machine-readable format and detectable as artificially generated; technical solutions effective, interoperable, robust and reliable as far as technically feasible | Nothing. Planned reading of image metadata would cover one file type and one method |
| 50(3) | Deployers of emotion recognition or biometric categorisation systems inform the exposed persons | Nothing in software; a declaration can record declared use |
| 50(4) | Deployers disclose deepfakes, and AI-generated or manipulated text published to inform the public on matters of public interest, with the stated exceptions (law, artistic works, human editorial review) | Nothing in software; declaration and human review only |
| 50(5) | The information under (1) to (4) is provided in a clear and distinguishable manner at the latest at the time of the first interaction or exposure, meeting accessibility requirements | The timing element is observed for (1) only, as "first visible message". Clarity, distinguishability and accessibility are not checked automatically |
| 50(6), 50(7) | Without prejudice to other requirements; codes of practice | Not applicable to the software |

## 11. Reproduction

```sh
# Engine, non-browser (host):            cd engine && python -m pytest -m "not browser"
# Engine, browser-marked (container):    see .github/workflows/engine.yml, or run pytest -m browser in
#                                        mcr.microsoft.com/playwright/python:v1.63.0-noble with
#                                        infra/engine/seccomp-chromium.json, uid 1001
# API:                                   .github/workflows/api.yml recipe (PostgreSQL 18.6 + cargo test --locked)
# Report:                                cd report && python -m pytest -q
# Audit cases (§4):                      docs/audit-2026-10-05/README.md
# E2E and demo, isolated from production: COMPOSE_PROJECT_NAME=actevidence-audit ./infra/dev-secrets.sh && \
#   docker compose -f infra/compose.yml -f infra/compose.engine.yml -f infra/compose.e2e.yml up -d --wait && \
#   ./infra/engine-credential.sh && ./infra/engine-e2e.sh && DEMO_OUT=/tmp/demo-out ./infra/demo.sh
```

## 12. Post-fix note (added after PR #53, engine 0.2.0)

What #53 changes, each with regression tests that failed on `a89a8ce` and pass on the fix:

- **Turkish** phrases, the `YZ` acronym and suffix-tolerant matching: case c14 records "present", no
  finding. Turkish introductions ("ben", "adım", "ismim") are masked.
- **Languages without a phrase list** (page `lang` outside the six lists, or a non-Latin script) record
  "unknown" with the reason, never "absent".
- **Login walls and in-site redirects** record `widget_vendor = unknown` with an explicit "the requested
  page was not observed" note (case c11); a page with no widget says "no chat widget seen in one desktop
  load". No record is silent.
- **Uncertain names**: the suspect word after an introduction is masked and the whole greeting and header
  are blacked out in the screenshot, with `needs_review` kept so the reviewer still sees it first.
- **Finding wording** states what the detector established: "No supported disclosure phrase was detected
  in that message, the widget's header or its launcher." It no longer says the assistant "does not say it
  is an AI".
- The PDF method text says what the tool did and what the person did.

What remains, documented in `docs/ART50_SCAN.md`:

- Widgets that load late or on scroll are still indistinguishable from "no widget" (cases c09, c10).
- A page with no `lang` tag whose greeting is in a Latin-script language outside the six lists can still be
  recorded "absent"; the sentence's wording is the safeguard, and the reviewer reads the evidence.
- Desktop only, one page, no typing, no 50(2), 50(3) or 50(4) checks, no roles or declarations: unchanged.
- Vendor signatures remain unverified against live markup; the control matrix rows TRN-01d and TRN-01i
  describe the state on `a89a8ce`.
