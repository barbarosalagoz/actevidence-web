#!/usr/bin/env bash
# Local stack only: creates an engine key in infra/secrets/ (if there is none) and registers its public
# key with the local API's staff listener. Needs the stack from infra/compose.yml running and the engine
# image built (docker compose -f infra/compose.yml -f infra/compose.engine.yml build engine-worker).
# Production keys are created on the engine machine, outside the repository (docs/HOSTING.md).
set -euo pipefail
cd "$(dirname "$0")/secrets"
image=actevidence-engine:local
if [ ! -s engine_key ]; then
  docker run --rm --read-only --user "$(id -u):$(id -g)" -v "$PWD:/out" "$image" keygen --out /out/engine_key >/dev/null
  # Dev only, like the other files here: readable by the containers' non-root users.
  chmod 0644 engine_key
fi
if [ -s engine_credential_id ]; then
  echo "engine credential already registered: $(cat engine_credential_id)"
  exit 0
fi
public_key=$(docker run --rm --read-only -v "$PWD/engine_key:/key:ro" "$image" public-key /key)
curl -fsS -X POST http://127.0.0.1:8081/staff/v1/engine-credentials \
  -H "Authorization: Bearer $(cat staff_token)" -H "Content-Type: application/json" \
  -d "{\"label\":\"local\",\"publicKey\":\"${public_key}\",\"validDays\":30}" |
  sed -E 's/.*"id":"([0-9a-f-]{36})".*/\1/' > engine_credential_id
grep -Eq '^[0-9a-f-]{36}$' engine_credential_id
chmod 0644 engine_credential_id
echo "engine credential registered: $(cat engine_credential_id)"
