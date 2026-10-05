# First supervised customer pilot: checklist

For the service as it runs on 5 October 2026: engine 0.2.0 on the workstation, API v1.0.1 on the server,
website version `531db000`. Scope of one pilot: **one public web page, loaded once in a desktop browser;
the chat widget's first message, header and launcher; a report in English and Turkish, released after
human review.** Nothing else is promised (docs/actevidence-capability-audit-2026-10-05.md,
docs/article-50-scope-copy-tr-en.md). "Supervised" means a second person reads every decision before it
leaves the staff listener, and every step below is ticked in writing with its time.

Where commands appear: `S=http://actevidence-api:8081` on the tailnet, `H="Authorization: Bearer <staff
token>"` with the token from the workstation keyring (`secret-tool lookup service staff-token field token`).
Every staff call writes an audit row. Keep a pilot log (date, time, step, who, request and report ids,
hashes) outside the repository.

## 0. Before offering the pilot

- [ ] Engine stack up on the workstation: `docker compose -f infra/compose.engine.yml ps` shows browser
      healthy, egress-proxy healthy, worker up; the worker's version is 0.2.0; the credential `odeux`
      shows a recent `lastUsedAt` (`GET $S/staff/v1/engine-credentials`). The credential expires on
      2 January 2027.
- [ ] Server healthy: `https://api.actevidence.tech/healthz` and `/readyz` return 200; Healthchecks.io host
      check green; the staff listener answers 200 with the token and 401 without.
