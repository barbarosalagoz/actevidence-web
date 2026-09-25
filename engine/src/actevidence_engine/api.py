"""The engine's only connection to the system: four queue operations on the API.

  POST /v1/engine/jobs/claim            scope jobs:claim
  POST /v1/engine/jobs/{id}/heartbeat   scope jobs:heartbeat   (also asks for a navigation slot)
  POST /v1/engine/jobs/{id}/complete    scope jobs:complete
  POST /v1/engine/jobs/{id}/fail        scope jobs:fail

Every request carries a fresh signed token (auth.Signer). The API is reached directly, never
through the egress proxy and never through proxies from the environment.
"""

from __future__ import annotations

import json
import re
import urllib.error
import urllib.request
from dataclasses import dataclass
from urllib.parse import urlsplit

from actevidence_engine.auth import Signer

WORKER_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
MAX_RESPONSE_BYTES = 64 * 1024


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(f"API {status}: {message}")
        self.status = status


class LeaseLost(ApiError):
    """The job is no longer ours (lease expired and reaped, or cancelled)."""


@dataclass(frozen=True)
class Job:
    id: str
    scan_request_id: str
    target_url: str
    target_host: str
    attempt: int
    lease_expires_at: str


def check_base_url(base: str) -> str:
    """https, or http only to the internal compose service or loopback (local stack)."""
    u = urlsplit(base)
    if u.scheme == "https" and u.hostname:
        return base.rstrip("/")
    if u.scheme == "http" and u.hostname and ("." not in u.hostname or u.hostname in ("127.0.0.1", "localhost")):
        return base.rstrip("/")
    raise ValueError("ENGINE_API_BASE must be https:// (http:// only for the internal service name or loopback)")


class EngineApi:
    def __init__(self, base_url: str, signer: Signer, worker_id: str, *, timeout_s: float = 30.0):
        if not WORKER_ID_RE.match(worker_id):
            raise ValueError("worker id: 1-64 characters of A-Z a-z 0-9 . _ -")
        self.base = check_base_url(base_url)
        self.signer = signer
        self.worker_id = worker_id
        self.timeout_s = timeout_s
        self._opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def _call(self, scope: str, path: str, body: dict) -> tuple[int, dict | None]:
        data = json.dumps({"workerId": self.worker_id, **body}, separators=(",", ":")).encode()
        req = urllib.request.Request(
            self.base + path,
            data=data,
            method="POST",
            headers={
                "Authorization": "Bearer " + self.signer.token(scope, "POST", path),
                "Content-Type": "application/json",
                "User-Agent": "actevidence-engine",
            },
        )
        try:
            with self._opener.open(req, timeout=self.timeout_s) as r:
                raw = r.read(MAX_RESPONSE_BYTES)
                return r.status, (json.loads(raw) if raw else None)
        except urllib.error.HTTPError as e:
            if e.code in (404, 409):
                raise LeaseLost(e.code, path) from None
            raise ApiError(e.code, e.read(512).decode("utf-8", "replace")) from None

    def claim(self) -> Job | None:
        status, body = self._call("jobs:claim", "/v1/engine/jobs/claim", {})
        if status == 204 or not body:
            return None
        return Job(body["jobId"], body["scanRequestId"], body["targetUrl"], body["targetHost"], body["attempt"], body["leaseExpiresAt"])

    def heartbeat(self, job_id: str, *, navigation: bool = False) -> dict:
        _, body = self._call("jobs:heartbeat", f"/v1/engine/jobs/{job_id}/heartbeat", {"navigation": navigation})
        return body or {}

    def complete(self, job_id: str, payload: dict) -> dict:
        _, body = self._call("jobs:complete", f"/v1/engine/jobs/{job_id}/complete", payload)
        return body or {}

    def fail(self, job_id: str, error_code: str, retryable: bool) -> dict:
        _, body = self._call("jobs:fail", f"/v1/engine/jobs/{job_id}/fail", {"errorCode": error_code, "retryable": retryable})
        return body or {}
