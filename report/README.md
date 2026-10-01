# ActEvidence report renderer

Turns a released report into a PDF, on the laptop, after the staff steps in docs/DEPLOY.md ("Reports:
build, review, release"). Nothing here talks to the network or to a language model: every word in the
PDF comes from the report JSON or from the fixed templates in `src/actevidence_report/locales/`
(`tests/test_no_network_deps.py` checks the lock for any HTTP or model client).

## What it renders, and what it refuses

The input is the JSON of `GET /staff/v1/reports/{id}`. Before drawing anything the renderer checks:

1. the shape and values (schema 1, known finding values, 64-hex evidence hashes);
2. the status: only `approved` or `released`; a draft has not been read by a person;
3. the hash: it recomputes SHA-256 of the content in PostgreSQL's jsonb text form and refuses when it
   differs from `contentSha256`. The PDF therefore shows exactly what was approved.

The full hash is on the details page and its first 16 characters in the footer of every page, next to
the approved sentence from the site's content rules. Masked screenshots (`--evidence-dir`, files named
`<evidence id>.png`, as `GET /staff/v1/evidence/{id}/content` returns them) are embedded only when the
file's SHA-256 matches the report; otherwise the page says "on file" with the hash.

## Use

```sh
cd report
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python --require-hashes -r requirements.lock
uv pip install --python .venv/bin/python --no-deps -e .
.venv/bin/actevidence-report render report.json --lang tr --out report-tr.pdf --evidence-dir evidence/
```

Exit code 2 and nothing written when the report is refused; the reason is on stderr.

## Develop

```sh
uv pip install --python .venv/bin/python --require-hashes -r requirements-dev.lock
.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/python -m pytest -q
```

Regenerate the locks after changing `pyproject.toml`:

```sh
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 -o requirements.lock
uv pip compile pyproject.toml --extra dev --universal --generate-hashes --python-version 3.12 -o requirements-dev.lock
```

Fonts: Inter 4.001 (`fonts/`, SIL Open Font License, `fonts/OFL.txt`). Brand lockups: `brand/`,
rasterised from `web/public/brand/`.
