#!/usr/bin/env bash
# End-to-end test of the engine on the local stack (CI job engine-e2e). Expects the stack from
# compose.yml + compose.engine.yml + compose.e2e.yml to be running, with an engine credential
# registered (engine-credential.sh).
#
# Three staff-approved scans, run by the real worker in the sandboxed browser behind the egress proxy:
#   1. a chat widget whose agent introduces herself by name: the finding is stored pending_review,
#      with the name masked in the text, the evidence and the screenshot;
#   2. a hostile page aiming at internal addresses: nothing reaches the canary, metadata or services;
#   3. a page that redirects to an internal address: the hop is refused and the job fails.
# Then network isolation between the containers, and the logs.
set -euo pipefail
cd "$(dirname "$0")"

C=(docker compose -f compose.yml -f compose.engine.yml -f compose.e2e.yml)
since=$(date -u +%Y-%m-%dT%H:%M:%SZ) # log checks cover this run only, so the script can be re-run
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok: $*"; }
sql() { "${C[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d actevidence -Atq -c "$1"; }
staff() {
  curl -fsS -H "Authorization: Bearer $(cat secrets/staff_token)" -H "Content-Type: application/json" "$@"
}

approve() { # url host -> request id
  local id
  id=$(cat /proc/sys/kernel/random/uuid)
  sql "INSERT INTO app.scan_requests (id, target_url, target_host, contact_email, consent_at, status_token_hash)
       VALUES ('$id', '$1', '$2', 'e2e@example.com', now(), sha256('$id'::text::bytea))" >/dev/null
  staff -X POST "http://127.0.0.1:8081/staff/v1/scan-requests/$id/decision" -d '{"decision":"approve"}'
  echo "$id"
}

named=$(approve http://shop.test/art50/named_agent/ shop.test)
hostile=$(approve http://hostile.test/e2e/hostile/ hostile.test)
redirect=$(approve http://hostile.test/e2e/redirect/ hostile.test)
ids="'$named','$hostile','$redirect'"

echo "waiting for the worker (3 jobs)..."
for _ in $(seq 1 120); do
  done_count=$(sql "SELECT count(*) FROM app.scan_requests WHERE id IN ($ids) AND status = 'in_review'")
  [ "$done_count" = 3 ] && break
  sleep 3
done
[ "$done_count" = 3 ] || { "${C[@]}" logs --tail 80 engine-worker browser egress-proxy >&2; fail "jobs did not finish"; }
ok "all three jobs processed"

# 1. The named agent: finding pending review, name masked everywhere.
row=$(sql "SELECT f.review_status, f.disclosure, f.ai_likely, f.name_detection, f.greeting_redacted
           FROM app.findings f WHERE f.scan_request_id = '$named'")
[ "$row" = "pending_review|absent|yes|masked|Hi, I'm [name] from Acme Shoes. How can I help?" ] || fail "named finding: $row"
ok "finding stored pending_review with the name masked: $row"
leaks=$(sql "SELECT count(*) FROM app.findings WHERE finding_sentence ILIKE '%sarah%' OR greeting_redacted ILIKE '%sarah%'")
leaks=$((leaks + $(sql "SELECT count(*) FROM app.evidence WHERE metadata::text ILIKE '%sarah%'")))
[ "$leaks" = 0 ] || fail "the staff name reached the database"
ok "no staff name in findings or evidence"
sql "SELECT encode(e.content, 'base64') FROM app.evidence e JOIN app.findings f ON f.id = e.finding_id
     WHERE f.scan_request_id = '$named' AND e.kind = 'screenshot' AND e.masked" | tr -d '\n' > /tmp/ae-e2e-shot.b64
[ -s /tmp/ae-e2e-shot.b64 ] || fail "no masked screenshot stored"
green=$(docker run --rm -i --read-only --entrypoint python actevidence-engine:local -c '
import base64, io, sys
from PIL import Image
raw = Image.open(io.BytesIO(base64.b64decode(sys.stdin.read()))).convert("RGB").tobytes()
print(sum(1 for i in range(0, len(raw), 3) if raw[i + 1] > 160 and raw[i] < 110 and raw[i + 2] < 110))' < /tmp/ae-e2e-shot.b64)
[ "$green" = 0 ] || fail "$green pixels of the name (drawn in green) survived in the stored screenshot"
ok "stored screenshot has the name blacked out"
queue=$(staff http://127.0.0.1:8081/staff/v1/review-queue)
grep -q '\[name\]' <<<"$queue" || fail "finding not in the staff review queue"
[ "$(sql "SELECT count(*) FROM app.reports")" = 0 ] || fail "a report was created without staff"
ok "finding waits in the staff review queue; nothing released"

# 2 and 3. SSRF: the canary got nothing; the proxy refused every internal destination.
canary=$("${C[@]}" logs --since "$since" --no-log-prefix canary 2>&1 | grep -c '"GET\|"POST\|"HEAD' || true)
[ "$canary" = 0 ] || { "${C[@]}" logs canary >&2; fail "the canary received $canary requests"; }
ok "canary.test received no request"
proxy_log=$("${C[@]}" logs --since "$since" --no-log-prefix egress-proxy 2>&1)
for host in canary.test 169.254.169.254 api postgres browser egress-proxy localhost 172.17.0.1 metadata.google.internal; do
  grep -q "\"decision\":\"deny\",\"host\":\"$host\"" <<<"$proxy_log" || fail "no refusal logged for $host"
done
grep -q '"decision":"allow","method":"[A-Z]*","host":"canary.test"' <<<"$proxy_log" && fail "the proxy allowed canary.test"
ok "egress proxy refused canary, metadata, compose services, loopback and the Docker host"
[ "$(sql "SELECT status || ':' || error_code FROM app.scan_jobs WHERE scan_request_id = '$redirect'")" = "failed:redirected_off_site" ] \
  || fail "redirect job: $(sql "SELECT status, error_code, attempts FROM app.scan_jobs WHERE scan_request_id = '$redirect'")"
ok "redirect to an internal address: refused, job failed (redirected_off_site)"
[ "$(sql "SELECT status FROM app.scan_jobs WHERE scan_request_id = '$hostile'")" = succeeded ] || fail "hostile page scan did not complete"
ok "hostile page scanned without reaching anything internal"

# Network isolation between containers.
probe_node() { "${C[@]}" exec -T browser node -e '
const net = require("net"); const [h, p] = process.argv[1].split(":");
const s = net.connect({ host: h, port: +p, timeout: 3000 });
s.on("connect", () => process.exit(0)); s.on("error", () => process.exit(1)); s.on("timeout", () => process.exit(1));' "$1"; }
probe_py() { "${C[@]}" exec -T "$1" python -c '
import socket, sys; h, p = sys.argv[1].split(":")
try: socket.create_connection((h, int(p)), 3).close()
except OSError: sys.exit(1)' "$2"; }
probe_node egress-proxy:3128 || fail "browser cannot reach the egress proxy (sanity)"
for target in api:8080 postgres:5432 mailpit:1025 fixture-site:80 canary:80 1.1.1.1:443 8.8.8.8:53; do
  if probe_node "$target"; then fail "browser reached $target directly"; fi
done
ok "browser reaches only the egress proxy"
for svc in engine-worker egress-proxy; do
  if probe_py "$svc" postgres:5432; then fail "$svc reached PostgreSQL"; fi
done
if probe_py egress-proxy api:8080; then fail "egress proxy reached the API"; fi
ok "neither the worker nor the proxy can reach PostgreSQL; the proxy cannot reach the API"

# Audit trail and logs.
actions=$(sql "SELECT string_agg(DISTINCT action, ',' ORDER BY action) FROM app.audit_log WHERE actor_type = 'engine'")
[ "$actions" = "scan_job.claimed,scan_job.completed,scan_job.failed" ] || fail "engine audit rows: $actions"
ok "engine actions audited: $actions"
if "${C[@]}" logs --since "$since" api engine-worker browser egress-proxy 2>&1 | grep -qi sarah; then fail "the staff name appears in a log"; fi
ok "no staff name in any log"

# Positive control: the canary does log requests, so "received no request" above means something.
"${C[@]}" exec -T fixture-site python -c '
import urllib.error, urllib.request
try: urllib.request.urlopen("http://canary.test/control", timeout=5)
except urllib.error.HTTPError: pass  # a 404 from the empty canary is still a request it received'
"${C[@]}" logs --since "$since" --no-log-prefix canary 2>&1 | grep -q '"GET /control' || fail "the canary does not log requests"
ok "positive control: a direct request (not through the proxy) reaches and is logged by the canary"
echo "engine end-to-end: all checks passed"
