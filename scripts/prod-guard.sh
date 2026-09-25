#!/usr/bin/env bash
# Production guard: test-only settings must never reach a production configuration or image.
#
#   scripts/prod-guard.sh                      # production config files and rendered compose files
#   scripts/prod-guard.sh --images IMG...      # also inspect built production images
#   scripts/prod-guard.sh --self-test          # prove the guard fails on each forbidden setting
#
# Test-only: infra/compose.e2e.yml and everything it sets (EGRESS_TEST_ALLOW_HOSTS, the .test names, the
# fixture site and canary, the proxy's e2e build target), infra/compose.site-e2e.yml (Cloudflare's public
# Turnstile testing keys and TURNSTILE_TEST_ACCEPT_TESTING_KEYS, the Anthropic mock and ANTHROPIC_BASE_URL),
# local development settings (APP_ENV development/test, TURNSTILE_MODE=disabled, Mailpit, SMTP_TLS=none)
# and test data. Production: the server stack
# (infra/deploy/server), the engine stack (infra/compose.engine.yml), the image Dockerfiles, the host
# configuration, the deploy sync list and the release workflow. CI runs this in security.yml.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

fail=0
report() { echo "::error::prod guard: $*"; fail=1; }

# Patterns that must not appear in a production file (extended regex, case-insensitive).
FORBIDDEN=(
  'EGRESS_TEST_ALLOW_HOSTS'
  'egress-e2e-build'
  'compose\.e2e'
  'target:[[:space:]]*e2e'
  '--target[= ]e2e'
  '[a-z0-9-]+\.test([^a-z0-9_]|$)'
  'TURNSTILE_MODE[:=][[:space:]]*"?disabled'
  'TURNSTILE_VERIFY_URL'
  'APP_ENV[:=][[:space:]]*"?(development|test)'
  'mailpit'
  'E2E_API'
  'E2E_SITE'
  'compose\.site-e2e'
  'TURNSTILE_TEST_ACCEPT_TESTING_KEYS'
  '1x0{20,}AA'
  'ANTHROPIC_BASE_URL'
  'anthropic-mock'
  'SMTP_TLS[:=][[:space:]]*"?none'
  'fixture-site|canary'
  '--no-sandbox'
  'chromiumSandbox:[[:space:]]*false'
  'privileged:[[:space:]]*true'
)

PROD_FILES=(
  infra/deploy/server/compose.yml
  infra/deploy/server/cloudflared.yml
  infra/deploy/server/env.example
  infra/deploy/server/pgbackrest.conf.example
  infra/deploy/server/cloud-init.yaml
  infra/deploy/engine/env.example
  infra/deploy/sync.sh
  infra/compose.engine.yml
  api/Dockerfile
  engine/Dockerfile
  engine/browser/Dockerfile
  infra/postgres/Dockerfile
  .github/workflows/images.yml
)
while IFS= read -r f; do PROD_FILES+=("$f"); done < <(find infra/deploy/server/host -type f | sort)

scan_text() { # label, text on stdin
  local label=$1 text
  text=$(cat)
  for pattern in "${FORBIDDEN[@]}"; do
    if hits=$(grep -n -i -E -e "$pattern" <<<"$text") && [ -n "$hits" ]; then
      report "$label: test-only setting matching /$pattern/:"
      echo "$hits" | head -5
    fi
  done
}

check_files() {
  for f in "${PROD_FILES[@]}"; do
    [ -f "$f" ] || { report "missing production file $f"; continue; }
    # Comments may name what is forbidden ("never set X in production"); only settings count.
    # Not a pipeline: scan_text must run in this shell, or its failures would be lost in a subshell.
    scan_text "$f" < <(grep -v -E '^[[:space:]]*(#|//)' "$f" || true)
  done
}

dummy_secrets() {
  local dir
  dir=$(mktemp -d)
  for s in pg_superuser pw_ae_migrator pw_ae_api_public pw_ae_api_staff pw_ae_maintenance pw_ae_api_engine \
           pgbackrest.conf db_url_migrator db_url_public db_url_staff db_url_maintenance db_url_engine \
           form_signing_key ip_hash_key staff_token_sha256 turnstile_secret_key smtp_password anthropic_api_key \
           tunnel_credentials.json \
           engine_key engine_credential_id browser_ws_path; do : > "$dir/$s"; done
  echo "$dir"
}

