"""actevidence-engine <command>

art50-scan     scan a list of domains into a local run directory (dry runs, outreach batches)
worker         claim approved jobs from the API, scan them, post the results back
keygen         create the engine's Ed25519 key and print the public key to register
public-key     print the public key of an existing key file
egress-proxy   run the SSRF egress proxy (the egress-proxy container runs this)
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="actevidence-engine", description="ActEvidence Engine")
    sub = ap.add_subparsers(dest="command", required=True)

    from actevidence_engine.art50 import cli as art50_cli

    art50_cli.add_arguments(sub.add_parser("art50-scan", help="scan domains from a CSV into a run directory"))

    w = sub.add_parser("worker", help="process approved scan jobs from the API")
    w.add_argument("--max-jobs", type=int, help="exit after this many jobs")
    w.add_argument("--exit-when-idle", action="store_true", help="exit when no job is waiting")

    k = sub.add_parser("keygen", help="create an engine key; prints the public key to register")
    k.add_argument("--out", required=True, type=Path)
    pk = sub.add_parser("public-key", help="print the public key of an engine key file")
    pk.add_argument("key", type=Path)

    e = sub.add_parser("egress-proxy", help="run the SSRF egress proxy")
    e.add_argument("--listen", default="0.0.0.0:3128")

    args = ap.parse_args(argv)
    if args.command == "art50-scan":
        return art50_cli.run_command(args)
    if args.command == "worker":
        from actevidence_engine import worker

        return worker.run(worker.config_from_env(max_jobs=args.max_jobs, exit_when_idle=args.exit_when_idle or None))
    if args.command == "keygen":
        from actevidence_engine.auth import generate_key

        print(generate_key(args.out))
        return 0
    if args.command == "public-key":
        from actevidence_engine.auth import load_private_key, public_key_of

        print(public_key_of(load_private_key(args.key)))
        return 0
    if args.command == "egress-proxy":
        from actevidence_engine.egress.__main__ import main as egress_main

        return egress_main(["--listen", args.listen])
    return 2


if __name__ == "__main__":
    sys.exit(main())
