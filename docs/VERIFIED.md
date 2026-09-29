# ActEvidence Verified

**Status:** Phases 1 to 4 of 8 done (database with the erasure path; Stellar core; signer, worker and recovery; API endpoints and PDF intake). Testnet only; mainnet needs an explicit owner approval after the
pentest (Phase 7).

ActEvidence Verified lets anyone confirm that a report PDF was issued by ActEvidence, existed at a given
time and has not been modified since. The SHA-256 of the final PDF bytes is written to the Stellar
network as the `MEMO_HASH` of a no-op transaction from the ActEvidence issuer account. The public verify
page hashes a dropped PDF in the browser (the file never leaves it) and checks the result against the
chain itself. The database is only an index; the chain is the source of truth.

## Decisions (28 Sep 2026)

The original brief assumed Supabase. This repository has its own PostgreSQL, and that stays:

| Brief | Decision |
|---|---|
| Supabase Postgres, RLS on every table, deny `anon`/`authenticated` | The repository's PostgreSQL 18 and its role model. **No RLS in v1**: least privilege comes from grants and `SECURITY DEFINER` functions, as for every other table. There is no PostgREST, so there is no `anon` surface. |
| Supabase Storage (private bucket) for PDFs | `bytea` in its own table (`app.report_files`); the hash is checked on write by the database and re-checked by the API on every read. R2 may come later if volume grows. |
| Supabase Auth JWTs (JWKS), admin allowlist, MFA | The existing **staff listener** (tailnet only) and its bearer token; the tailnet device identity is the second factor. Passkeys later (docs/SECURITY.md §4). |
| `reports`, `anchors`, `audit_log` tables | `app.issued_reports` (the existing `app.reports` holds report content), `app.anchors`, `app.anchor_attempts`; the existing append-only `app.audit_log`. |
| `GET /.well-known/stellar.toml` from the API | A static file generated at build time on the web site (the SEP-1 home domain `actevidence.tech` is the Cloudflare static site); `text/plain` and `Access-Control-Allow-Origin: *` from `_headers`. |
| `/verify/:public_id` | A hydrated `/verify/` page with a Cloudflare rewrite for `/verify/*`. If the rewrite is messy: `/verify/?id=` instead, proposed before building. |
| Caddy, ports 80/443, `X-Forwarded-For` | No inbound ports at all: Cloudflare Tunnel for the API, Tailscale for SSH and staff. The client IP is `CF-Connecting-IP`, trusted only behind the tunnel. |
| `POST /api/admin/reports` with an Engine-rendered PDF | Nothing in the repository renders PDFs. **Reserve, then upload:** staff reserve a `public_id`, print it in the PDF, then upload the final bytes. The upload requires a checklist confirmation that the ID is printed; a best-effort text extraction warns (never blocks) if it cannot find it. |
| Signer: "anchor this hash for this job id" | The signer has **no network** (Unix socket only). It takes `{job_id, sha256, sequence, fee, max_time}`, builds the one allowed transaction shape, enforces the fee cap, the `max_time` window and a signing rate cap (signatures per hour) itself, keeps an append-only local signing log (job id, hash, sequence, tx hash, time) and returns the signed envelope. The worker submits it. |
| Threat model in `security/THREAT_MODEL.md` | Extended in docs/SECURITY.md; `security/THREAT_MODEL.md` points to it. |
| Staging for the pentest | A second small Hetzner server with the same tunnel and Tailscale setup and a preview hostname, created before Phase 7 and destroyed after it. The production server is never pentested. |

## Verification tiers (decided 28 Sep 2026)

Checked on 28 Sep 2026 from a browser context with `Origin: https://actevidence.tech`:

| Source | Browser on our origin | History |
|---|---|---|
| SDF Horizon (testnet, mainnet) | Yes (origin reflected, preflight passes) | Mainnet: a rolling year (since Aug 2024; older ledgers answer `410 Gone`). Testnet: since its last reset. |
| StellarExpert API | **No**: unlisted origins get `403` (their docs say otherwise). The transaction-by-hash endpoint is not in their documented API. | Full |
| Stellar history archives | **No** (no CORS headers) | Full |
| AWS Open Data ledger metadata (`aws-public-blockchain/v1.1/stellar/ledgers/pubnet`) | Yes (`Access-Control-Allow-Origin: *`) | Full mainnet history (ledger 2 onward); testnet only as stale snapshots. **Not built on**; see "Candidate" below. |

