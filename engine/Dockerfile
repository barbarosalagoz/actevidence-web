# syntax=docker/dockerfile:1
# ActEvidence Engine: the queue worker (default) and the art50-scan CLI. Multi-arch (amd64, arm64).
# Build context: engine/. The image has no browser: it drives the sandboxed browser container over the
# Playwright protocol, and reaches scan targets only through the egress proxy.
#
# Runtime: distroless (glibc, OpenSSL, zlib; no shell, no package manager) plus the Python 3.12 build from
# the official slim image and the three shared libraries its modules need. Modules whose libraries would
# pull in more of Debian (curses, readline, dbm, uuid, crypt, sqlite, tkinter) are left out: the engine
# uses none of them.
FROM docker.io/library/python:3.12.14-slim-trixie@sha256:f77ac9e44ae96ef2c90b8053ea08c31f8be030f824196b0ae4db6d462c84e51f AS python
RUN set -eu; \
    d=/usr/local/lib/python3.12; \
    rm -rf "$d"/ensurepip "$d"/idlelib "$d"/tkinter "$d"/turtledemo "$d"/test "$d"/lib2to3 "$d"/sqlite3 "$d"/curses "$d"/dbm \
      "$d"/site-packages/pip* /usr/local/bin/pip* /usr/local/bin/idle* /usr/local/bin/pydoc*; \
    rm -f "$d"/lib-dynload/_crypt.* "$d"/lib-dynload/_uuid.* "$d"/lib-dynload/_curses* "$d"/lib-dynload/readline.* \
      "$d"/lib-dynload/_dbm.* "$d"/lib-dynload/_gdbm.* "$d"/lib-dynload/_tkinter.* "$d"/lib-dynload/_sqlite3.*; \
    mkdir /runtime-libs; \
    for lib in libffi.so.8 liblzma.so.5 libbz2.so.1.0; do cp -L /usr/lib/*-linux-gnu/"$lib" /runtime-libs/; done

# Dependencies, in the untouched slim image (it still has pip). Every package is pinned and hash-checked;
# wheels only, so nothing is compiled or run at install time. pip itself is not kept.
FROM docker.io/library/python:3.12.14-slim-trixie@sha256:f77ac9e44ae96ef2c90b8053ea08c31f8be030f824196b0ae4db6d462c84e51f AS deps
COPY requirements.lock /tmp/requirements.lock
RUN python -m venv /venv \
 && /venv/bin/pip install --no-cache-dir --require-hashes --only-binary=:all: --no-deps -r /tmp/requirements.lock \
 && rm -rf /venv/lib/python3.12/site-packages/pip* /venv/bin/pip* /venv/bin/activate*

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:e792ab3d241a468a4fd7519ddbbebe66b49b5f365771716ea688ad40b6c6f1c2
COPY --from=python /usr/local /usr/local
COPY --from=python /runtime-libs/ /usr/local/lib/
COPY --from=deps /venv /venv
COPY src /app/src
ENV PATH=/venv/bin:/usr/local/bin:/usr/bin:/bin \
    LD_LIBRARY_PATH=/usr/local/lib \
    PYTHONPATH=/app/src \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp
USER 65532:65532
ENTRYPOINT ["python", "-m", "actevidence_engine"]
CMD ["worker"]
