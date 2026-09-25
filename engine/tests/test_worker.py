"""The worker, without a browser or an API: navigation slots come from the API, payloads carry only
masked data, and job targets are checked before anything is fetched."""

from __future__ import annotations

import base64
import hashlib
import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from actevidence_engine.api import EngineApi, Job, LeaseLost, check_base_url
from actevidence_engine.art50.models import AiLikely, Disclosure, NameDetection, ScanRecord, Status
from actevidence_engine.worker import ApiNavigationLimiter, build_payload, error_code, process, target_for_job

JOB = Job("0192a0c0-0000-7000-8000-00000000000a", "req", "https://shop.example/chat", "shop.example", 1, "2026-09-25T12:02:00Z")
NOW = datetime(2026, 9, 25, 12, 0, tzinfo=UTC)


class FakeApi:
    def __init__(self, answers):
        self.answers = list(answers)
        self.calls: list[tuple] = []

    def heartbeat(self, job_id, navigation=False):
        self.calls.append(("heartbeat", job_id, navigation))
        a = self.answers.pop(0) if self.answers else {"navigation": "granted"}
        if isinstance(a, Exception):
            raise a
        return a

    def fail(self, job_id, code, retryable):
        self.calls.append(("fail", job_id, code, retryable))
        return {"status": "failed"}

    def complete(self, job_id, payload):
        self.calls.append(("complete", job_id, payload))
        return {"findings": len(payload["findings"])}


def test_navigation_waits_for_the_api_slot():
    api = FakeApi([{"navigation": "wait", "retryAfterMs": 400}, {"navigation": "wait", "retryAfterMs": 250}, {"navigation": "granted"}])
    slept = []
    ApiNavigationLimiter(api, JOB, sleep=slept.append).wait("shop.example")
    assert slept == [0.4, 0.25] and all(c[2] is True for c in api.calls)


def test_navigation_is_only_for_the_jobs_own_host():
    with pytest.raises(RuntimeError):
        ApiNavigationLimiter(FakeApi([]), JOB, sleep=lambda s: None).wait("elsewhere.example")


def test_navigation_gives_up_eventually():
    api = FakeApi([{"navigation": "wait", "retryAfterMs": 5000}] * 100)
    with pytest.raises(TimeoutError):
        ApiNavigationLimiter(api, JOB, sleep=lambda s: None, max_wait_s=12).wait("shop.example")


def test_lost_lease_stops_the_navigation():
    with pytest.raises(LeaseLost):
        ApiNavigationLimiter(FakeApi([LeaseLost(409, "x")]), JOB, sleep=lambda s: None).wait("shop.example")


@pytest.mark.parametrize(
    "url, host", [("ftp://shop.example/", "shop.example"), ("https://other.example/", "shop.example"), ("javascript:alert(1)", "shop.example")]
)
def test_job_target_must_match_its_host(url, host):
    with pytest.raises(ValueError):
        target_for_job(Job("j", "r", url, host, 1, ""))


def test_job_target_robots_url():
    t = target_for_job(JOB)
    assert (t.url, t.robots_url, t.domain) == ("https://shop.example/chat", "https://shop.example/robots.txt", "shop.example")


def test_a_bad_target_is_failed_without_fetching(tmp_path):
    api = FakeApi([])
    cfg = type("C", (), {"egress_proxy": "http://egress-proxy:3128", "workdir": tmp_path})()
    assert process(api, None, Job("j", "r", "file:///etc/passwd", "shop.example", 1, ""), cfg) == "fail:bad_target"
    assert api.calls == [("fail", "j", "bad_target", False)]


@pytest.mark.parametrize(
    "error, code, retry",
    [
        ("robots.txt unreachable: URLError", "robots_unreachable", True),
        ("redirected to evil.example; not scanned", "redirected_off_site", False),
        ("TimeoutError: Timeout 45000ms exceeded", "timeout", True),
        ("Error: net::ERR_TUNNEL_CONNECTION_FAILED at https://x/", "egress_refused", False),
        ("RuntimeError: boom", "scan_error", True),
    ],
)
def test_error_codes_carry_no_page_text(error, code, retry):
    rec = ScanRecord(domain="shop.example", scan_time_utc=NOW, status=Status.FAILED, error=error)
    assert error_code(rec) == (code, retry)


def _ok_record(tmp: Path) -> ScanRecord:
    folder = tmp / "evidence" / "shop.example"
    folder.mkdir(parents=True)
    (folder / "widget.png").write_bytes(b"\x89PNG\r\n\x1a\nfake")
    (folder / "evidence.json").write_text(json.dumps({"raw": {"greeting": "Hi, I'm [name]!"}, "control": "trn_01"}))
    return ScanRecord(
        domain="shop.example",
        scan_time_utc=NOW,
        status=Status.OK,
        widget_vendor="intercom",
        ai_likely=AiLikely.YES,
        greeting_text="Hi, I'm [name]!",
        name_detection=NameDetection.MASKED,
        disclosure=Disclosure.ABSENT,
        evidence_screenshot="evidence/shop.example/widget.png",
        evidence_url="https://shop.example/chat",
        finding_sentence="The chat assistant on shop.example greets visitors with 'Hi, I'm [name]!' and does not say it is an AI.",
        confidence=8,
    )


def test_payload_is_what_the_api_expects(tmp_path):
    p = build_payload(_ok_record(tmp_path), tmp_path)
    assert p["outcome"] == "ok" and len(p["findings"]) == 1
    f = p["findings"][0]
    assert f["greetingRedacted"] == "Hi, I'm [name]!" and f["nameDetection"] == "masked" and f["controlId"] == "trn_01"
    kinds = {e["kind"]: e for e in p["evidence"]}
    shot = kinds["screenshot"]
    raw = base64.b64decode(shot["content"])
    assert shot["masked"] is True and shot["sha256"] == hashlib.sha256(raw).hexdigest() and shot["contentType"] == "image/png"
    assert kinds["page_url"]["metadata"] == {"url": "https://shop.example/chat"}
    assert kinds["signals"]["metadata"]["raw"]["greeting"] == "Hi, I'm [name]!"


def test_robots_blocked_payload_has_no_findings(tmp_path):
    rec = ScanRecord(domain="shop.example", scan_time_utc=NOW, status=Status.BLOCKED_BY_ROBOTS, error="disallowed by robots.txt")
    p = build_payload(rec, tmp_path)
    assert p["outcome"] == "blocked_by_robots" and p["findings"] == []
    meta = {"status": "blocked_by_robots", "ai_signal": None, "note": "disallowed by robots.txt"}
    assert p["evidence"] == [{"kind": "signals", "finding": None, "metadata": meta}]


@pytest.mark.parametrize("base", ["https://api.actevidence.tech", "http://api:8080", "http://127.0.0.1:8080"])
def test_api_base_urls_allowed(base):
    assert check_base_url(base) == base


@pytest.mark.parametrize("base", ["http://api.actevidence.tech", "ftp://api", "api.actevidence.tech", "http://10.0.0.5:8080"])
def test_api_base_must_be_https_outside_the_local_stack(base):
    with pytest.raises(ValueError):
        check_base_url(base)


def test_worker_id_is_restricted():
    with pytest.raises(ValueError):
        EngineApi("https://api.actevidence.tech", signer=None, worker_id="bad id; drop table")
