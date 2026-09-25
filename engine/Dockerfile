# syntax=docker/dockerfile:1
# ActEvidence Engine: the queue worker (default) and the art50-scan CLI. Multi-arch (amd64, arm64).
# Build context: engine/. The image has no browser: it drives the sandboxed browser container over the
# Playwright protocol, and reaches scan targets only through the egress proxy.
FROM docker.io/library/python:3.12.14-slim-trixie@sha256:2f17fc044b579bab302c2e8054d3a686e2cb9a83de48e70534b94cd8ebbe06a9 AS deps
COPY requirements.lock /tmp/requirements.lock
# Every package is pinned and hash-checked; wheels only, so nothing is compiled or run at install time.
RUN python -m venv /venv \
 && /venv/bin/pip install --no-cache-dir --require-hashes --only-binary=:all: --no-deps -r /tmp/requirements.lock

FROM docker.io/library/python:3.12.14-slim-trixie@sha256:2f17fc044b579bab302c2e8054d3a686e2cb9a83de48e70534b94cd8ebbe06a9
COPY --from=deps /venv /venv
COPY src /app/src
ENV PATH=/venv/bin:$PATH \
    PYTHONPATH=/app/src \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/tmp
USER 65532:65532
ENTRYPOINT ["python", "-m", "actevidence_engine"]
CMD ["worker"]