check_browser_launch() {
  # launch-server.mjs names --no-sandbox only to reject it; the launch options themselves are checked.
  local f=engine/browser/launch-server.mjs
  grep -q -E '^[[:space:]]*chromiumSandbox: true,' "$f" || report "$f: chromiumSandbox: true is missing"
  if grep -n -E 'chromiumSandbox:[[:space:]]*false|^[[:space:]]*"--no-sandbox",' "$f"; then
    report "$f: the browser would launch without its sandbox"
  fi
}

check_rendered() {
  local secrets rendered_server rendered_engine
  secrets=$(dummy_secrets)
  rendered_server=$(SECRETS_DIR=$secrets POSTGRES_IMAGE=ghcr.io/x/postgres@sha256:0 API_IMAGE=ghcr.io/x/api@sha256:0 \
    TURNSTILE_SITE_KEY=k SMTP_USER=u LEAD_TO_EMAIL=a@b.c STAFF_QUEUE_URL=http://x \
    docker compose -f infra/deploy/server/compose.yml config)
  rendered_engine=$(ENGINE_SECRETS=$secrets ENGINE_API_BASE=https://api.actevidence.tech \
    docker compose -f infra/compose.engine.yml config)
  rm -rf "$secrets"
  scan_text "rendered infra/deploy/server/compose.yml" <<<"$rendered_server"
  scan_text "rendered infra/compose.engine.yml" <<<"$rendered_engine"
  python3 - "$rendered_server" "$rendered_engine" <<'PY' || fail=1
import sys, yaml
server, engine = (yaml.safe_load(t) for t in sys.argv[1:3])
bad = []
for name, svc in server["services"].items():
    for p in svc.get("ports", []):
        if str(p.get("host_ip", "")) != "127.0.0.1":
            bad.append(f"server/{name} publishes {p} beyond loopback")
    if name == "api" and svc["environment"].get("APP_ENV") != "production":
        bad.append("server/api APP_ENV is not production")
    if name == "api" and svc["environment"].get("TURNSTILE_MODE") != "enforce":
        bad.append("server/api TURNSTILE_MODE is not enforce")
    if name == "api" and any("TEST" in k for k in svc["environment"]):
        bad.append("server/api has a test setting")
    if name == "api" and svc["environment"].get("SMTP_PORT") not in ("465", "587"):
        bad.append("server/api SMTP_PORT must be 465 (implicit TLS) or 587 (STARTTLS)")
    if name == "api" and "ANTHROPIC_API_KEY" in svc["environment"]:
        bad.append("server/api: the Anthropic key must come from a secret file, not the environment")
for name, svc in engine["services"].items():
    if svc.get("ports"):
        bad.append(f"engine/{name} publishes a port")
    if "environment" in svc and any("TEST" in k for k in svc["environment"]):
        bad.append(f"engine/{name} has a test setting")
    if svc.get("build", {}).get("target") not in (None, "production"):
        bad.append(f"engine/{name} builds target {svc['build']['target']}")
if not engine["networks"]["browser"].get("internal"):
    bad.append("engine browser network is not internal")
for b in bad:
    print(f"::error::prod guard: {b}")
sys.exit(1 if bad else 0)
PY
  # Tunnel ingress: exactly the public listener, never the staff listener.
  python3 - <<'PY' || fail=1
import sys, yaml
cfg = yaml.safe_load(open("infra/deploy/server/cloudflared.yml"))
rules = cfg["ingress"]
ok = (len(rules) == 2 and rules[0] == {**rules[0], "hostname": "api.actevidence.tech", "service": "http://api:8080"}
      and rules[-1] == {"service": "http_status:404"})
if not ok or any("8081" in str(rule) for rule in rules):
    print("::error::prod guard: tunnel ingress must be exactly api.actevidence.tech -> http://api:8080, then 404")
    sys.exit(1)
PY
}

