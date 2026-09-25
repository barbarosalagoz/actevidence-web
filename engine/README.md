# actevidence-engine

The ActEvidence Engine (Python 3.12):

- **`art50`**: the read-only Article 50(1) scanner: does a website's chat assistant say it is an AI
  in its first message? See [docs/ART50_SCAN.md](../docs/ART50_SCAN.md). It masks staff names in
  text and screenshots (`art50/masking.py`).
- **`worker`**: claims approved scan jobs from the API, scans them, and posts findings back as
  `pending_review`. It talks only to the API, with a fresh signed token per request (`auth.py`,
  `api.py`), and takes each navigation slot from the API, so the 1-per-second-per-host limit holds
  across every worker.
- **`egress`**: the SSRF egress proxy (standard library only). Every request the browser and the
  robots.txt fetch make goes through it.
- **`browser/`**: the sandboxed Chromium container. The engine never launches a browser; it connects
  to this one over the Playwright protocol.

Architecture, queue and token format: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md). Threat model and
tests: [docs/SECURITY.md](../docs/SECURITY.md). Running it: [docs/HOSTING.md](../docs/HOSTING.md) and the
root README.

## Commands

```sh
actevidence-engine worker [--max-jobs N] [--exit-when-idle]
actevidence-engine art50-scan --input domains.csv --out runs/<date>/ [--country NL] [--limit 50]
actevidence-engine keygen --out /path/engine_key     # prints the public key to register
actevidence-engine public-key /path/engine_key
actevidence-engine egress-proxy [--listen 0.0.0.0:3128]
```

In the containers the command is `python -m actevidence_engine …`.

## Configuration (worker)

| Variable | Notes |
|---|---|
| `ENGINE_API_BASE` | `https://…`; `http://` only for the internal compose service or loopback |
| `ENGINE_CREDENTIAL_ID` (or `_FILE`) | The id returned when the public key was registered |
| `ENGINE_KEY_FILE` | Ed25519 private key (PEM). Refused if others can write it |
| `ENGINE_TOKEN_AUDIENCE` | Default `api.actevidence.tech` |
| `ENGINE_BROWSER_WS` + `ENGINE_BROWSER_WS_PATH` (or `_FILE`) | `ws://browser:3000` and the browser's secret path |
| `ENGINE_EGRESS_PROXY` | `http://egress-proxy:3128` |
| `ENGINE_WORKER_ID`, `ENGINE_POLL_SECONDS`, `ENGINE_WORKDIR` | Optional: default the host name, 15 s, the temp directory |

## Development

```sh
cd engine
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python --require-hashes -r requirements-dev.lock
.venv/bin/python -m playwright install chromium        # the browser tests keep Chromium's sandbox on
.venv/bin/ruff check . && .venv/bin/ruff format --check .
.venv/bin/pytest                                       # the scanner and proxy tests drive the Chromium installed above
```

Dependencies are pinned in `pyproject.toml` and locked with hashes for every platform:

```sh
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 -o requirements.lock
uv pip compile pyproject.toml --extra dev --universal --generate-hashes --python-version 3.12 -o requirements-dev.lock
```

The images install `requirements.lock` with `--require-hashes --only-binary=:all:`: nothing is compiled
or run at install time.
