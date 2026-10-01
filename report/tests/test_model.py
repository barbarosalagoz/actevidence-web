"""The gate: only an approved or released report whose content matches its stored hash is rendered."""

import json

import pytest

from actevidence_report.model import ReportRefused, load_report
from conftest import content, report


def test_approved_report_loads_with_its_findings_and_target(approved_json):
    loaded = load_report(approved_json)
    assert loaded.status == "approved"
    assert loaded.target_host == "shop.test"
    assert loaded.version == 1
    assert [f.control_id for f in loaded.findings] == ["ART50-1"]
    assert loaded.findings[0].evidence[0].kind == "screenshot"
    assert loaded.content_sha256 == json.loads(approved_json)["contentSha256"]


def test_released_report_loads(released_json):
    assert load_report(released_json).status == "released"


def test_draft_is_refused():
    with pytest.raises(ReportRefused, match="draft"):
        load_report(json.dumps(report("draft")))


def test_hash_mismatch_is_refused():
    tampered = report("approved")
    tampered["content"]["findings"][0]["findingSentence"] = "The chat assistant says it is an AI."
    with pytest.raises(ReportRefused, match="hash"):
        load_report(json.dumps(tampered))


def test_missing_hash_is_refused():
    with pytest.raises(ReportRefused, match="hash"):
        load_report(json.dumps(report("approved", contentSha256=None)))


def test_unknown_schema_is_refused():
    with pytest.raises(ReportRefused, match="schema"):
        load_report(json.dumps(report("approved", body=content(schema=2))))


def test_unknown_finding_value_is_refused():
    with pytest.raises(ReportRefused, match="disclosure"):
        load_report(json.dumps(report("approved", body=content(findings=[{**content()["findings"][0], "disclosure": "maybe"}]))))


def test_report_id_in_envelope_must_match_content_request():
    with pytest.raises(ReportRefused, match="scanRequestId"):
        load_report(json.dumps(report("approved", scanRequestId="00000000-0000-4000-8000-000000000000")))