The verify page therefore works in two tiers, and never shows them the same way:

1. **Tier 1, within Horizon's window:** the browser fetches the transaction from SDF Horizon itself and
   checks that it succeeded, that its source is the issuer account, that its memo hash equals the file's
   hash, and the ledger close time. Independent of ActEvidence.
2. **Tier 2, outside the window** (`410 Gone`, or older than Horizon's oldest ledger): our API returns
   the signed transaction envelope and its ledger details; the browser checks the Ed25519 signature
   against the anchor key, the network passphrase, and the transaction's shape and memo hash, and
   checks the anchor key against the issuer's signer history (see "Anchor key validity"). The page
   says plainly that the timestamp, the transaction's inclusion on the network and the signer history
   older than Horizon's window come from our index, and links to StellarExpert for a manual check.

In both tiers the browser hashes the file itself and checks that the issuer is listed in
`https://actevidence.tech/.well-known/stellar.toml`.

**Server side** (worker, recovery, the envelope for tier 2): Stellar RPC to submit and confirm, Horizon
within its window, and the official history archives as the full-history reader. Nothing depends on
StellarExpert. We have asked StellarExpert to allow our origin (`docs/drafts/`); even if they agree, it is
a fallback only.

**Candidate (not built):** the AWS Open Data copy of the ledger close metadata that Stellar publishes
(one zstd-compressed `LedgerCloseMeta` per ledger, full mainnet history, CORS `*`) would let the browser
confirm inclusion, success and close time outside Horizon's window without us. Open points: the browser
needs a zstd decoder and an XDR parser for `LedgerCloseMeta` (bundle size); the data is published by
Stellar and hosted by AWS, so it is independent of ActEvidence but not a cryptographic proof of consensus;
testnet coverage is stale, so it can only be exercised on mainnet.

## What we can and cannot claim

Use these words on the verify page, in reports, and in sales and marketing copy. Anything stronger needs
a change to this section first.

**Tier 1 result (headline: "Verified on the Stellar network"):**

> This PDF is identical to the file ActEvidence issued as report {public_id}. Its fingerprint (SHA-256)
> was recorded on the Stellar public network by ActEvidence's issuer account on {date, UTC} (ledger
> {ledger}). Your browser checked this directly against the network; the file never left your device.

**Tier 2 result (headline: "Signature verified; network record from ActEvidence"):**

> This PDF is identical to the file ActEvidence issued as report {public_id}. Your browser verified that
> one of ActEvidence's signing keys signed this fingerprint for the Stellar public network. The date
> ({date, UTC}), the transaction's inclusion on the network, and which signing keys were in use before
> {window start} come from ActEvidence's records: this record is older than the public network service
> your browser can query directly. You can confirm it yourself on StellarExpert: {link}.

**Other states:** *Revoked* ("ActEvidence revoked this report on {date}: {reason}", shown above any
check result); *Not yet recorded* (anchoring pending); *Does not match* (the file differs from the issued
report; no other detail); *Not issued by ActEvidence* (a transaction exists but not from our issuer
account, or no issued report matches); *Could not check* (the network service was unreachable; never
shown as a pass). If the PDF bytes were erased at our end, the page may add "The issuer no longer holds a
copy of this report"; verification of a copy still works.

**We can say:** tamper-evident; independently verifiable (for tier 1: against the Stellar network, without
trusting ActEvidence); the report existed in this exact form no later than the recorded date; issued by
ActEvidence (as far as our issuer account is uncompromised; see the key-compromise runbook).

**We must not say:** tamper-proof; blockchain-certified, certified or certificate; proof of compliance, or
anything about the report's findings being correct; legally binding or court-approved; verified, endorsed
or certified by Stellar, the Stellar Development Foundation or StellarExpert; permanent or guaranteed
forever; "verified on the blockchain" for a tier 2 result. Blockchain stays in the background: prefer
"recorded on the Stellar public network" to "on the blockchain", and never "crypto" or "web3".

**Banned phrases** (the build fails if one appears in the verify page's text or strings, case
insensitive): `tamper-proof`, `blockchain-certified`, `certified`, `certificate`, `proof of compliance`,
`legally binding`, `court-approved`, `verified by stellar`, `endorsed by stellar`, `stellar development
foundation`, `permanent`, `guaranteed forever`, `verified on the blockchain`, `on the blockchain`, `crypto`,
`web3`.

### Verify page text (proposed in Phase 5, awaiting the owner's approval)

