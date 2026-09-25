# syntax=docker/dockerfile:1
# PostgreSQL 18 with pgBackRest (backups to Cloudflare R2, encrypted client-side). Multi-arch (amd64,
# arm64). The same base image as the local stack and CI; pgBackRest is pinned to the Alpine package.
FROM docker.io/library/postgres:18.6-alpine3.24@sha256:77f585114c32fbca283dc835b0596f4e52b51b4c6662d7810b2f4084f60a1873
RUN apk add --no-cache pgbackrest=2.58.0-r0 \
 && install -d -o postgres -g postgres -m 0700 /tmp/pgbackrest /var/log/pgbackrest /var/lib/pgbackrest
