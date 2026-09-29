#!/usr/bin/env bash
# Creates random local secrets in infra/secrets/ (gitignored). Never use these in production:
# production secrets live in the host's secret store (docs/HOSTING.md).
set -euo pipefail
cd "$(dirname "$0")/secrets"
umask 077
rand() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 48; }
write() { [ -s "$1" ] || printf '%s' "$2" > "$1"; }

write pg_superuser "$(rand)"
for role in ae_migrator ae_api_public ae_api_staff ae_maintenance ae_api_engine ae_anchor_worker; do write "pw_${role}" "$(rand)"; done
url() { printf 'postgres://%s:%s@postgres:5432/actevidence?sslmode=verify-full&sslrootcert=/tls/ca.crt' "$1" "$(cat "pw_$1")"; }
write db_url_migrator "$(url ae_migrator)"
write db_url_public "$(url ae_api_public)"
write db_url_staff "$(url ae_api_staff)"
write db_url_maintenance "$(url ae_maintenance)"
write db_url_engine "$(url ae_api_engine)"
write db_url_anchor_worker "$(url ae_anchor_worker)"
write form_signing_key "$(rand)"
write ip_hash_key "$(rand)"
write staff_token "$(rand)"
write browser_ws_path "$(rand)"
write staff_token_sha256 "$(printf '%s' "$(cat staff_token)" | sha256sum | cut -d' ' -f1)"
# Readable by the containers' non-root users (compose mounts these as secrets).
chmod 0644 ./*
echo "local secrets ready in infra/secrets/ (staff token: infra/secrets/staff_token)"