Everything else the page says, in addition to the tier 1 and tier 2 sentences above. The page takes its
text only from this document (`web/src/verify/wording.ts`, checked by `web/tests/verify-wording.test.ts`).

- Page: "Verify an ActEvidence report"; "Check that a report PDF is the one ActEvidence issued, and when its
  fingerprint was recorded."; "Test network: this page checks records on the Stellar test network.";
  "Report {public_id}"; "Choose the report PDF"; "Your browser computes the file's fingerprint itself. The
  file never leaves your device."; "Files up to 25 MB."; "This file is larger than 25 MB. ActEvidence
  reports are smaller."; "Check the file"; "Checking…"; "This check runs in your browser and needs
  JavaScript."; "What was checked"; "View the transaction on StellarExpert"; "Passed"; "Failed".
- Headlines: "Verified on the Stellar network"; "Signature verified; network record from ActEvidence";
  "Revoked"; "Not yet recorded"; "Does not match"; "Not issued by ActEvidence"; "Could not check".
- States: "ActEvidence has issued this report, but its fingerprint is not recorded on the network yet. Try
  again in a few minutes."; "This file is not the report ActEvidence issued as {public_id}."; "No report
  issued by ActEvidence matches this file."; "The network service could not be reached. Nothing was
  verified; try again later."
- Checks: "The file's fingerprint matches the issued report."; "The file's fingerprint does not match the
  issued report."; "ActEvidence's records list this report."; "ActEvidence's records do not list this
  report."; "Your browser found the transaction on the Stellar public network."; "The transaction is older
  than the public network service your browser can query directly."; "The transaction on the network is
  not the one ActEvidence recorded."; "The transaction was made by ActEvidence's issuer account."; "The
  transaction was not made by ActEvidence's issuer account."; "The transaction records this file's
  fingerprint."; "The transaction records a different fingerprint."; "actevidence.tech lists this issuer
  account."; "actevidence.tech does not list this issuer account."; "Your browser verified the signature
  with one of ActEvidence's signing keys."; "The signature does not verify with ActEvidence's signing
  keys."

### Test network variants (asked for and approved by the owner on 29 Sep 2026)

While the page runs on the Stellar test network, every sentence that names the network says so; the page
picks the variant from its build (`wordingFor` in `web/src/verify/wording.ts`). On the public network the
approved text above is used unchanged. Sentences that say only "the network" are the same on both.

| Where | Public network (approved) | Test network |
|---|---|---|
| Tier 1 headline | "Verified on the Stellar network" | "Verified on the Stellar test network" |
| Tier 1 | "... was recorded on the Stellar public network by ActEvidence's issuer account ..." | "This PDF is identical to the file ActEvidence issued as report {public_id}. Its fingerprint (SHA-256) was recorded on the Stellar test network by ActEvidence's issuer account on {date, UTC} (ledger {ledger}). Your browser checked this directly against the network; the file never left your device." |
| Tier 2 | "... signed this fingerprint for the Stellar public network ... older than the public network service your browser can query directly ..." | "This PDF is identical to the file ActEvidence issued as report {public_id}. Your browser verified that one of ActEvidence's signing keys signed this fingerprint for the Stellar test network. The date ({date, UTC}), the transaction's inclusion on the network, and which signing keys were in use before {window start} come from ActEvidence's records: this record is older than the Stellar test network service your browser can query directly. You can confirm it yourself on StellarExpert: {link}." |
| Check | "Your browser found the transaction on the Stellar public network." | "Your browser found the transaction on the Stellar test network." |
| Check | "The transaction is older than the public network service your browser can query directly." | "The transaction is older than the Stellar test network service your browser can query directly." |

## Data model (`db/migrations/20260930000001_verified_anchoring.sql`)

- **`app.issued_reports`**: `public_id` (12 characters of lower-case Crockford base32: no `i`, `l`, `o` or
  `u`, so a printed ID can be typed back; 60 random bits), `sha256` (unique: a PDF is issued once),
  `status` `reserved` → `active` → `revoked` (with a reason), an optional link to `app.reports`, and
  internal `title` and `customer_ref`. After activation nothing changes but the revocation; a trigger
  enforces it for the table owner too, and only an unused reservation can be deleted.
- **`app.report_files`**: the exact bytes that were hashed (`%PDF-` magic, at most 25 MB,
  `sha256 = sha256(content)` as a check constraint). No update, delete or truncate, even by the owner.
