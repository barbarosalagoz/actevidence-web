#!/bin/sh
# Creates a private CA and a server certificate for PostgreSQL (runs once, in the "certs" service).
# The CA certificate goes to /ca (mounted read-only into clients); the server key never leaves /server.
set -eu
if [ -f /server/server.crt ] && [ -f /ca/ca.crt ]; then
  echo "certificates already present"
  exit 0
fi
apk add --no-cache openssl >/dev/null
cd /tmp
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 825 \
  -subj "/CN=ActEvidence PostgreSQL CA" -keyout ca.key -out ca.crt
openssl req -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -subj "/CN=postgres" -keyout server.key -out server.csr
printf 'subjectAltName=DNS:postgres\nextendedKeyUsage=serverAuth\n' > ext.cnf
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial -days 825 -extfile ext.cnf -out server.crt
install -m 0644 ca.crt /ca/ca.crt
install -m 0644 server.crt /server/server.crt
# Owned by the postgres user of the alpine image (uid 70); PostgreSQL requires 0600.
install -m 0600 -o 70 -g 70 server.key /server/server.key
rm -f ca.key server.key server.csr ext.cnf
echo "certificates created"
