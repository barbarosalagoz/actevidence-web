#!/usr/bin/env bash
# Quarterly restore drill against Cloudflare R2 (docs/DEPLOY.md, "Quarterly restore drill against R2").
# Runs on the workstation, never on the server. It restores the latest backup from the real bucket into a
# throwaway Docker volume, starts PostgreSQL on it (WAL replayed with pgBackRest's archive-get, which only
# reads), compares the row count of every app table with production over the tailnet (read-only), then
# removes the container, the volume and the temporary configuration.
#
# Needs: docker; ssh host `actevidence-api` (the deploy user, passwordless sudo); the release file with the
# PostgreSQL image digest (RELEASE_ENV, default: the newest ~/.config/actevidence/release-*.env); and these
# GNOME keyring entries (secret-tool): service r2-pgbackrest with fields endpoint, access_key, secret_key,
# and service pgbackrest-cipher with field passphrase.
#
# The pgBackRest config is rendered from the keyring into /dev/shm (tmpfs) and shredded on exit. It is
# mounted read-only and the drill server starts with archive_mode=off, so nothing is ever pushed to R2.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
if [ -z "${RELEASE_ENV:-}" ]; then
  releases=(~/.config/actevidence/release-*.env)
  RELEASE_ENV=${releases[-1]}
fi
IMG=$(grep '^POSTGRES_IMAGE=' "$RELEASE_ENV" | cut -d= -f2-)
[ -n "$IMG" ] || { echo "no POSTGRES_IMAGE in $RELEASE_ENV" >&2; exit 1; }
CONF=$(mktemp /dev/shm/pgbr.XXXXXX)
WORK=$(mktemp -d /dev/shm/drill.XXXXXX)
VOL=actevidence-drill-$(date +%Y%m%d)
cleanup() {
  shred -u "$CONF" 2>/dev/null || true
  rm -rf "$WORK"
  docker rm -f drill-pg >/dev/null 2>&1 || true
  docker volume rm "$VOL" >/dev/null 2>&1 || true
  echo "cleanup: config shredded, container and volume removed"
}
trap cleanup EXIT

python3 - "$CONF" "$here/../deploy/server/pgbackrest.conf.example" <<'PY'
import pathlib, re, subprocess, sys
def kr(service, field):
    return subprocess.run(['secret-tool', 'lookup', 'service', service, 'field', field],
                          capture_output=True, text=True, check=True).stdout.strip()
values = {
    'repo1-s3-endpoint': re.sub(r'^https://', '', kr('r2-pgbackrest', 'endpoint')),
    'repo1-s3-key': kr('r2-pgbackrest', 'access_key'),
    'repo1-s3-key-secret': kr('r2-pgbackrest', 'secret_key'),
    'repo1-cipher-pass': kr('pgbackrest-cipher', 'passphrase'),
}
for v in values.values():
    if not v:
        sys.exit('a keyring entry is empty')
out = []
for line in pathlib.Path(sys.argv[2]).read_text().splitlines():
    key = line.split('=', 1)[0]
    out.append(f'{key}={values[key]}' if key in values else line)
pathlib.Path(sys.argv[1]).write_text('\n'.join(out) + '\n')
PY
chmod 644 "$CONF" # read by uid 70 inside the containers; the file lives in memory and is shredded on exit

echo "== 1. info from R2 (proves the bucket, the token and the passphrase)"
docker run --rm -v "$CONF:/etc/pgbackrest/pgbackrest.conf:ro" --user 70:70 "$IMG" pgbackrest --stanza=actevidence info

echo "== 2. restore the latest backup into a throwaway volume"
docker run --rm -v "$CONF:/etc/pgbackrest/pgbackrest.conf:ro" -v "$VOL:/var/lib/postgresql" --user 70:70 "$IMG" \
  sh -c 'mkdir -p -m 0700 /var/lib/postgresql/18/docker && pgbackrest --stanza=actevidence --log-level-console=warn restore && echo restore-ok'

echo "== 3. start PostgreSQL on the restored data (archive_mode off: it must never push WAL to R2)"
# The config stays mounted: recovery replays WAL with pgBackRest's restore_command (archive-get, reads only).
docker run -d --name drill-pg --user 70:70 -v "$CONF:/etc/pgbackrest/pgbackrest.conf:ro" -v "$VOL:/var/lib/postgresql" "$IMG" \
  postgres -c archive_mode=off >/dev/null
for _ in $(seq 1 45); do docker exec drill-pg pg_isready -U postgres -q 2>/dev/null && break; sleep 2; done
docker logs drill-pg 2>&1 | grep -E 'recovery|redo|ready to accept|FATAL|ERROR' | tail -6
docker exec drill-pg pg_isready -U postgres -q || { echo "PostgreSQL did not come up; full log:"; docker logs drill-pg 2>&1 | tail -30; exit 1; }

echo "== 4. table counts: restored vs production"
Q="select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from app.%I', table_name), false, true, '')))[1]::text::int as rows from information_schema.tables where table_schema='app' order by 1"
docker exec drill-pg psql -U postgres -d actevidence -tA -F' ' -c "$Q" > "$WORK/restored.txt"
# shellcheck disable=SC2029 # $Q expands here on purpose: the server runs the finished query
ssh actevidence-api "C=\"docker compose --env-file /etc/actevidence/actevidence.env -f /opt/actevidence/infra/deploy/server/compose.yml\"; sudo \$C exec -T -u postgres postgres psql -U postgres -d actevidence -tA -F' ' -c \"$Q\"" > "$WORK/production.txt"
if diff "$WORK/restored.txt" "$WORK/production.txt"; then
  echo "counts identical ($(wc -l < "$WORK/restored.txt") tables)"
else
  echo "counts differ (rows written since the backup are expected; anything else is a finding)"
fi
echo "== drill done $(date -u +%FT%TZ). Record the date and the result in DEPLOY.md (Dates to keep)."
