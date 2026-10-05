"""The report as the staff API returns it (GET /staff/v1/reports/{id}), checked before anything is rendered.

Three gates, in this order: the envelope and content have the expected shape and values; the status is
approved or released (a draft has not been read by a person); the content hashes to the stored hash, so
the PDF shows exactly what was approved.
"""

from dataclasses import dataclass

from .canonical import content_sha256, load_json

SCHEMA = 1
RENDERABLE_STATUSES = ("approved", "released")
AI_LIKELY = ("yes", "no", "unknown")
DISCLOSURE = ("present", "absent", "unknown")
EVIDENCE_KINDS = ("screenshot", "page_url", "signals")


class ReportRefused(ValueError):
    """The report must not be rendered; the message says why."""


@dataclass(frozen=True)
class Evidence:
    id: str
    kind: str
    sha256: str
    masked: bool


@dataclass(frozen=True)
class Finding:
    id: str
    control_id: str
    ai_likely: str
    disclosure: str
    obvious_ai: bool
    confidence: int
    widget_vendor: str | None
    finding_sentence: str
    disclosure_phrase: str
    greeting_redacted: str
    engine_version: str
    reviewed_at: str | None
    evidence: tuple[Evidence, ...]


@dataclass(frozen=True)
class Report:
    id: str
    scan_request_id: str
    version: int
    status: str
    content_sha256: str
    target_url: str
    target_host: str
    built_at: str
    limitations: str
    findings: tuple[Finding, ...]
    review_note: str | None
    created_at: str
    approved_by: str | None
    approved_at: str | None
    released_by: str | None
    released_at: str | None


def _field(obj: dict, key: str, kind, where: str, optional: bool = False):
    if key not in obj or obj[key] is None:
        if optional:
            return None
        raise ReportRefused(f"{where}: missing {key}")
    value = obj[key]
    if kind is int and isinstance(value, bool) or not isinstance(value, kind):
        raise ReportRefused(f"{where}: {key} has the wrong type")
    return value


def _choice(obj: dict, key: str, allowed: tuple[str, ...], where: str) -> str:
    value = _field(obj, key, str, where)
    if value not in allowed:
        raise ReportRefused(f"{where}: {key} is {value!r}, expected one of {', '.join(allowed)}")
    return value


def _evidence(obj, where: str) -> Evidence:
    if not isinstance(obj, dict):
        raise ReportRefused(f"{where}: evidence entry is not an object")
    sha = _field(obj, "sha256", str, where)
    if len(sha) != 64 or any(c not in "0123456789abcdef" for c in sha):
        raise ReportRefused(f"{where}: evidence sha256 is not 64 hex characters")
    return Evidence(
        id=_field(obj, "id", str, where),
        kind=_choice(obj, "kind", EVIDENCE_KINDS, where),
        sha256=sha,
        masked=_field(obj, "masked", bool, where),
    )


def _finding(obj, index: int) -> Finding:
    where = f"finding {index + 1}"
    if not isinstance(obj, dict):
        raise ReportRefused(f"{where}: not an object")
    confidence = _field(obj, "confidence", int, where)
    if not 0 <= confidence <= 10:
        raise ReportRefused(f"{where}: confidence {confidence} is outside 0..10")
    evidence = _field(obj, "evidence", list, where)
    return Finding(
        id=_field(obj, "id", str, where),
        control_id=_field(obj, "controlId", str, where),
        ai_likely=_choice(obj, "aiLikely", AI_LIKELY, where),
        disclosure=_choice(obj, "disclosure", DISCLOSURE, where),
        obvious_ai=_field(obj, "obviousAi", bool, where),
        confidence=confidence,
        widget_vendor=_field(obj, "widgetVendor", str, where, optional=True),
        finding_sentence=_field(obj, "findingSentence", str, where),
        disclosure_phrase=_field(obj, "disclosurePhrase", str, where),
        greeting_redacted=_field(obj, "greetingRedacted", str, where),
        engine_version=_field(obj, "engineVersion", str, where),
        reviewed_at=_field(obj, "reviewedAt", str, where, optional=True),
        evidence=tuple(_evidence(e, f"{where}, evidence {i + 1}") for i, e in enumerate(evidence)),
    )


def load_report(text: str) -> Report:
    """Parses and checks the JSON of GET /staff/v1/reports/{id}; raises ReportRefused otherwise."""
    try:
        envelope = load_json(text)
    except (ValueError, TypeError) as e:
        raise ReportRefused(f"not valid report JSON: {e}") from e
    if not isinstance(envelope, dict):
        raise ReportRefused("report JSON is not an object")

    status = _field(envelope, "status", str, "report")
    if status not in RENDERABLE_STATUSES:
        raise ReportRefused(f"report status is {status!r}; only an approved or released report is rendered (a draft has not been reviewed)")

    content = _field(envelope, "content", dict, "report")
    if _field(content, "schema", int, "content") != SCHEMA:
        raise ReportRefused(f"content schema {content['schema']} is not the supported schema {SCHEMA}")
    target = _field(content, "target", dict, "content")
    findings = _field(content, "findings", list, "content")
    if not findings:
        raise ReportRefused("content has no findings")

    report_request = _field(envelope, "scanRequestId", str, "report")
    if _field(content, "scanRequestId", str, "content") != report_request:
        raise ReportRefused("scanRequestId differs between the report and its content")
    version = _field(envelope, "version", int, "report")
    if _field(content, "version", int, "content") != version:
        raise ReportRefused("version differs between the report and its content")

    stored = envelope.get("contentSha256")
    if not isinstance(stored, str) or len(stored) != 64:
        raise ReportRefused("report has no content hash; it cannot be checked against what was approved")
    actual = content_sha256(content)
    if actual != stored.lower():
        raise ReportRefused(f"content hash mismatch: the content hashes to {actual}, the report says {stored}")

    return Report(
        id=_field(envelope, "id", str, "report"),
        scan_request_id=report_request,
        version=version,
        status=status,
        content_sha256=stored.lower(),
        target_url=_field(target, "url", str, "target"),
        target_host=_field(target, "host", str, "target"),
        built_at=_field(content, "builtAt", str, "content"),
        limitations=_field(content, "limitations", str, "content"),
        findings=tuple(_finding(f, i) for i, f in enumerate(findings)),
        review_note=_field(envelope, "reviewNote", str, "report", optional=True),
        created_at=_field(envelope, "createdAt", str, "report"),
        approved_by=_field(envelope, "approvedBy", str, "report", optional=True),
        approved_at=_field(envelope, "approvedAt", str, "report", optional=True),
        released_by=_field(envelope, "releasedBy", str, "report", optional=True),
        released_at=_field(envelope, "releasedAt", str, "report", optional=True),
    )
