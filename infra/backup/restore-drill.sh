#!/usr/bin/env bash
# Backup restore drill: pgBackRest with the production settings against a local S3 service standing in for
# Cloudflare R2 (docs/DEPLOY.md, "Backups"). Runs in CI (deploy.yml) and by hand. It:
#   1. seeds data, takes a full backup and archives WAL;
#   2. writes more rows, takes a differential backup, writes more, notes a target time, writes more;
#   3. restores a fresh server to that point in time and checks the row counts;
#   4. checks the repository is encrypted: a plaintext marker never appears in it, the info says
#      aes-256-cbc, and the repository cannot be read with a wrong passphrase.
# The same steps against R2 are the quarterly manual drill (docs/DEPLOY.md).
set -euo pipefail
cd "$(dirname "$0")"

export DRILL_WORK DRILL_S3_SECRET
DRILL_WORK=$(mktemp -d)
DRILL_S3_SECRET=$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')
C=(docker compose -f compose.drill.yml)
cleanup() { "${C[@]}" down -v --remove-orphans >/dev/null 2>&1 || true; rm -rf "$DRILL_WORK"; }
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; "${C[@]}" logs --tail 40 >&2 || true; exit 1; }
ok() { echo "ok: $*"; }
MARKER="plaintext-marker-$(head -c 6 /dev/urandom | od -An -tx1 | tr -d ' \n')"

# TLS for the S3 stand-in (pgBackRest talks to S3 over TLS only, and verifies it).
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 1 -subj "/CN=drill CA" \
  -keyout "$DRILL_WORK/ca.key" -out "$DRILL_WORK/ca.crt" 2>/dev/null
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -subj "/CN=s3" \
  -keyout "$DRILL_WORK/s3.key" -out "$DRILL_WORK/s3.csr" 2>/dev/null
printf 'subjectAltName=DNS:s3\n' > "$DRILL_WORK/ext.cnf"
openssl x509 -req -in "$DRILL_WORK/s3.csr" -CA "$DRILL_WORK/ca.crt" -CAkey "$DRILL_WORK/ca.key" -CAcreateserial \
  -days 1 -extfile "$DRILL_WORK/ext.cnf" -out "$DRILL_WORK/s3.crt" 2>/dev/null
chmod 0644 "$DRILL_WORK"/*

cipher_pass=$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n')
cat > "$DRILL_WORK/pgbackrest.conf" <<CONF
[global]
repo1-type=s3
repo1-path=/drill
repo1-s3-bucket=drill-backups
repo1-s3-endpoint=s3
repo1-storage-port=7070
repo1-s3-region=auto
repo1-s3-uri-style=path
repo1-storage-ca-file=/work/ca.crt
repo1-s3-key=drill-access-key
repo1-s3-key-secret=${DRILL_S3_SECRET}
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=${cipher_pass}
repo1-retention-full=4
compress-type=zst
start-fast=y
log-level-console=warn
log-level-file=off
lock-path=/tmp/pgbackrest

[drill]
pg1-path=/var/lib/postgresql/18/docker
CONF
chmod 0644 "$DRILL_WORK/pgbackrest.conf"

"${C[@]}" up -d s3
for _ in $(seq 1 30); do # create the bucket through the S3 API (SigV4), as with R2
  curl -fsS -o /dev/null --cacert "$DRILL_WORK/ca.crt" --resolve "s3:${DRILL_S3_PORT:-17070}:127.0.0.1" \
    --aws-sigv4 "aws:amz:auto:s3" --user "drill-access-key:$DRILL_S3_SECRET" \
    -X PUT "https://s3:${DRILL_S3_PORT:-17070}/drill-backups" && break
  sleep 1
done
"${C[@]}" up -d --wait pg
pgbr() { "${C[@]}" exec -T -u postgres pg pgbackrest --stanza=drill "$@"; }
sql() { "${C[@]}" exec -T pg psql -v ON_ERROR_STOP=1 -U postgres -Atq -c "$1"; }

pgbr stanza-create
pgbr check
sql "CREATE TABLE drill (id integer PRIMARY KEY, note text NOT NULL)"
sql "INSERT INTO drill SELECT g, '$MARKER' FROM generate_series(1, 1000) g"
pgbr backup --type=full
sql "INSERT INTO drill SELECT g, '$MARKER' FROM generate_series(1001, 2000) g"
pgbr backup --type=diff
sql "INSERT INTO drill SELECT g, '$MARKER' FROM generate_series(2001, 2500) g"
target=$(sql "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'")
sleep 1
sql "INSERT INTO drill SELECT g, '$MARKER' FROM generate_series(2501, 3000) g"
sql "SELECT pg_switch_wal()" >/dev/null
pgbr check # waits until the current WAL segment is archived
backups=$(pgbr info --output=json | python3 -c 'import json,sys; d=json.load(sys.stdin)[0]; print(",".join(b["type"] for b in d["backup"]), d["repo"][0]["cipher"])')
[ "$backups" = "full,diff aes-256-cbc" ] || fail "unexpected backup set: $backups"
ok "full and differential backups taken, WAL archived, repository cipher aes-256-cbc"

# The original server is gone; restore a fresh one to the target time.
"${C[@]}" stop pg >/dev/null
"${C[@]}" run --rm --no-deps --entrypoint sh restored -c "mkdir -p -m 0700 /var/lib/postgresql/18/docker && \
  pgbackrest --stanza=drill --type=time '--target=$target' --target-action=promote restore"
"${C[@]}" up -d --wait restored
for _ in $(seq 1 60); do
  [ "$("${C[@]}" exec -T restored psql -U postgres -Atqc 'SELECT pg_is_in_recovery()' 2>/dev/null)" = f ] && break
  sleep 2
done
got=$("${C[@]}" exec -T restored psql -U postgres -Atqc "SELECT count(*) || ':' || max(id) FROM drill")
[ "$got" = "2500:2500" ] || fail "point-in-time restore returned $got rows:max, expected 2500:2500"
ok "point-in-time restore: rows up to the target present (2500), rows after it absent"

# Encryption at rest in the repository.
files=$("${C[@]}" run --rm --no-deps --entrypoint sh s3 -c 'find /data -type f | wc -l')
[ "$files" -gt 10 ] || fail "the repository looks empty ($files files); the plaintext check would prove nothing"
if "${C[@]}" run --rm --no-deps --entrypoint grep s3 -r -a -q "$MARKER" /data; then
  fail "plaintext found in the backup repository"
fi
ok "no plaintext in the repository ($files files searched for the marker string)"
repo_ok() { "${C[@]}" run --rm --no-deps -v "$1:/etc/pgbackrest/pgbackrest.conf:ro" --entrypoint pgbackrest restored \
  --stanza=drill info --output=json 2>/dev/null | grep -q '"status":{"code":0'; }
repo_ok "$DRILL_WORK/pgbackrest.conf" || fail "the repository is not readable with the right passphrase (control)"
sed "s/^repo1-cipher-pass=.*/repo1-cipher-pass=wrong-passphrase/" "$DRILL_WORK/pgbackrest.conf" > "$DRILL_WORK/wrong.conf"
chmod 0644 "$DRILL_WORK/wrong.conf"
if repo_ok "$DRILL_WORK/wrong.conf"; then
  fail "the repository was readable with a wrong passphrase"
fi
ok "the repository cannot be read with a wrong passphrase"
echo "restore drill: all checks passed"
