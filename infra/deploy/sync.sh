#!/usr/bin/env bash
# Copies what the server runs from this checkout to /opt/actevidence on the server, over the tailnet:
# the server compose file and tunnel ingress, the PostgreSQL TLS and bootstrap files, and nothing else
# (no secrets, no test compose files; scripts/prod-guard.sh checks this list). It first verifies the
# cosign signatures of the image digests configured on the server, and stops if any fails. Then it
# restarts the stack.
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
# Verify the image signatures the server is about to pull (cosign on this workstation; see docs/DEPLOY.md §7).
ssh "$target" "sudo grep -E '^[A-Z0-9_]+_IMAGE=' /etc/actevidence/actevidence.env" | infra/deploy/verify-images.sh -

# World-readable on purpose: none of these files is secret, and the containers read them as their own
# users (PostgreSQL as uid 70: the init scripts, pg_hba.conf and the bootstrap SQL; cloudflared as
# 65532: the ingress), who are neither the deploy user nor in the actevidence group. Writable by deploy only.
rsync -av --relative --chmod=Du=rwx,Dg=rx,Do=rx,Fu=rw,Fg=r,Fo=r "${files[@]}" "$target:/opt/actevidence/"
ssh "$target" "sudo systemctl restart actevidence.service && sudo systemctl --no-pager status actevidence.service | head -5"
