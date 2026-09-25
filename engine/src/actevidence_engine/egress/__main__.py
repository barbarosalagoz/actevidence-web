"""python -m actevidence_engine.egress [--listen 0.0.0.0:3128]

EGRESS_TEST_ALLOW_HOSTS (comma-separated names under .test) exists only for the end-to-end
test stack, which serves its fixture site from a container. Never set it in production.
"""

from __future__ import annotations

import argparse
import asyncio
import os

from actevidence_engine.egress.proxy import run


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="actevidence-engine egress-proxy", description="SSRF egress proxy")
    ap.add_argument("--listen", default=os.environ.get("EGRESS_LISTEN", "0.0.0.0:3128"))
    args = ap.parse_args(argv)
    allow = frozenset(h.strip().lower() for h in os.environ.get("EGRESS_TEST_ALLOW_HOSTS", "").split(",") if h.strip())
    try:
        asyncio.run(run(args.listen, allow))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
