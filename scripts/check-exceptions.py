#!/usr/bin/env python3
"""Accepted security findings (security/exceptions.yml) and the scanners' results.

  check-exceptions.py validate                  every entry complete and unexpired (180-day maximum)
  check-exceptions.py semgrep results.json      fail on an ERROR finding that is not an exception
  check-exceptions.py trivy results.json ...    fail on a HIGH/CRITICAL vulnerability that is not one
  check-exceptions.py codeql results.sarif ...  fail on a result with security severity >= 7.0 (high,
                                                critical) that is not one

cargo-deny, pip-audit and npm audit fail on their own; an exception for them goes in their own
configuration too (deny.toml [advisories] ignore, pip-audit --ignore-vuln, ...) and must be listed here:
`validate` checks that every id ignored in api/deny.toml has a current entry.
"""

from __future__ import annotations

import datetime as dt
import fnmatch
import json
import sys
import tomllib
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "security" / "exceptions.yml"
MAX_DAYS = 180
TOOLS = {"semgrep", "trivy", "codeql", "cargo-deny", "pip-audit", "npm-audit"}


def load(today: dt.date) -> tuple[list[dict], list[str]]:
    entries = (yaml.safe_load(REGISTRY.read_text()) or {}).get("exceptions") or []
    errors = []
    for e in entries:
        name = e.get("id", "<no id>")
        missing = [k for k in ("id", "tool", "rule", "reason", "owner", "expires") if not e.get(k)]
        if missing:
            errors.append(f"{name}: missing {', '.join(missing)}")
            continue
        if e["tool"] not in TOOLS:
            errors.append(f"{name}: unknown tool {e['tool']}")
        expires = e["expires"] if isinstance(e["expires"], dt.date) else dt.date.fromisoformat(str(e["expires"]))
        if expires < today:
            errors.append(f"{name}: expired on {expires}; fix the finding or renew the exception with a new reason")
        elif (expires - today).days > MAX_DAYS:
            errors.append(f"{name}: expires {expires}, more than {MAX_DAYS} days out")
    deny = tomllib.loads((ROOT / "api" / "deny.toml").read_text())
    for ignored in deny.get("advisories", {}).get("ignore", []):
        rid = ignored if isinstance(ignored, str) else ignored.get("id")
        if not any(e.get("tool") == "cargo-deny" and e.get("rule") == rid for e in entries):
            errors.append(f"api/deny.toml ignores {rid} without an entry in security/exceptions.yml")
    return entries, errors


def excepted(entries: list[dict], tool: str, rule: str, path: str) -> bool:
    for e in entries:
        if e.get("tool") == tool and e.get("rule") == rule:
            if not e.get("paths") or any(fnmatch.fnmatch(path, g) for g in e["paths"]):
                return True
    return False


def findings_semgrep(doc: dict) -> list[tuple[str, str, str]]:
    return [(r["check_id"], r["path"], f"line {r['start']['line']}") for r in doc.get("results", [])
            if r.get("extra", {}).get("severity") == "ERROR"]


def findings_trivy(doc: dict) -> list[tuple[str, str, str]]:
    out = []
    for res in doc.get("Results", []):
        for v in res.get("Vulnerabilities") or []:
            if v.get("Severity") in ("HIGH", "CRITICAL"):
                out.append((v["VulnerabilityID"], v.get("PkgName", "?"), f"{doc.get('ArtifactName')} {v.get('Severity')}"))
    return out


def findings_codeql(doc: dict) -> list[tuple[str, str, str]]:
    out = []
    for run in doc.get("runs", []):
        rules = {r["id"]: r for r in run.get("tool", {}).get("driver", {}).get("rules", [])}
        for ext in run.get("tool", {}).get("extensions", []) or []:
            rules.update({r["id"]: r for r in ext.get("rules", [])})
        for res in run.get("results", []):
            rid = res.get("ruleId", "")
            sev = float(rules.get(rid, {}).get("properties", {}).get("security-severity", 0) or 0)
            if sev >= 7.0:
                loc = res.get("locations", [{}])[0].get("physicalLocation", {})
                path = loc.get("artifactLocation", {}).get("uri", "?")
                out.append((rid, path, f"security-severity {sev}, line {loc.get('region', {}).get('startLine')}"))
    return out


def main(argv: list[str]) -> int:
    today = dt.datetime.now(dt.UTC).date()
    entries, errors = load(today)
    mode, files = (argv[1] if len(argv) > 1 else "validate"), argv[2:]
    parse = {"semgrep": findings_semgrep, "trivy": findings_trivy, "codeql": findings_codeql}.get(mode)
    if mode != "validate" and parse is None:
        print(__doc__, file=sys.stderr)
        return 2
    blocking = []
    for f in files:
        for rule, where, detail in parse(json.loads(Path(f).read_text())):
            if excepted(entries, mode, rule, where):
                print(f"accepted ({mode}): {rule} {where} {detail}")
            else:
                blocking.append(f"{rule} in {where} ({detail})")
    for e in errors:
        print(f"::error::security exceptions: {e}")
    for b in blocking:
        print(f"::error::{mode}: {b} is not an accepted exception (security/exceptions.yml)")
    if errors or blocking:
        return 1
    print(f"{mode}: no blocking findings ({len(entries)} accepted exceptions, all current)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
