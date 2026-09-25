"""actevidence-engine art50-scan --input domains.csv --out runs/<date>/ [--country NL] [--limit 50]

A run against more than 5 real domains needs --confirm-large-run: the product owner reviews a
5-domain dry run first (docs/ART50_SCAN.md, "Running it").

The browser is never launched here. The scan drives the sandboxed Chromium container over the
Playwright protocol (--browser-ws), and robots.txt is fetched through the egress proxy
(--egress-proxy), the same path every page request takes. Both are required.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from actevidence_engine.browser import endpoint_from_env

DRY_RUN_MAX = 5


def add_arguments(ap: argparse.ArgumentParser) -> None:
    ap.add_argument("--input", required=True, type=Path, help="CSV with a 'domain' column and an optional 'country' column")
    ap.add_argument("--out", required=True, type=Path, help="run directory, e.g. runs/2026-09-24/; an existing one is resumed")
    ap.add_argument("--country", help="only rows for this two-letter country; rows with no country are labelled with it")
    ap.add_argument("--limit", type=int, help="scan at most this many domains from the input")
    ap.add_argument("--confirm-large-run", action="store_true", help=f"required to scan more than {DRY_RUN_MAX} domains")
    ap.add_argument("--browser-ws", default=endpoint_from_env(), help="Playwright endpoint of the sandboxed browser container (env ENGINE_BROWSER_WS)")
    ap.add_argument(
        "--egress-proxy", default=os.environ.get("ENGINE_EGRESS_PROXY"), help="egress proxy URL, e.g. http://egress-proxy:3128 (env ENGINE_EGRESS_PROXY)"
    )


def run_command(args: argparse.Namespace) -> int:
    from actevidence_engine.art50.politeness import fetcher
    from actevidence_engine.art50.runner import finished, read_domains, run

    domains = read_domains(args.input, country=args.country, limit=args.limit)
    todo = [d for d in domains if d.domain not in finished(args.out)]
    if len(todo) > DRY_RUN_MAX and not args.confirm_large_run:
        print(f"{len(todo)} domains to scan. More than {DRY_RUN_MAX} needs --confirm-large-run, after the dry run has been reviewed.", file=sys.stderr)
        return 2
    if not args.browser_ws or not args.egress_proxy:
        print(
            "--browser-ws and --egress-proxy are required: scans run only in the sandboxed browser, behind the egress proxy (docs/ART50_SCAN.md).",
            file=sys.stderr,
        )
        return 2

    from playwright.sync_api import sync_playwright

    from actevidence_engine.browser import connect

    with sync_playwright() as p:
        browser = connect(p, args.browser_ws)
        try:
            counts = run(domains, args.out, browser, robots_fetch=fetcher(args.egress_proxy))
        finally:
            browser.close()
    print(json.dumps(counts, indent=2))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        prog="actevidence-engine art50-scan", description="Read-only check: does a website's chat assistant say it is an AI in its first message?"
    )
    add_arguments(ap)
    return run_command(ap.parse_args(argv))


if __name__ == "__main__":
    raise SystemExit(main())