- **`app.anchors`**: one per issued report. `queued` → `building` → `submitted` → `confirmed` | `failed`;
  network, issuer account, the transaction in flight (`tx_hash`, `max_time`), `ledger` and `anchored_at`
  once confirmed, the attempt budget, and the worker's lease. A partial unique index allows **one
  transaction in flight per issuer account** (v1: no sequence-number races). Confirmed anchors are frozen.
- **`app.anchor_attempts`**: every transaction ever built and signed (hash, sequence, fee, `max_time`,
  signed envelope XDR), append-only except for recording its outcome (`confirmed` or `expired`).

### Erasure (`db/migrations/20260930000002_report_erasure.sql`)

For a documented legal reason (for example a data subject's erasure request), staff can delete an issued
report's PDF bytes with `app.erase_report_content(public_id, actor, reason)`; a reason of 3 to 500
characters is required. It is the only way to delete them:

- Only the row in `app.report_files` goes. The issued report, its `sha256`, the anchor and its history
  stay exactly as they were. Anyone who still holds the PDF can verify it.
- The report records `content_erased_at`, `content_erased_by` and `content_erased_reason`, set once and
  never changed. The public lookup returns `content_erased_at` (the verify page says the issuer erased
  the content), never the reason. The audit log records the erasure without the reason.
- The immutability triggers allow exactly this: the three fields can be set once, from empty, on an
  active or revoked report, and a stored file can be deleted only inside the function, for the report
  it has just marked as erased. Erasing twice, or erasing a reservation, is refused.
- Staff only: the public, worker and maintenance roles cannot call it, and no role can delete from the
  table directly.

### The anchor job

The worker (role `ae_anchor_worker`) can execute the queue functions and nothing else; it cannot read
any table.

1. `claim_anchor_job` hands out the transaction in flight first: while its lease is live, nothing; once
   the lease has expired, the job as it is, with its `tx_hash`. Otherwise the oldest runnable queued job
   (`FOR UPDATE SKIP LOCKED`) moves to `building`.
2. `record_anchor_tx` stores the signed transaction **before** it is submitted. A job has at most one
   transaction in flight, and `max_time` must be within the next 10 minutes.
3. `mark_anchor_submitted` after `sendTransaction`; `confirm_anchor` once it is on chain (also allowed
   from `building`, for a worker that stopped between submitting and recording that).
4. A worker that takes over a job, or times out, **looks the `tx_hash` up on chain first**. Only if it
   is not there and `max_time` has passed (the database adds a 30-second margin; the worker also checks
   the latest ledger's close time) does `expire_anchor_tx` release the job for a rebuild with a fresh
   sequence number, with backoff, or fail it once the attempt budget (`ANCHOR_MAX_ATTEMPTS`) is spent.
   A transaction is never resubmitted blindly and a recorded hash is never replaced.
5. `fail_anchor` is only possible with no transaction in flight (for example, the network fee is above
   `MAX_FEE_STROOPS`). Staff can `requeue_anchor` a failed job with a fresh budget.

Every state change writes an `audit_log` row (actor `system`, the worker id).

### Roles

| Role | Access |
|---|---|
| `ae_api_public` | `app.verification_lookup(public_id, sha256)` only: status, revocation reason, whether the content was erased (and when), network, issuer and, once confirmed, `tx_hash`, ledger and time. No title, customer reference or reservations. |
| `ae_api_staff` | Reads the four tables; changes them only through `reserve_issued_report`, `issue_report_pdf` (stores the bytes, activates, queues the anchor, in one transaction), `revoke_issued_report`, `requeue_anchor` and `erase_report_content`. |
| `ae_anchor_worker` | The seven queue functions. No table access. |
| `ae_maintenance`, `ae_api_engine` | Nothing. |

### Retention

The verification index (`public_id`, `sha256`, `tx_hash`, `anchored_at`, `status`, and the anchor
history) is kept **indefinitely**. `app.purge_expired()` never touches it: when retention purges a scan
request and its report, the issued report only loses its `report_id` link. PDF bytes are kept, with no
automatic purge, until a contractual retention period is defined; they can be erased earlier for a legal reason (above). Audit rows about anchors expire with
the rest of the audit log (24 months); the anchor tables keep the history.

## Stellar core (Phase 2)

- **`api/stellar/` (`actevidence-stellar`)**: builds the one anchor transaction shape, computes its hash
  (`SHA-256(network_id || ENVELOPE_TYPE_TX || tx XDR)`, `network_id = SHA-256(passphrase)`), signs it and
  checks a signed envelope against exactly that shape (strict Ed25519). No network, no I/O: the anchor
  signer (Phase 3) links this crate only. Crates: `stellar-xdr` 28.0.0, `stellar-strkey` 0.0.18,
  `ed25519-dalek` 3.0.0, `sha2` 0.11, `zeroize` 1.9 (the seed is zeroized; `Debug` never prints it).
- **Fixtures:** `tools/fixtures/generate.mjs` (dev only, never shipped) builds the same transactions with
  `@stellar/stellar-sdk` 17.1.0 from fixed test keys and writes `shared/stellar-anchor-vectors.json`; the
  Rust tests reproduce the transaction XDR, the hash and the signed envelope byte for byte (testnet and
  mainnet passphrases, a sequence number above 2^53, and a signature by a separate anchor key).
- **`api/src/chain/`**: `rpc` (`getNetwork`, `getLatestLedger` with the base fee from the ledger
  header, `getFeeStats`, `getLedgerEntries` for the sequence number, `sendTransaction`, `getTransaction`
  with backoff), `horizon` (by hash; outside its window is `OutOfRange`, decided from Horizon's own oldest
  ledger and the ledger we recorded), `archive` (the official history archives by ledger checkpoint;
  compressed and decompressed sizes bounded; record marks checked). `ChainReader` and `Tiered` combine
  them. Whatever a source returns, `verify_anchor` recomputes the hash from the envelope and checks the
  shape, issuer, signer, memo, success and close time itself: a source cannot substitute a transaction.
- **Fee:** `max(base fee from the latest ledger header, p90 of recent inclusion fees)`, never above
  `MAX_FEE_STROOPS`; above it the job fails and alerts (`app.fail_anchor`).
- **Testnet test** (`api/tests/stellar_testnet.rs`, ignored by default:
  `STELLAR_TESTNET=1 cargo test --test stellar_testnet -- --ignored`; add `STELLAR_TESTNET_ARCHIVE=1` to
  also wait for the history archive): fresh Friendbot-funded account each run; the production key layout
  (master weight 2, anchor key weight 1, thresholds 1/2/2, home domain); an anchor signed by the anchor key
  alone succeeds; the same key alone cannot pay (`opBAD_AUTH`) or change signers; a resubmitted envelope is
  not applied twice; Horizon read-back passes the independent check, and another file's hash does not.

### Anchor key validity (decided 28 Sep 2026)

Anchors are signed by an anchor key (weight 1), not the issuer's master key, and the anchor key is
rotated with `set_options` signed by the master key. **The source of truth for which key could sign when
is the issuer account's own signer history on chain.** `actevidence_stellar::signers` extracts every
change to the issuer from transaction envelopes (signer added, re-weighted or removed, master weight, low
threshold, account creation and merge) and replays them, in ledger and apply order, up to the anchor
transaction (changes in earlier transactions of the same ledger count, later ones do not). A key is
valid if its weight met the low threshold just before the anchor: `Valid`, `NotYetAdded`, `Removed`,
`InsufficientWeight`, or `Undetermined` when the history does not reach back to the account's creation.

- **Within Horizon's window** (`api/src/chain/signers.rs`): every operation involving the issuer
  (`/accounts/{id}/operations?join=transactions`, oldest first, paged). Each envelope's hash is
  recomputed and the changes are extracted from the envelope, not from Horizon's parsed fields. If the
  issuer's creation is in the window, the history is complete and chain-only (`Provenance::Chain`).
  Horizon serves this endpoint to our origin, so the verify page can do the same in the browser.
- **Older than Horizon's window:** our records list every signer change (ledger and transaction hash).
  Each listed change is fetched from the history archive and verified; the list must reach back to the
  account's creation and agree with Horizon inside its window. The result is `Provenance::Listed`: each
  change is on chain, but that none is missing from the list rests on our records.
- **In the browser, tier 2:** the browser cannot read the history archives (no CORS), so for signer
  changes older than Horizon's window it can only check what our API returns: each change's envelope is
  signed by the issuer's master key and sets that signer (checkable offline against the issuer account
  key); their ledgers and the list's completeness come from our index, and the tier 2 wording says so.
- **Convenience copy in stellar.toml** (built in Phase 5), clearly labelled as not the proof:

  ```toml
  # Convenience copy. The proof is the issuer account's signer history on the Stellar network.
  [[ACTEVIDENCE_ANCHOR_KEYS]]
  public_key = "G..."
  valid_from = "2026-10-01T12:00:00Z"   # close time of the ledger that added it
  added_ledger = 1234567
  added_tx = "<transaction hash>"
  valid_until = ""                       # empty while active; the removal's close time after rotation
  removed_ledger = 0
  removed_tx = ""
  ```

Tests: `api/stellar/src/signers_tests.rs` (a key valid at the anchor ledger, added after the anchor,
removed before it, same-ledger ordering, thresholds, the master key, a merged account, incomplete
history, extraction from envelopes including another account's transaction and fee bumps),
`api/src/chain/signers_tests.rs` (the same three cases through a mocked Horizon, paging, a
misattributed transaction, a pruned history completed by the verified list, the two sources
disagreeing), and on testnet: B added after anchor 1 is `NotYetAdded` there, A removed before anchor 2 is
`Removed` there, both anchors' own keys are `Valid`, and an anchor signed by the removed key is refused.

## Anchor signer and worker (Phase 3)

**Signer** (`api/signer`, binary `anchor-signer`): the only program that ever holds the anchor key. It
depends on actevidence-stellar, serde and zeroize only; no HTTP, no TCP, no async runtime (checked by
`scripts/graph_check.py`, rules 5 and 6). It listens on a Unix socket (mode 660, in a directory with no
access for others) and reads one JSON line per connection: exactly `job_id` (a UUID), `sha256`,
`sequence`, `fee`, `max_time`; anything else is refused. It signs only actevidence-stellar's anchor shape
for the configured issuer and refuses:

- a fee above `MAX_FEE_STROOPS`; a `max_time` in the past or more than `SIGNER_MAX_TIME_WINDOW_SECS`
  (default 300) ahead;
- more than `SIGNER_MAX_PER_HOUR` (default 60) new signatures in the last hour;
- a second, different transaction for a job while the job's last signed transaction could still be
  applied (its `max_time` has not passed). The identical request returns the same signature again.

Every new signature is appended (and synced) to `SIGNER_STATE_DIR/signing-log.jsonl` (mode 600) before it
leaves the signer: time, job id, hash, sequence, fee, `max_time`, transaction hash; never the key or the
signature. The log is also the signer's memory across restarts for the two limits above; a malformed log
stops it from starting.

**Key handling** (the same rules as barkeep-arc): the key is read from `ANCHOR_SIGNING_SECRET_FILE` only
(a regular file, mode 600, in a mode-700 directory, at most 256 bytes, one `S...` seed); the signer refuses
to start if `ANCHOR_SIGNING_SECRET` is set in its environment, if the file's key is not
`ANCHOR_SIGNER_PUBLIC_KEY`, or if the network is not testnet. The seed lives in zeroized memory; no error
message echoes the file; logs carry events, transaction hashes and error codes only. The worker refuses to
start if either key variable is visible to it. Keys never enter the repository (gitleaks in CI). Lesson
from barkeep-arc, whose testnet keys were lost with a wiped machine: the anchor key is replaceable (the
master key removes it and adds a new one), but the issuer's **master key must have an offline backup**;
the runbooks (Phase 8) make that a checked step.

**Worker** (`actevidence-api anchor-worker`): claims a job, works out the fee (fails the job above the cap,
with an error-level `anchor.failed` log), reads the sequence number, asks the signer, **checks the returned
envelope itself** (our shape, our issuer, the requested sequence, fee, `max_time` and report hash, and the
hash the signer reported), records it, submits it, and waits for it. A job taken over from a stopped worker
is looked up on chain first: found and valid, it is confirmed with no new signature and no resubmission;
not found, it is released for a rebuild only once the chain has closed a ledger after its `max_time` and
the database agrees. A "successful" transaction from the RPC is confirmed only if it passes the same
independent check as a verification. Configuration: `DATABASE_URL_ANCHOR_WORKER` (or `_FILE`),
`STELLAR_NETWORK`, `STELLAR_NETWORK_PASSPHRASE`, `STELLAR_RPC_URL` (https), `ISSUER_ACCOUNT`,
`ANCHOR_SIGNER_PUBLIC_KEY`, `ANCHOR_SIGNER_SOCKET`, `MAX_FEE_STROOPS`; optional `ANCHOR_LEASE_SECS` (120),
`ANCHOR_CONFIRM_WAIT_SECS` (60, at most half the lease), `ANCHOR_MAX_TIME_SECS` (120), `ANCHOR_POLL_SECS`
(3), `ANCHOR_IDLE_SECS` (10).

**Not yet:** the signer and the worker are not in a container image or the server's compose file; that
comes with the deployment hardening (Phase 6), with the signer on `network_mode: none` and its own user.
Mainnet is refused in code by both programs until the owner approves it.

**Tests:** `api/signer/src/tests.rs` (11: parsing, limits, idempotency, one live transaction per job, the
rate cap across a restart, the log's mode and content, key-file rules, the socket) and
`api/tests/anchor_worker.rs` (9, against a simulated RPC, a real signer on a Unix socket and the real
database roles: the happy path, the fee cap, recovery found on chain without resubmitting, recovery rebuilt
only after expiry with exactly one anchor on chain, a signer refusal, one transaction in flight under
concurrency, a wrong signature never recorded, a lying RPC never confirmed; each guarantee was shown to fail
when its check was removed), plus a testnet run through the worker and the signer (ignored by default).

## API endpoints and PDF intake (Phase 4)

`api/src/routes/verified.rs`; OpenAPI in `api/openapi/`.

**Public** (Cloudflare Tunnel; `ae_api_public`, which can only call `app.verification_lookup`):

- `GET /v1/verify/{public_id}` and `GET /v1/verify/by-hash/{sha256}`. The ID (12 characters of lower-case
  Crockford base32) or the hash (64 hex characters, either case) is validated before anything touches the
  database: anything else is `400`. Rate limits: 60 lookups per IP per 10 minutes, 6,000 in total.
- The response: `publicId`, `sha256`, `status` (active or revoked), `revokedReason`, `revokedAt`,
  `issuedAt`, `contentErasedAt`, `anchorState` (pending or confirmed), `network`, `issuerAccount`, and once
  confirmed `txHash`, `ledger`, `anchoredAt` and `envelopeXdr` (the signed envelope, for tier 2). Never the
  title, the customer reference, reservations or the erasure reason. Unknown and reserved IDs are `404`.

**Staff** (tailnet listener, staff token; every action and read audited; `503` until configured):

| Route | Does |
|---|---|
| `POST /staff/v1/verified-reports` | Reserves a public ID (60 bits from a CSPRNG) for a title, an optional customer reference and an optional linked report; returns the ID and the verify URL to print |
| `PUT /staff/v1/verified-reports/{id}/pdf` | Uploads the final PDF (raw body, `application/pdf`). Requires `X-Report-ID-Printed: yes` (the checklist confirmation). Refuses an empty file, a file without the `%PDF-` header or without `%%EOF` in its last 1 KB (`422`), and one over `PDF_MAX_BYTES` (`413`). Stores the exact bytes, activates the report and queues the anchor. Searches the text, including zlib streams (bounded against decompression bombs), for the ID: a miss returns a warning and never blocks. The same PDF under two IDs, or twice, is `409` |
| `GET /staff/v1/verified-reports/{id}` | Full status: the record, the anchor (state, attempts, transaction, last error) and every attempt |
| `GET /staff/v1/verified-reports/{id}/pdf` | The exact bytes, after re-checking them against both stored hashes; `410` once erased |
| `POST .../{id}/revoke` | Revocation with a reason (3 to 500 characters), shown publicly |
| `POST .../{id}/requeue` | A failed anchor back to the queue (`409` otherwise) |
| `POST .../{id}/erase` | Erases the PDF bytes; needs a reason and the exact confirmation `ERASE <id>` |

Configuration (API): `ISSUER_ACCOUNT` turns the staff routes on, with `STELLAR_NETWORK` and
`STELLAR_NETWORK_PASSPHRASE` (testnet only), `ANCHOR_MAX_ATTEMPTS` (5), `PDF_MAX_BYTES` (26214400, the
database's limit) and `VERIFY_BASE_URL` (`https://actevidence.tech/verify/`).

Tests: `api/tests/verified_api.rs` (11: validation before the database, the minimal response through the
lifecycle, rate limits, routes only on the staff listener and only with the token, reserve, the upload's
checks, the ID search in a compressed stream and its warning, concurrent uploads of one PDF, status,
download and audit, revoke, requeue and erase, unconfigured) and `api/src/verified/pdf.rs` (the upload
checks, the search, the decompression bound). The confirmation check, the rate limit, the search and the
decompression bound were each shown to fail their test when removed.

## Verify page and stellar.toml (Phase 5)

`web/pages/verify/`, `web/src/verify/`; built only with `PUBLIC_ENV__VERIFY=1`, off by default, and not to
go live before the API is deployed (docs/DEPLOY.md §13). Testnet only: the build refuses any other network.

- **The page** reads the report ID from `/verify/<id>` (a 200 rewrite to `/verify/`, so the printed
  address stays in the bar) or `?id=`, hashes the chosen file in the browser (SHA-256, WebCrypto; files up
  to 25 MB) and never uploads it. It asks the API by ID, or by hash when there is no ID, then checks the
  record against the network itself (tiers above). An unreachable service, a `5xx`, a `429` or any
  unexpected error is "Could not check": never a pass. Each check is listed with "Passed" or "Failed" in
  text, not only colour.
- **Tier 2 in the browser**: a strict decoder for exactly the anchor transaction shape
  (`web/src/verify/xdr.ts`, no Stellar SDK), the transaction hash, and the Ed25519 signature with
  WebCrypto against the issuer key and the `stellar.toml` anchor keys valid at the anchor time. Tested
  against the Rust SDK's own vectors (`shared/stellar-anchor-vectors.json`).
- **stellar.toml** (`/.well-known/stellar.toml`, generated at build time by `web/scripts/verify-build.mjs`):
  marked `# TESTNET` at the top, the testnet passphrase, `ACCOUNTS` with the issuer, `[DOCUMENTATION]`, and
  `[[ACTEVIDENCE_ANCHOR_KEYS]]` under the comment "Convenience copy. The proof is the issuer account's
  signer history on the Stellar network." Served as `text/plain` with `Access-Control-Allow-Origin: *`
  (SEP-1).
- **Site rules**: no cookies, no storage, `script-src 'self'`; the page's CSP adds only the API and Horizon
  to `connect-src` (docs/SECURITY.md §3b). Every other page keeps the site-wide policy.
- **Wording guard**: every sentence comes from this document (`web/tests/verify-wording.test.ts`, which
  also fails on hard-coded text in the page). The build scans the built page (the visible text of
  `<main>` and every string in the page's own script) for the banned phrases and fails on any. The
  site-wide footer is outside that scan on purpose: it says "not a compliance certificate", a disclaimer
  that is correct and shared by every page.

Tests: `web/tests/verify-xdr.test.ts`, `verify-checks.test.ts` (every outcome, including a forged API
answer and a flipped signature), `verify-config`, `verify-wording`, `verify-build` (mainnet refused, the
page's parser reads back what the build writes, key validity windows, headers, CSP); `web/e2e/verify.e2e.ts` in Chromium against the flagged build, with the API and
Horizon answered at the network layer (tier 1 by keyboard, a forged memo, an unreachable network, the
rewrite, no cookies or storage, only the allowed hosts, no CSP violations, axe WCAG 2.2 AA, the headers of
`stellar.toml` and the page). CI builds and runs them in a separate step (`web.yml`). The wording, the
banned-phrase scan, the memo and signature checks, the build's refusals and the never-throw guard were each
shown to fail their test when removed.

## Tests

`api/tests/verified_db.rs` runs every call as the real role: role boundaries for all four tables, the
reserve/issue/lookup flow and its refusals, immutability (as the table owner), the full state machine,
lease takeover, rebuild only after expiry, the attempt budget, concurrent claims (exactly one in flight)
and concurrent uploads of the same PDF (exactly one report and one anchor), retention, and erasure (function only, bytes gone, index and anchor unchanged, once only).

## Phases

| Phase | Work |
|---|---|
| 1 ✅ | Migration, role, grants, database tests; erasure path |
| 2 ✅ | Stellar core (and anchor key validity from the signer history): XDR build, signing, transaction hash, fixture tests, RPC submit and confirm, `ChainReader` (Horizon, history archives); CORS check; testnet test |
| 3 ✅ | `anchor-signer` (no network, rate cap, signing log), worker, recovery and concurrency tests; testnet run |
| 4 ✅ | Public verify endpoints; staff reserve, upload, status, download, revoke, requeue and erase endpoints |
| 5 ✅ (text awaiting approval) | `/verify/` page and `stellar.toml`, behind `PUBLIC_ENV__VERIFY` |
| 6–8 | Hardening and CI, staging pentest, runbooks. All before any mainnet use. |
