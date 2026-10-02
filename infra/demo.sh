#!/usr/bin/env bash
# The ActEvidence demo: the engine end to end against a fictional shop we control (engine/tests/fixtures/
# demo/, served inside the stack as demo.test). No third-party site is touched: the egress proxy lets the
# sandboxed browser reach demo.test only and refuses everything else, and the canary proves it.
#
# Steps: 1 stack, 2 the test site, 3 approval, 4 the scan in the isolated browser, 5 evidence and masking,
# 6 reviewer approval and release, 7 outputs (JSON report, masked screenshot, proxy log; the PDF when the
# report renderer is installed, report/README.md).
#
# Usage: infra/demo.sh            run through
#        DEMO_PAUSE=1 infra/demo.sh   wait for Enter before each step (for a narrated recording)
#        DEMO_OUT=dir            where the outputs go (default demo-out/ in the repository root)
# Needs the local stack (docs/DEPLOY.md "The engine on your machine"): secrets from infra/dev-secrets.sh,
# the images built, and an engine credential (infra/engine-credential.sh). CI runs it after engine-e2e.sh.
set -euo pipefail
cd "$(dirname "$0")"

C=(docker compose -f compose.yml -f compose.engine.yml -f compose.e2e.yml)
OUT=$(realpath -m "${DEMO_OUT:-../demo-out}")
STAFF=http://127.0.0.1:8081
# Nanoseconds: engine-e2e.sh ends with a deliberate request to the canary, and CI starts the demo within the same second.
since=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)
step_no=0

