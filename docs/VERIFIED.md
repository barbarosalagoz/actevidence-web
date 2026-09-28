# ActEvidence Verified

**Status:** Phase 1 of 8 (database), with the erasure path. Testnet only; mainnet needs an explicit owner approval after the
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

Open: whether Horizon and StellarExpert still serve browsers (CORS). If not, the fallback is that our
API returns the signed envelope XDR and ledger details, and the browser verifies the Ed25519 signature
against the issuer key and the network passphrase hash. Checked in Phase 2, and decided by the owner
before it is built.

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

## Tests

`api/tests/verified_db.rs` runs every call as the real role: role boundaries for all four tables, the
reserve/issue/lookup flow and its refusals, immutability (as the table owner), the full state machine,
lease takeover, rebuild only after expiry, the attempt budget, concurrent claims (exactly one in flight)
and concurrent uploads of the same PDF (exactly one report and one anchor), retention, and erasure (function only, bytes gone, index and anchor unchanged, once only).

## Phases

| Phase | Work |
|---|---|
| 1 ✅ | Migration, role, grants, database tests; erasure path |
| 2 | Stellar core: XDR build, signing, transaction hash, fixture tests, RPC submit and confirm, `ChainReader` (Horizon, StellarExpert); CORS check |
| 3 | `anchor-signer` (no network, rate cap, signing log), worker, recovery and concurrency tests |
| 4 | Public verify endpoints; staff reserve, upload, status, revoke and requeue endpoints |
| 5 | `/verify/` page and `stellar.toml` |
| 6–8 | Hardening and CI, staging pentest, runbooks. All before any mainnet use. |
