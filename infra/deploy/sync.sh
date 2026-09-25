#!/usr/bin/env bash
# Copies what the server runs from this checkout to /opt/actevidence on the server, over the tailnet:
# the server compose file and tunnel ingress, the PostgreSQL TLS and bootstrap files, and nothing else
# (no secrets, no test compose files; scripts/prod-guard.sh checks this list). Then restarts the stack.
#   infra/deploy/sync.sh deploy@actevidence-api
set -euo pipefail
target=${1:?usage: sync.sh deploy@<tailnet host>}
cd "$(git rev-parse --show-toplevel)"
files=(
  infra/deploy/server/compose.yml
  infra/deploy/server/cloudflared.yml
  infra/deploy/server/env.example
  infra/deploy/server/pgbackrest.conf.example
  infra/postgres/pg_hba.conf
  infra/postgres/gen-certs.sh
  infra/postgres/init/10-bootstrap.sh
  db/bootstrap/roles.sql
  db/bootstrap/database.sql
)
rsync -av --relative --chmod=Du=rwx,Dg=rx,Do=,Fu=rw,Fg=r,Fo= "${files[@]}" "$target:/opt/actevidence/"
ssh "$target" "sudo systemctl restart actevidence.service && sudo systemctl --no-pager status actevidence.service | head -5"
