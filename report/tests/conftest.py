"""Builds report JSON shaped like GET /staff/v1/reports/{id} (api/src/routes/staff.rs, Report) with content
as app.build_report writes it (db/migrations/*report_lifecycle.sql)."""

import json
import uuid

import pytest

from actevidence_report.canonical import content_sha256

REQUEST_ID = "6f1c3b0e-6a1b-4b1e-9c0a-8d7e5f4a3b2c"
REPORT_ID = "0b6b9e51-2f0d-4c1a-8e3f-5a6b7c8d9e0f"
FINDING_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"
SCREENSHOT_ID = "f0e1d2c3-b4a5-4968-8776-655443322110"


def finding(**overrides) -> dict:
    base = {
        "id": FINDING_ID,
        "controlId": "ART50-1",
        "aiLikely": "yes",
        "disclosure": "absent",
        "obviousAi": False,
        "confidence": 8,
        "widgetVendor": "intercom",
        "findingSentence": "The chat assistant on shop.test greets visitors with 'Hi, I'm [name] from Acme Shoes. How can I help?' "
        "and does not say it is an AI.",
        "disclosurePhrase": "",
        "greetingRedacted": "Hi, I'm [name] from Acme Shoes. How can I help?",
        "engineVersion": "0.1.0",
        "reviewedAt": "2026-10-01T09:12:03.123456+00:00",
        "evidence": [
            {"id": SCREENSHOT_ID, "kind": "screenshot", "sha256": "00" * 32, "masked": True},
            {"id": str(uuid.UUID(int=7)), "kind": "page_url", "sha256": "11" * 32, "masked": False},
        ],
    }
    base.update(overrides)
    return base


def content(findings: list[dict] | None = None, **overrides) -> dict:
    base = {
        "schema": 1,
        "scanRequestId": REQUEST_ID,
        "target": {"url": "http://shop.test/", "host": "shop.test"},
        "version": 1,
        "builtAt": "2026-10-01T09:15:00.000001+00:00",
        "findings": [finding()] if findings is None else findings,
        "limitations": "Educational and technical readiness review of the user-facing flow on the dates stated. "
        "Not legal advice, not a formal audit and not a certificate of compliance.",
    }
    base.update(overrides)
    return base


def report(status: str = "approved", body: dict | None = None, **overrides) -> dict:
    body = content() if body is None else body
    base = {
        "id": REPORT_ID,
        "scanRequestId": REQUEST_ID,
        "version": body.get("version", 1),
        "status": status,
        "content": body,
        "contentSha256": content_sha256(body),
        "reviewNote": "checked" if status != "draft" else None,
        "createdAt": "2026-10-01T09:15:00.000001Z",
        "approvedBy": "staff" if status != "draft" else None,
        "approvedAt": "2026-10-01T10:00:00Z" if status != "draft" else None,
        "releasedBy": "staff" if status == "released" else None,
        "releasedAt": "2026-10-01T10:30:00Z" if status == "released" else None,
    }
    base.update(overrides)
    return base


@pytest.fixture
def approved_json() -> str:
    return json.dumps(report("approved"))


@pytest.fixture
def released_json() -> str:
    return json.dumps(report("released"))