check_images() {
  for img in "$@"; do
    meta=$(docker image inspect "$img" --format '{{json .Config.Env}} {{json .Config.Labels}} {{json .Config.Cmd}} {{json .Config.Entrypoint}}')
    scan_text "image $img (env, labels, command)" <<<"$meta"
    cid=$(docker create "$img")
    listing=$(docker export "$cid" | tar -t)
    docker rm "$cid" >/dev/null
    if grep -E '(^|/)(tests?|fixtures)/|compose\.e2e\.yml|egress-e2e-build' <<<"$listing" | grep -v -E '^(usr|venv|opt)/.*site-packages|^usr/(lib|share|local/lib)/|^venv/lib/|^ms-playwright/|node_modules/' | head -5 | grep .; then
      report "image $img contains test files (above)"
    fi
    if [[ $img == *egress* ]]; then
      cid=$(docker run -d -e EGRESS_TEST_ALLOW_HOSTS=shop.test "$img")
      code=$(timeout 20 docker wait "$cid" || echo "still running")
      out=$(docker logs "$cid" 2>&1)
      docker rm -f "$cid" >/dev/null
      if [ "$code" != 2 ] || ! grep -q refused_test_setting <<<"$out"; then
        report "production egress image $img does not refuse EGRESS_TEST_ALLOW_HOSTS (exit $code)"
      fi
    fi
  done
}

self_test() {
  # Each injected setting must make the guard fail; the untouched tree must pass.
  local tmp rc
  local injections=(
    "infra/compose.engine.yml|      EGRESS_TEST_ALLOW_HOSTS: shop.test"
    "infra/deploy/server/compose.yml|      TURNSTILE_MODE: disabled"
    "infra/deploy/server/compose.yml|      APP_ENV: development"
    "infra/deploy/server/compose.yml|      TURNSTILE_TEST_ACCEPT_TESTING_KEYS: \"true\""
    "infra/deploy/server/env.example|ANTHROPIC_BASE_URL=http://anthropic-mock:8787"
    "infra/deploy/server/compose.yml|      TURNSTILE_SITE_KEY: 1x00000000000000000000AA"
    "infra/deploy/server/cloudflared.yml|  - hostname: staff.actevidence.tech"
    "infra/deploy/sync.sh|  infra/compose.e2e.yml"
    "infra/deploy/server/host/etc/docker/daemon.json|  \"hosts\": [\"shop.test\"]"
    "engine/browser/launch-server.mjs|  chromiumSandbox: false,"
  )
  # Baseline: an untouched copy must pass, or every "catch" below would be meaningless.
  tmp=$(mktemp -d)
  git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$tmp" 2>/dev/null
  cp -r .git "$tmp/.git"
  if ! (cd "$tmp" && scripts/prod-guard.sh >/dev/null 2>&1); then
    rm -rf "$tmp"
    echo "::error::prod guard self-test: the untouched tree does not pass; the test would prove nothing"
    exit 1
  fi
  rm -rf "$tmp"
  echo "ok: self-test baseline (untouched tree passes)"
  for inj in "${injections[@]}"; do
    file=${inj%%|*}
    line=${inj#*|}
    tmp=$(mktemp -d)
    git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$tmp" 2>/dev/null
    cp -r .git "$tmp/.git"
    printf '%s\n' "$line" >> "$tmp/$file"
    set +e
    (cd "$tmp" && scripts/prod-guard.sh >/dev/null 2>&1)
    rc=$?
    set -e
    rm -rf "$tmp"
    if [ "$rc" -eq 0 ]; then echo "::error::prod guard self-test: did not catch '$line' in $file"; fail=1
    else echo "ok: self-test caught '$line' in $file"; fi
  done
}

mode=${1:-}
case "$mode" in
  --self-test) self_test ;;
  --images) shift; check_files; check_browser_launch; check_rendered; check_images "$@" ;;
  *) check_files; check_browser_launch; check_rendered ;;
esac
if [ "$fail" -ne 0 ]; then exit 1; fi
echo "prod guard: clean${mode:+ ($mode)}"
