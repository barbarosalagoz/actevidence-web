"""python -m actevidence_engine.egress [--listen 0.0.0.0:3128]

EGRESS_TEST_ALLOW_HOSTS (comma-separated names under .test) exists only for the end-to-end test stack,
which serves its fixture site from a container. It is honoured only by the image built with the `e2e`
target of engine/Dockerfile.egress, which carries TEST_BUILD_MARKER. The production image has no
marker, and there the proxy refuses to start when the variable is set: it fails closed rather than
ignoring it, so a test setting that leaks into a production configuration is noticed at once. CI
checks this against the production image (scripts/prod-guard.sh).
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from pathlib import Path

from actevidence_engine.egress.proxy import run

TEST_BUILD_MARKER = Path("/etc/actevidence/egress-e2e-build")


def test_allow_hosts(env: dict[str, str], marker: Path = TEST_BUILD_MARKER) -> frozenset[str]:
    """The test allowlist, or SystemExit if it is set outside an e2e build."""
    allow = frozenset(h.strip().lower() for h in env.get("EGRESS_TEST_ALLOW_HOSTS", "").split(",") if h.strip())
    if allow and not marker.exists():
        print(
            json.dumps({"event": "egress.refused_test_setting", "error": "EGRESS_TEST_ALLOW_HOSTS is set, but this is not an e2e build of the egress proxy"}),
            file=sys.stderr,
            flush=True,
        )
        raise SystemExit(2)
    return allow


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="actevidence-engine egress-proxy", description="SSRF egress proxy")
    ap.add_argument("--listen", default=os.environ.get("EGRESS_LISTEN", "0.0.0.0:3128"))
    args = ap.parse_args(argv)
    allow = test_allow_hosts(dict(os.environ))
    try:
        asyncio.run(run(args.listen, allow))
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
