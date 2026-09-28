#!/usr/bin/env python3
"""Architecture rules for ActEvidence Verified, checked on the code graph (docs/VERIFIED.md).

Run `graphify update api` first (a syntax-tree graph, built locally; no code leaves the machine), then
`python3 scripts/graph_check.py` from the repository root. Exits 1 on a violation.

Rules:
  1. api/stellar (actevidence-stellar, linked by the anchor signer) has no network, database, async or
     filesystem code: checked on the graph and, because the graph misses calls by full path without a
     `use`, on the crate's real dependency tree (cargo tree).
  2. api/src/chain talks to the chain only: no database access.
  3. No request handler (api/src/routes) reaches the chain code yet (the public verify endpoints come in
     Phase 4, through a reviewed interface).
  4. No Stellar service URL is hardcoded outside tests: every URL comes from configuration.
"""
import collections
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
g = json.loads((ROOT / "api/graphify-out/graph.json").read_text(encoding="utf-8"))
N = {n["id"]: n for n in g["nodes"]}
E = g["links"]


def src(e):
    return e.get("source_file") or (N.get(e["source"]) or {}).get("source_file") or ""


def target_text(e):
    t = N.get(e["target"]) or {}
    return f'{t.get("label", "")} {t.get("source_file", "")} {e["target"]}'


def is_test(path):
    return "tests" in pathlib.PurePath(path).parts or path.endswith(("tests.rs", "_tests.rs"))


failures = []


def rule(name, hits):
    print(f"== {name}: {'none' if not hits else len(hits)}")
    for h in sorted(set(hits))[:20]:
        print("   ", h)
    if hits:
        failures.append(name)


IO = re.compile(r"\b(reqwest|sqlx|tokio|hyper|axum|pgpool|tcpstream|udpsocket|std::net|std::fs|file::open|url)\b", re.I)
rule(
    "1a. graph: api/stellar reaches network/database/async/filesystem code",
    [f"{src(e)} -> {target_text(e).split()[0]} [{e['relation']}]"
     for e in E
     if src(e).startswith("api/stellar/src") and not is_test(src(e)) and IO.search(target_text(e))],
)
tree = subprocess.run(
    ["cargo", "tree", "-p", "actevidence-stellar", "-e", "normal", "--prefix", "none"],
    cwd=ROOT / "api", capture_output=True, text=True, check=True,
).stdout
banned = re.compile(r"^(reqwest|sqlx[\w-]*|tokio[\w-]*|hyper[\w-]*|axum[\w-]*|url|mio|socket2|actevidence-api) ")
rule("1b. cargo tree: actevidence-stellar depends on I/O crates", [line for line in tree.splitlines() if banned.match(line)])

DB = re.compile(r"\b(sqlx|pgpool|query_as|query_scalar|postgres)\b", re.I)
rule(
    "2. api/src/chain touches the database",
    [f"{src(e)} -> {target_text(e).split()[0]}"
     for e in E
     if src(e).startswith("api/src/chain") and not is_test(src(e)) and DB.search(target_text(e))],
)

rule(
    "3. api/src/routes reaches api/src/chain",
    [f"{src(e)} -> {target_text(e).split()[0]}"
     for e in E
     if src(e).startswith("api/src/routes") and "api/src/chain" in target_text(e)],
)

# A string literal holding a URL or a Stellar service host (identifiers such as `horizon.url` do not count).
HOST = re.compile(r'"[^"]*(https?://|stellar\.org|stellar\.expert|friendbot)[^"]*"', re.I)
hard = []
for path in [*(ROOT / "api/src/chain").rglob("*.rs"), *(ROOT / "api/stellar/src").rglob("*.rs")]:
    rel = str(path.relative_to(ROOT))
    if is_test(rel):
        continue
    for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        # Skip comment lines only: splitting at "//" would also cut "https://".
        if line.lstrip().startswith("//"):
            continue
        if HOST.search(line):
            hard.append(f"{rel}:{i}: {line.strip()}")
rule("4. hardcoded Stellar service URLs outside tests", hard)

print("== most connected nodes")
deg = collections.Counter()
for e in E:
    deg[e["source"]] += 1
    deg[e["target"]] += 1
for nid, d in deg.most_common(10):
    n = N.get(nid) or {}
    print(f"    {n.get('label', nid)} ({n.get('source_file', '')}): {d}")
print(f"== graph: {len(g['nodes'])} nodes, {len(E)} edges")
sys.exit(1 if failures else 0)
