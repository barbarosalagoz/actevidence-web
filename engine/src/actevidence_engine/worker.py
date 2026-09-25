"""actevidence-engine worker: claims approved scan jobs from the API and posts the results back.

One job at a time, one fresh browser context per job (scanner.scan_site). While a job runs, a
heartbeat keeps its lease. The 1-navigation-per-second-per-domain limit is enforced by the
API, not in memory, so it holds across every worker: before each top-level request (the
robots.txt fetch and the page load) the worker asks for a navigation slot and waits until the
API grants one for the job's host.

Everything the worker sends has already been masked (staff names) and holds no raw page
content. Findings arrive at the API as pending_review; nothing reaches a requester without a
person approving it.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import random
import signal
import socket
import tempfile
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from actevidence_engine import __version__
from actevidence_engine.api import ApiError, EngineApi, Job, LeaseLost
from actevidence_engine.art50 import CONTROL_ID
from actevidence_engine.art50.models import ScanRecord, Status
from actevidence_engine.art50.politeness import fetcher
from actevidence_engine.art50.scanner import Target, scan_site

ENGINE_VERSION = f"actevidence-engine {__version__}"
HEARTBEAT_S = 30.0
NAVIGATION_WAIT_MAX_S = 120.0
MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024


def log(event: str, **fields) -> None:
    print(json.dumps({"event": event, **fields}, separators=(",", ":")), flush=True)


class ApiNavigationLimiter:
    """Drop-in for politeness.RateLimiter: the slot comes from the API, shared by all workers."""

    def __init__(self, api: EngineApi, job: Job, *, sleep: Callable[[float], None] = time.sleep, max_wait_s: float = NAVIGATION_WAIT_MAX_S):
        self.api, self.job, self._sleep, self.max_wait_s = api, job, sleep, max_wait_s
        self.granted = 0

    def wait(self, domain: str) -> None:
        if domain != self.job.target_host:
            raise RuntimeError("navigation slots are only for the job's own host")
        waited = 0.0
        while True:
            r = self.api.heartbeat(self.job.id, navigation=True)
            if r.get("navigation") == "granted":
                self.granted += 1
                return
            pause = max(0.05, min(int(r.get("retryAfterMs", 1000)), 5000) / 1000)
            waited += pause
            if waited > self.max_wait_s:
                raise TimeoutError("no navigation slot from the API")
            self._sleep(pause)


class Heartbeat(threading.Thread):
    def __init__(self, api: EngineApi, job: Job, every_s: float = HEARTBEAT_S):
        super().__init__(daemon=True)
        self.api, self.job, self.every_s = api, job, every_s
        self.lost = threading.Event()
        self._stop = threading.Event()

    def run(self) -> None:
        while not self._stop.wait(self.every_s):
            try:
                if self.api.heartbeat(self.job.id).get("cancelled"):
                    self.lost.set()
            except LeaseLost:
                self.lost.set()
            except (ApiError, OSError) as e:
                log("heartbeat.error", job=self.job.id, error=type(e).__name__)

    def stop(self) -> None:
        self._stop.set()


def target_for_job(job: Job) -> Target:
    u = urlsplit(job.target_url)
    if u.scheme not in ("http", "https") or (u.hostname or "").lower() != job.target_host:
        raise ValueError("job target does not match its host")
    return Target(job.target_host, None, job.target_url, f"{u.scheme}://{u.netloc}/robots.txt")


def error_code(rec: ScanRecord) -> tuple[str, bool]:
    """(error code, retryable) for a failed scan. Codes only: error texts stay in the worker log."""
    e = (rec.error or "").lower()
    if "robots.txt unreachable" in e:
        return "robots_unreachable", True
    if e.startswith("redirected to"):
        return "redirected_off_site", False
    if "timeout" in e:
        return "timeout", True
    if "err_tunnel_connection_failed" in e or "egress" in e:
        return "egress_refused", False
    return "scan_error", True


def build_payload(rec: ScanRecord, run_dir: Path) -> dict:
    folder = run_dir / "evidence" / rec.domain
    signals_path = folder / "evidence.json"
    signals = json.loads(signals_path.read_text(encoding="utf-8")) if signals_path.exists() else {}
    signals.update({"status": rec.status.value, "ai_signal": rec.ai_signal, "note": rec.error})
    evidence: list[dict] = [{"kind": "signals", "finding": 0 if rec.status is Status.OK else None, "metadata": signals}]
    findings: list[dict] = []
    if rec.status is Status.OK:
        findings.append(
            {
                "controlId": CONTROL_ID,
                "aiLikely": rec.ai_likely.value,
                "disclosure": rec.disclosure.value,
                "obviousAi": rec.obvious_ai,
                "confidence": rec.confidence,
                "widgetVendor": rec.widget_vendor,
                "findingSentence": rec.finding_sentence or "",
                "disclosurePhrase": rec.disclosure_phrase or "",
                "greetingRedacted": rec.greeting_text or "",
                "nameDetection": rec.name_detection.value,
            }
        )
        if rec.evidence_url:
            evidence.append({"kind": "page_url", "finding": 0, "metadata": {"url": rec.evidence_url}})
        if rec.evidence_screenshot:
            png = (run_dir / rec.evidence_screenshot).read_bytes()
            if len(png) <= MAX_SCREENSHOT_BYTES:
                evidence.append(
                    {
                        "kind": "screenshot",
                        "finding": 0,
                        "contentType": "image/png",
                        "masked": True,
                        "sha256": hashlib.sha256(png).hexdigest(),
                        "content": base64.b64encode(png).decode(),
                    }
                )
    outcome = "blocked_by_robots" if rec.status is Status.BLOCKED_BY_ROBOTS else "ok"
    return {"engineVersion": ENGINE_VERSION, "outcome": outcome, "findings": findings, "evidence": evidence}


@dataclass
class WorkerConfig:
    api_base: str
    credential_id: str
    key_file: Path
    audience: str
    browser_ws: str
    egress_proxy: str
    worker_id: str
    poll_s: float = 15.0
    max_jobs: int | None = None
    exit_when_idle: bool = False
    workdir: Path = Path(tempfile.gettempdir())


def process(api: EngineApi, browser, job: Job, cfg: WorkerConfig, *, heartbeat_s: float = HEARTBEAT_S) -> str:
    """Scans one job and reports it. Returns the outcome for the log."""
    try:
        target = target_for_job(job)
    except ValueError:
        api.fail(job.id, "bad_target", False)
        return "fail:bad_target"
    hb = Heartbeat(api, job, heartbeat_s)
    hb.start()
    try:
        with tempfile.TemporaryDirectory(dir=cfg.workdir, prefix="scan-") as tmp:
            rec = scan_site(browser, target, Path(tmp), ApiNavigationLimiter(api, job), robots_fetch=fetcher(cfg.egress_proxy))
            if hb.lost.is_set():
                return "lease_lost"
            if rec.status is Status.FAILED:
                code, retryable = error_code(rec)
                log("scan.failed", job=job.id, error=(rec.error or "")[:200])
                api.fail(job.id, code, retryable)
                return f"fail:{code}"
            result = api.complete(job.id, build_payload(rec, Path(tmp)))
            return f"complete:{result.get('findings', 0)}"
    except LeaseLost:
        return "lease_lost"
    finally:
        hb.stop()


def run(cfg: WorkerConfig) -> int:
    from playwright.sync_api import sync_playwright

    from actevidence_engine.auth import Signer, load_private_key
    from actevidence_engine.browser import connect

    signer = Signer(cfg.credential_id, load_private_key(cfg.key_file), cfg.audience)
    api = EngineApi(cfg.api_base, signer, cfg.worker_id)
    stopping = threading.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, lambda *_: stopping.set())
    done = 0
    log("worker.start", worker=cfg.worker_id, version=__version__)
    with sync_playwright() as p:
        browser = None
        while not stopping.is_set() and (cfg.max_jobs is None or done < cfg.max_jobs):
            try:
                job = api.claim()
            except (ApiError, OSError) as e:
                log("claim.error", error=type(e).__name__, status=getattr(e, "status", None))
                stopping.wait(cfg.poll_s)
                continue
            if job is None:
                if cfg.exit_when_idle:
                    break
                stopping.wait(cfg.poll_s * random.uniform(0.8, 1.2))
                continue
            if browser is None or not browser.is_connected():
                browser = connect(p, cfg.browser_ws)
            log("job.claimed", job=job.id, attempt=job.attempt)
            try:
                outcome = process(api, browser, job, cfg)
            except (ApiError, OSError) as e:
                outcome = f"error:{type(e).__name__}"
            log("job.done", job=job.id, outcome=outcome)
            done += 1
        if browser is not None:
            browser.close()
    log("worker.stop", jobs=done)
    return 0


def _secret(name: str, default: str | None = None) -> str | None:
    if os.environ.get(name):
        return os.environ[name].strip()
    path = os.environ.get(f"{name}_FILE")
    if path:
        return Path(path).read_text(encoding="utf-8").strip()
    return default


def config_from_env(**overrides) -> WorkerConfig:
    from actevidence_engine.auth import DEFAULT_AUDIENCE
    from actevidence_engine.browser import endpoint_from_env

    def need(name: str) -> str:
        value = _secret(name)
        if not value:
            raise SystemExit(f"{name} (or {name}_FILE) is required")
        return value

    cfg = WorkerConfig(
        api_base=need("ENGINE_API_BASE"),
        credential_id=need("ENGINE_CREDENTIAL_ID"),
        key_file=Path(need("ENGINE_KEY_FILE")),
        audience=_secret("ENGINE_TOKEN_AUDIENCE", DEFAULT_AUDIENCE) or DEFAULT_AUDIENCE,
        browser_ws=endpoint_from_env() or need("ENGINE_BROWSER_WS"),
        egress_proxy=need("ENGINE_EGRESS_PROXY"),
        worker_id=_secret("ENGINE_WORKER_ID") or socket.gethostname()[:64],
        poll_s=float(_secret("ENGINE_POLL_SECONDS", "15") or 15),
        workdir=Path(_secret("ENGINE_WORKDIR", tempfile.gettempdir()) or tempfile.gettempdir()),
    )
    for k, v in overrides.items():
        if v is not None:
            setattr(cfg, k, v)
    return cfg
