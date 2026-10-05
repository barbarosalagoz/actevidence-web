# Audit cases of 5 October 2026

Seventeen synthetic homepages written for `docs/actevidence-capability-audit-2026-10-05.md` §4, the runner
that put them through the real scanner, and the results that were recorded that day. Nothing here is a
customer or pilot result. Each case imitates the Intercom embed the repository's own fixtures use (script
host, global, container ids, launcher, greeting element); the vendor scripts are never loaded.

| Directory | Scenario |
|---|---|
| c01_present_first_message | disclosure in the first message |
| c02_missing | no disclosure, Fin product name (the documented positive case) |
| c03_too_late_timer | disclosure appended 15 s after load |
| c04_too_late_after_typing | disclosure appended only when the visitor types |
| c05_policy_page_only | disclosure only on a linked policy page |
| c06_hidden_in_widget | disclosure present but hidden (`display:none`, off-screen link) |
| c07_weak_wording | "virtual assistant" |
| c08_header_says_ai | header "AI Assistant", greeting silent |
| c09_late_widget | widget injected 12 s after load |
| c10_widget_after_scroll | widget injected on scroll |
| c11_login_wall | same-host redirect to a login page with no widget |
| c12_german_ki, c13_dutch_ai | German and Dutch strong phrases |
| c14_turkish_yz | Turkish disclosure "yapay zekâ asistanıyım" (false finding on commit a89a8ce) |
| c15_turkish_with_ai_token | Turkish greeting with the Latin token "AI" |
| c16_unknown_vendor | unknown chat markup, AI wording behind its own launcher |
| c17_intercom_no_product_name | Intercom without the Fin product name |

`results.json` and `results.csv` are the records of the run on commit `a89a8ce`; the full evidence folders
(screenshots, evidence.json) were not committed.

## Reproduce

Chromium's user-namespace sandbox must be available. Ubuntu 24.04 and later restrict it for unconfined
programs; CI sets `kernel.apparmor_restrict_unprivileged_userns=0`, the audit ran inside a container instead:

```sh
docker run --rm --user 1001:1001 --cap-drop ALL --security-opt no-new-privileges:true \
  --security-opt seccomp=infra/engine/seccomp-chromium.json \
  -v "$PWD:/repo" -w /repo/engine -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright -e HOME=/tmp -e PYTHONPATH=/repo/engine/src \
  mcr.microsoft.com/playwright/python:v1.63.0-noble \
  sh -c 'python -m pip install -q --user --require-hashes --only-binary=:all: --no-deps -r requirements-dev.lock \
         && python /repo/docs/audit-2026-10-05/run_cases.py /repo/docs/audit-2026-10-05/cases /tmp/audit-out && cat /tmp/audit-out/audit-results.json'
```

The engine fix PR turns c11, c14 and the lower-case-name case into regression fixtures under
`engine/tests/fixtures/art50/`; this directory keeps the full set as it was run.