- [ ] Report renderer installed on the workstation (`report/README.md`; `actevidence-report render` works on
      `docs/audit-2026-10-05`'s demo output or any released report).
- [ ] Both people have read docs/ART50_SCAN.md "What it checks", "What it deliberately does not check" and
      "Known limits", and the wording rules (no legal conclusions, no "violates", "non-compliant" or fines).
- [ ] Candidate page pre-checks, by hand in a normal browser, before anything is promised:
  - [ ] public, no login, reachable over https on ports 80/443, no in-site redirect to another path;
  - [ ] `https://<host>/robots.txt` does not disallow `ActEvidenceArt50Scan` or `*` for the page
        (a disallow means the scan is recorded `blocked_by_robots` and nothing is loaded);
  - [ ] the chat widget is from a recognised vendor (Intercom, Tidio, Zendesk, Crisp, Tawk.to, Drift,
        LiveChat, HubSpot, Gorgias, Freshchat, Userlike, Trengo). Crisp, Tawk.to and Drift cannot yield
        "absent" (no greeting selector); say so in the scope if one of them is in use;
  - [ ] the widget is visible on first load on a 1440×900 desktop viewport without scrolling, a timer longer
        than about four seconds, or cookie consent; otherwise the record will say "no chat widget seen";
  - [ ] the greeting is in English, Dutch, French, Swedish, German or Turkish, or the page declares one of
        those languages. Any other language is recorded as not judged;
  - [ ] no personal data is needed to see the first message.

## 1. Written scope confirmation (email, before any request is created)

Send, and get a written "yes" back, a note that contains:

- [ ] the exact page URL, the chat vendor as observed, the language of the first message;
- [ ] what the review does: one desktop load of that page, the widget opened by its own launcher, the first
      message, header and launcher recorded, a masked screenshot and texts kept as evidence, a finding held
      for human review, a report in EN and TR locked by a SHA-256 hash and delivered as PDF;
- [ ] what it does not do, verbatim from the review page: mobile web or native apps, other pages, logged-in
      areas, what the assistant says after a visitor writes, widgets that load late or on scroll, languages
      outside the six, Article 50(2), 50(3) and 50(4), roles, declarations and documentation; and the
      scope-limits sentence (no risk classification, data-governance audit, legal opinion or compliance
      certificate);
- [ ] that the observation, when no phrase is found, reads "No supported disclosure phrase was detected in
      that message, the widget's header or its launcher", and that this is not a statement that no
      disclosure was given or a legal conclusion;
- [ ] the customer's consent to the scan of their public page and the contact email for the report;
- [ ] that the report is delivered as two PDFs, English and Turkish, rendered from one approved content
      locked by a SHA-256 hash; the Turkish PDF translates the labels and headings but retains the
      canonical English observation sentence and the English scope-and-limitations sentence, because
      they are part of the approved content and cannot change without changing the hash;
- [ ] the engine version that will be used (0.2.0), the planned date window, and the price confirmed in
      writing (pricing page), or "free scan" if that is what is offered;
- [ ] the retention line, as `app.purge_expired()` applies it: scan data without an engagement (request,
      job, findings, evidence, reports) is deleted six months after the request was closed or, if it was
      never closed, six months after it was created; the audit log is deleted after 24 months and holds
      identifiers only (docs/SECURITY.md §3). If a contract follows, the engagement is registered and the
      data is kept until contract end plus twelve months;
- [ ] who the reviewer is (a member of the ActEvidence team, as the About page says) and who supervises.

## 2. Intake (today: created by staff, on the server)

The public form is not connected to the API and the public scan-request route requires a Turnstile token,
so for this pilot the request is created by staff on the server. This is a documented exception, logged in
the audit trail by the same transaction. A staff route for intake belongs to the lead-forms phase.

**What this manual path bypasses**, and therefore what the two people must do by hand before inserting:

| API check on `POST /v1/scan-requests` | Manual equivalent before the insert |
|---|---|
| Origin check, form session (honeypot, dwell token, CSRF), single-use nonce, Turnstile | Not applicable: the request comes from a written customer confirmation, filed in the pilot log |
| IP rate limit (3 per hour) and per-host limit (3 per day) | One request per customer page per pilot; check `GET $S/staff/v1/scan-requests` shows no open request for the host |
| `ssrf::check_target`: `http`/`https` only, port 80 or 443, no user info in the URL, host resolves only to public addresses | Confirm by hand: scheme is `https`, no `user:pass@`, no explicit port, `dig +short <host>` returns only public addresses (no private, loopback, link-local or CGNAT range), host is not an internal name |
| Email syntax, consent required | The contact email is the one in the written confirmation; `consent_at` is the time of the written yes |
| Notification `scan_request_received` queued | None is queued; the two people are the notification |
| Audit row `scan_request.received` by actor `api` | Replaced by `scan_request.staff_intake` by actor `staff`, in the same transaction |

**Procedure.** Values are passed to `psql` as variables and quoted by `psql` (`:'name'`), never pasted into
the SQL text. The status token is 32 random bytes generated on the workstation, independent of the request
id; only its SHA-256 is stored, like the API does. The request id is generated by the database.

- [ ] On the workstation, generate the status token and keep it in the pilot log (it opens
      `GET https://api.actevidence.tech/v1/scan-requests/<token>/status`, a coarse status only; give it to
      the customer if they want to follow progress): `TOKEN=$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n')`.
- [ ] On the server, over the tailnet, one transaction that inserts the request and the audit row, or
      nothing (`ON_ERROR_STOP` and the explicit `BEGIN`/`COMMIT`):

  ```sh
  ssh actevidence-api
  C="sudo docker compose --env-file /etc/actevidence/actevidence.env -f /opt/actevidence/infra/deploy/server/compose.yml"
  $C exec -T -u postgres postgres psql -v ON_ERROR_STOP=1 -U postgres -d actevidence \
    -v url='https://<host>/<path>' -v host='<host>' -v email='<contact email>' \
    -v consent='<time of the written yes, e.g. 2026-10-06T09:00:00Z>' -v token='<TOKEN from the workstation>' <<'SQL'
  BEGIN;
  CREATE TEMP TABLE intake AS SELECT gen_random_uuid() AS id;
  INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash)
  SELECT id, :'url', :'host', :'email', (:'consent')::timestamptz, sha256(convert_to(:'token', 'UTF8')) FROM intake;
  INSERT INTO app.audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'staff', 'staff', 'scan_request.staff_intake', 'scan_request', id,
         jsonb_build_object('path', 'server_psql', 'bypassed',
           jsonb_build_array('origin', 'form_session', 'nonce', 'turnstile', 'rate_limits', 'ssrf_check', 'notification'))
  FROM intake;
  SELECT id AS request_id FROM intake;
  COMMIT;
  SQL
  ```

  The audit details carry identifiers and the list of bypassed checks only: no URL, no email, no token.
  Write the printed `request_id` in the pilot log together with the time.
- [ ] From the workstation, confirm it is listed as `pending_approval` with the agreed URL and host:
      `curl -fsS -H "$H" $S/staff/v1/scan-requests`.
- [ ] Both people check URL, host and email against the written scope. Then approve:
      `curl -fsS -X POST -H "$H" -H 'Content-Type: application/json' $S/staff/v1/scan-requests/<request id>/decision -d '{"decision":"approve"}'`
      (audit row `scan_request.approved`; the request becomes `queued` and one job is created).

## 3. Scan

- [ ] The worker claims the job within its poll interval (15 s) and the request shows `running`, then
      `in_review`, usually within two minutes: `curl -fsS -H "$H" $S/staff/v1/scan-requests` (poll by hand,
      not in a loop faster than once a minute).
- [ ] Watch the workstation logs while it runs: `docker compose -f infra/compose.engine.yml logs -f
      engine-worker egress-proxy` shows one robots.txt fetch and one page navigation for the host, the
      proxy allowing only that host and the vendor's hosts, and no staff name in any line.
- [ ] If the job fails: the error code is on the request (`robots_unreachable`, `redirected_off_site`,
      `timeout`, `egress_refused`, `scan_error`). Retryable codes are retried up to three times with backoff
      by the API itself; `redirected_off_site` and `egress_refused` are final. Do not change the target to
      make it pass; tell the customer what was observed.
- [ ] If the outcome is `blocked_by_robots`: there are no findings and no report can be built. Tell the
      customer; the pilot ends here unless they change robots.txt and a new request is created.

## 4. Human review (supervised)

- [ ] `curl -fsS -H "$H" $S/staff/v1/review-queue` lists the finding (`pending_review`). Note the finding id.
- [ ] Read the evidence: `GET $S/staff/v1/findings/<finding id>/evidence` lists the signals, the page
      address and the masked screenshot; download the screenshot with
      `GET $S/staff/v1/evidence/<evidence id>/content -o <evidence id>.png` (every view is audited).
- [ ] Check, and write the answers in the pilot log:
  - [ ] the page address in the evidence is the agreed URL (an in-site redirect or "login page shown" note
        means the page was not observed: reject, and report that);
  - [ ] the widget vendor and the greeting match what you saw in step 0;
  - [ ] `name_detection`: `masked` or `none` is fine; `needs_review` means the rules were unsure: read the
        masked text and the blacked-out screenshot and confirm no personal name remains anywhere, or reject;
  - [ ] `disclosure`: `present` with the phrase, `absent` with the finding sentence, or `unknown` with the
        reason (weak wording, no greeting, no screenshot, unsupported language). An `unknown` or a wrongly
        worded result is rejected or sent back, never edited;
  - [ ] the finding sentence contains no legal-conclusion word and quotes only the masked first message;
  - [ ] for `absent`: read the screenshot yourself for a disclosure the lists do not carry (another wording
        or language). If you see one, reject the finding with a note; the report must not call it absent.
- [ ] Decision by the reviewer, read by the supervisor before it is sent:
      `curl -fsS -X POST -H "$H" -H 'Content-Type: application/json' $S/staff/v1/findings/<finding id>/review -d '{"status":"approved","note":"<what you checked>"}'`
      (`rejected` or `needs_changes` likewise). The note is audited as a status only and never appears in
      the report.

## 5. Report approval and release

Follow docs/DEPLOY.md "Reports: build, review, release" exactly; both people present.

- [ ] Build: `POST $S/staff/v1/scan-requests/<id>/reports` returns the report id, version 1 and
      `contentSha256`. It fails with 409 while any finding is undecided and 422 if none is approved.
- [ ] Read the draft in full: `GET $S/staff/v1/reports/<report id>`. Check the target URL and host, the
      finding fields, the masked greeting, the evidence hashes and the fixed limitations sentence. Nothing
      in it can be edited; a wrong draft means a new finding decision and a new build.
- [ ] Approve against the hash you read: `POST .../reports/<report id>/approve` with
      `{"contentSha256":"<hash>","note":"read in full by <names>"}`.
- [ ] Release: `POST .../reports/<report id>/release` with `{"contentSha256":"<hash>","confirm":"RELEASE <report id>"}`.
      The request becomes `completed`. Record report id, version, hash and time in the pilot log.

## 6. PDF delivery

- [ ] On the workstation: `GET $S/staff/v1/reports/<report id> > report.json`; download each masked
      screenshot into `evidence/<evidence id>.png`; render
      `actevidence-report render report.json --lang en --out report-en.pdf --evidence-dir evidence/` and the
      same with `--lang tr`. The renderer refuses anything that does not hash to `contentSha256`.
- [ ] Open both PDFs: cover states Released and version 1; the short hash on every page matches the first
      16 hex characters of `contentSha256`; the engine version line reads `actevidence-engine 0.2.0`; the
      finding shows the masked first message; the limitations sentence is present. The TR PDF retains the
      canonical English observation sentence and the English scope-and-limitations sentence by design:
      they are part of the approved content and its hash. Do not edit, translate or annotate either PDF;
      a changed PDF no longer matches the released hash.
- [ ] Email the customer both PDFs with: the report id and full hash, the engine version, the sentence that
      the report records what was observed on the stated date and is not legal advice, a formal audit or a
      compliance certificate, the list of what was not covered (step 1), the note that the Turkish PDF
      retains the English observation and limitations sentences as approved, and the retention line from
      step 1. Delivery is manual; nothing is emailed by the system. Delete the local `report.json`, screenshots and PDFs after
      sending, or keep them only in the agreed place.
- [ ] Record the delivery time and the recipient in the pilot log.

## 7. Customer feedback

Within a week, by email or a call; write the answers down with the date:

- [ ] Was the observation correct as they see their own page (vendor, first message, disclosure)? If they
      report a disclosure the scan did not detect, record the exact wording and language: it is a candidate
      for the phrase lists or a known limit.
- [ ] Was the scope clear from the written confirmation, and did the report match it?
- [ ] Were the EN and TR PDFs readable and equivalent? Did the hash and the masking make sense to them?
- [ ] What would they change on their page because of the report, and would a re-check be useful?
- [ ] Any personal data they believe should not have been captured.
- [ ] If a contract follows: register the engagement (`POST $S/staff/v1/engagements`), which changes the
      retention period to contract end plus twelve months; otherwise note that the scan data purges six
      months after the request was closed or, if never closed, six months after it was created
      (`app.purge_expired()`; a released report does not set `closed_at`, so for a completed pilot the
      six months run from creation).

## 8. If something goes wrong

- [ ] Engine problem: stop, record the logs, and roll back with `infra/deploy/engine-rollback.sh 0.1.0`
      (docs/DEPLOY.md "Engine and website releases"); the previous images are tagged `*:rollback-0.1.0`.
- [ ] Wrong or doubtful finding released: build and release a new version only after a new decision; the
      first version stays on record. Tell the customer which version supersedes which, with both hashes.
- [ ] Personal data found anywhere it should not be: note the ids, do not forward anything, and handle it
      under docs/SECURITY.md before the pilot continues.
- [ ] Anything outside this checklist is a change of scope: stop and decide in writing first.
