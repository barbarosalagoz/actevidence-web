"""The audit cases of 5 October 2026 through the real art50 scanner, offline.

Same harness as engine/tests/test_art50_scanner.py: the case directories are served from 127.0.0.1 and every
request to any other host is aborted. Usage (from the repository root, inside the Playwright Python image
with Chromium's sandbox available; see README.md in this directory):

    python docs/audit-2026-10-05/run_cases.py docs/audit-2026-10-05/cases /tmp/audit-out

Writes results.jsonl, results.csv, review_queue.csv, evidence/<case>/ and audit-results.json to the output
directory. Case directory names must be lower-case: the scanner lower-cases domain names.
"""
import functools, http.server, json, sys, threading, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from actevidence_engine.art50.models import DomainInput
from actevidence_engine.art50.politeness import RateLimiter
from actevidence_engine.art50.runner import finished, run
from actevidence_engine.art50.scanner import Target

CASES = Path(sys.argv[1]); OUT = Path(sys.argv[2]); OUT.mkdir(parents=True, exist_ok=True)
names = sorted(p.name for p in CASES.iterdir() if p.is_dir())
class H(http.server.SimpleHTTPRequestHandler):
    log = []
    def log_message(self, *a): pass
    def do_GET(self):
        type(self).log.append(self.path); super().do_GET()
httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(CASES)))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{httpd.server_address[1]}"
dom = lambda n: n.replace("_", "-").lower() + ".test"
by = {dom(n): n for n in names}
t0 = time.time()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, chromium_sandbox=True)
    run([DomainInput(domain=dom(n), country="NL") for n in names], OUT, b,
        target=lambda d: Target(d.domain, "NL", f"{base}/{by[d.domain]}/", f"{base}/{by[d.domain]}/robots.txt"),
        limiter=RateLimiter(interval=0.0), log=lambda _: None, offline_hosts={"127.0.0.1"}, timeout_s=30)
    b.close()
recs = finished(OUT)
rows = []
for d, r in sorted(recs.items(), key=lambda kv: by[kv[0]]):
    rows.append({"case": by[d], "status": str(r.status.value), "widget_vendor": r.widget_vendor, "ai_likely": str(r.ai_likely.value),
                 "ai_signal": r.ai_signal, "disclosure": str(r.disclosure.value), "obvious_ai": r.obvious_ai,
                 "greeting_text": r.greeting_text, "error": r.error, "finding_sentence": r.finding_sentence,
                 "screenshot": r.evidence_screenshot})
(OUT / "audit-results.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False))
for row in rows:
    print(f"{row['case']:<32} status={row['status']:<8} vendor={str(row['widget_vendor']):<9} ai={row['ai_likely']:<8} disc={row['disclosure']:<8} obvious={row['obvious_ai']!s:<5} greeting={row['greeting_text']!r} err={row['error']!r}")
    if row['finding_sentence']: print(f"{'':<32} FINDING: {row['finding_sentence']}")
print("requests seen:", sorted(set(H.log)))
print(f"elapsed {time.time()-t0:.0f}s")