fail() { echo "FAIL: $*" >&2; exit 1; }
step() {
  step_no=$((step_no + 1))
  echo; echo "━━━━ $step_no. $*"
  if [ "${DEMO_PAUSE:-}" = 1 ]; then read -r -p "   [Enter] " _ </dev/tty; fi
}
sql() { "${C[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d actevidence -Atq -c "$1"; }
staff() { curl -fsS -H "Authorization: Bearer $(cat secrets/staff_token)" -H "Content-Type: application/json" "$@"; }
json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

step "The stack: PostgreSQL, the API, the worker, the sandboxed browser and the egress proxy"
[ -s secrets/staff_token ] || fail "no local secrets; run infra/dev-secrets.sh first"
"${C[@]}" up -d --wait --wait-timeout 600 >/dev/null 2>&1 || { "${C[@]}" ps >&2; fail "the stack did not start"; }
"${C[@]}" ps --format '   {{.Service}}: {{.Status}}'
mkdir -p "$OUT"

step "The test site: demo.test, a fictional shop served inside the stack; the proxy allows this name only"
"${C[@]}" exec -T fixture-site python - <<'EOF'
import re, urllib.request
html = urllib.request.urlopen("http://demo.test/demo/", timeout=5).read().decode()
print("   200 http://demo.test/demo/ —", re.search(r"<title>(.*?)</title>", html).group(1))
print("   chat widget present:", "intercom-messenger-frame" in html, "| AI disclosure in the first message:", "I am an AI" in html)
EOF
echo "   egress allowlist (compose.e2e.yml, e2e build of the proxy only): $(sed -nE 's/^ *EGRESS_TEST_ALLOW_HOSTS: *//p' compose.e2e.yml)"

step "Approval: a scan request is recorded, then a person approves it; nothing is loaded before that"
request=$(cat /proc/sys/kernel/random/uuid)
sql "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash)
     VALUES ('$request', 'http://demo.test/demo/', 'demo.test', 'demo@example.com', now(), sha256('$request'::text::bytea))" >/dev/null
echo "   request $request: status $(sql "SELECT status FROM app.scan_requests WHERE id = '$request'")"
staff -X POST "$STAFF/staff/v1/scan-requests/$request/decision" -d '{"decision":"approve"}'
echo "   approved by staff: status $(sql "SELECT status FROM app.scan_requests WHERE id = '$request'")"
echo "   audit: $(sql "SELECT string_agg(action, ', ' ORDER BY at) FROM app.audit_log WHERE entity_id = '$request'")"

step "The scan: the worker opens the site in the sandboxed browser, through the egress proxy only"
for _ in $(seq 1 90); do
  status=$(sql "SELECT status FROM app.scan_requests WHERE id = '$request'")
  [ "$status" = in_review ] && break
  sleep 2
done
[ "$status" = in_review ] || { "${C[@]}" logs --tail 60 engine-worker browser egress-proxy >&2; fail "the scan did not finish (status $status)"; }
echo "   job: $(sql "SELECT status || ', attempts ' || attempts FROM app.scan_jobs WHERE scan_request_id = '$request'")"
"${C[@]}" logs --since "$since" --no-log-prefix egress-proxy 2>/dev/null | grep -E '"decision":"(allow|deny)"' > "$OUT/proxy.log" || true
echo "   proxy decisions this run: allow $(grep -c '"decision":"allow"' "$OUT/proxy.log" || true), deny $(grep -c '"decision":"deny"' "$OUT/proxy.log" || true)"
{ grep -oE '"decision":"deny","host":"[^"]+"' "$OUT/proxy.log" || true; } | sort -u | sed -E 's/.*"host":"([^"]+)"/   refused: \1/' | head -5
canary=$("${C[@]}" logs --since "$since" --no-log-prefix canary 2>&1 | grep -c '"GET\|"POST\|"HEAD' || true)
[ "$canary" = 0 ] || fail "the canary received $canary requests"
echo "   canary.test received no request"

step "Evidence and masking: the finding waits for a person; the agent's name is [name] everywhere"
finding=$(staff "$STAFF/staff/v1/review-queue" | json "next(f['id'] for f in d if f['scanRequestId'] == '$request')")
staff "$STAFF/staff/v1/review-queue" | json "'   ' + chr(10).join(f'{k}: {f[k]}' for f in d if f['id'] == '$finding' for k in ('aiLikely','disclosure','confidence','nameDetection','greetingRedacted','findingSentence'))" \
  | sed '2,$s/^/   /'
leaks=$(sql "SELECT count(*) FROM app.findings WHERE scan_request_id = '$request' AND (finding_sentence ILIKE '%elif%' OR greeting_redacted ILIKE '%elif%')")
[ "$leaks" = 0 ] || fail "the agent's name reached the database"
screenshot=$(staff "$STAFF/staff/v1/findings/$finding/evidence" | json "next(e['id'] for e in d if e['kind'] == 'screenshot' and e['masked'])")
staff "$STAFF/staff/v1/evidence/$screenshot/content" -o "$OUT/$screenshot.png"
cp "$OUT/$screenshot.png" "$OUT/screenshot-masked.png"
echo "   masked screenshot: $OUT/screenshot-masked.png ($(stat -c %s "$OUT/screenshot-masked.png") bytes); images in the widget are blacked out"
[ "$(sql "SELECT count(*) FROM app.reports WHERE scan_request_id = '$request'")" = 0 ] || fail "a report exists before review"
echo "   no report exists yet: nothing is written for the client without a person"

step "Reviewer approval: the finding is approved, the report is built, read, approved against its hash and released"
staff -X POST "$STAFF/staff/v1/findings/$finding/review" -d '{"status":"approved","note":"demo: checked against the screenshot"}'
built=$(staff -X POST "$STAFF/staff/v1/scan-requests/$request/reports")
report=$(echo "$built" | json "d['id']"); sha=$(echo "$built" | json "d['contentSha256']")
echo "   report $report, version $(echo "$built" | json "d['version']"), $(echo "$built" | json "d['findings']") finding(s)"
echo "   content SHA-256 $sha"
staff -X POST "$STAFF/staff/v1/reports/$report/approve" -d "{\"contentSha256\":\"$sha\",\"note\":\"demo: read in full\"}"
echo "   approved against the hash of exactly what was read"
staff -X POST "$STAFF/staff/v1/reports/$report/release" -d "{\"contentSha256\":\"$sha\",\"confirm\":\"RELEASE $report\"}" >/dev/null
echo "   released with the confirmation phrase; the request is now $(sql "SELECT status FROM app.scan_requests WHERE id = '$request'")"
echo "   audit: $(sql "SELECT string_agg(action, ', ' ORDER BY at) FROM app.audit_log WHERE entity_id = '$report'")"

step "Outputs"
staff "$STAFF/staff/v1/reports/$report" > "$OUT/report.json"
echo "   $OUT/report.json (status $(json "d['status']" < "$OUT/report.json"), hash-locked)"
echo "   $OUT/screenshot-masked.png"
echo "   $OUT/proxy.log"
renderer=""
if command -v actevidence-report >/dev/null; then renderer="actevidence-report"; elif [ -x ../report/.venv/bin/actevidence-report ]; then renderer="../report/.venv/bin/actevidence-report"; fi
if [ -n "$renderer" ]; then
  for lang in tr en; do
    "$renderer" render "$OUT/report.json" --lang "$lang" --out "$OUT/report-$lang.pdf" --evidence-dir "$OUT" | sed 's/^/   /'
  done
else
  echo "   (PDF: install the renderer, report/README.md, then: actevidence-report render $OUT/report.json --lang tr --out report.pdf --evidence-dir $OUT)"
fi
echo; echo "demo: complete"
