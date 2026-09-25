# syntax=docker/dockerfile:1
# PostgreSQL 18 with pgBackRest (backups to Cloudflare R2, encrypted client-side). Multi-arch (amd64,
# arm64). The same base image as the local stack and CI; pgBackRest is pinned to the Alpine package.
FROM docker.io/library/postgres:18.6-alpine3.24@sha256:77f585114c32fbca283dc835b0596f4e52b51b4c6662d7810b2f4084f60a1873 AS build
# The container runs as the postgres user from the start (USER below; the official entrypoint supports
# that), so it never needs gosu to drop root. gosu is removed: it is a Go binary built with an old Go
# standard library (22 HIGH/CRITICAL advisories). Started as root, the entrypoint now fails closed.
RUN apk add --no-cache pgbackrest=2.58.0-r0 \
 && rm -f /usr/local/bin/gosu \
 && install -d -o postgres -g postgres -m 0700 /tmp/pgbackrest /var/log/pgbackrest /var/lib/pgbackrest

# One layer, so the removed binary is in no layer of the image. The configuration is the official image's
# (docker image inspect), restated, plus the user.
FROM scratch
COPY --from=build / /
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    LANG=en_US.utf8 \
    PG_MAJOR=18 \
    PG_VERSION=18.6 \
    PGDATA=/var/lib/postgresql/18/docker
VOLUME /var/lib/postgresql
EXPOSE 5432
STOPSIGNAL SIGINT
USER postgres
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["postgres"]
