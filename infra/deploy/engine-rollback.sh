#!/usr/bin/env bash
# Rolls the workstation engine stack back to a set of previously tagged images and recreates it with the
# launch settings (docs/DEPLOY.md, "Engine releases"). Before every engine release, the running images are
# tagged actevidence-{engine,browser,egress}:rollback-<version>; this script points :local back at them.
#
# Usage: infra/deploy/engine-rollback.sh <version>        e.g. infra/deploy/engine-rollback.sh 0.1.0
# Env:   ENGINE_API_BASE (default https://api.actevidence.tech), ENGINE_SECRETS (default ~/.config/actevidence-engine)
set -euo pipefail
version=${1:?usage: engine-rollback.sh <version>  (the suffix of the rollback-<version> tags)}
cd "$(dirname "$0")/.."
for img in engine browser egress; do
  docker image inspect "actevidence-$img:rollback-$version" >/dev/null 2>&1 || { echo "no image actevidence-$img:rollback-$version" >&2; exit 1; }
done
for img in engine browser egress; do
  docker tag "actevidence-$img:rollback-$version" "actevidence-$img:local"
done
ENGINE_API_BASE=${ENGINE_API_BASE:-https://api.actevidence.tech} ENGINE_SECRETS=${ENGINE_SECRETS:-$HOME/.config/actevidence-engine} \
  docker compose -f compose.engine.yml up -d --force-recreate --wait --wait-timeout 300
docker compose -f compose.engine.yml logs --since 2m browser | grep -o '{"event":"browser.ready"[^}]*}' | tail -1
docker compose -f compose.engine.yml exec -T engine-worker python -c "import actevidence_engine as e; print('engine', e.__version__)"
echo "rolled back to the rollback-$version images; check the worker's credential lastUsedAt on the staff listener"
