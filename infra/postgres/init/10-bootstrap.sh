#!/bin/sh
# Runs once, on first start of an empty data directory (docker-entrypoint-initdb.d).
# Creates the roles and database (db/bootstrap/*.sql), then sets passwords from secret files.
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d postgres -f /bootstrap/roles.sql
psql -v ON_ERROR_STOP=1 -U postgres -d postgres -f /bootstrap/database.sql
for role in ae_migrator ae_api_public ae_api_staff ae_maintenance ae_api_engine ae_anchor_worker; do
  pw=$(cat "/run/secrets/pw_${role}")
  # Variables are interpolated (and quoted) by psql only when read from a script or stdin, not -c.
  printf '%s\n' "ALTER ROLE :\"role\" PASSWORD :'pw';" |
    psql -v ON_ERROR_STOP=1 -U postgres -d postgres -v role="$role" -v pw="$pw" >/dev/null
done
echo "roles and database ready"
