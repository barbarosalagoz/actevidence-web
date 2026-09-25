"""Strict records for art50-scan. Unknown fields are rejected everywhere (StrictModel).

The invariants that matter for outreach are enforced here, on construction, so no
code path can write a row that breaks them:

  - disclosure == "absent" requires a captured greeting AND a saved screenshot.
    Anything less is "unknown". (A finding may reach a real company; "absent" is
    the only value that can become one.)
  - finding_sentence exists only when disclosure == "absent" and ai_likely == "yes",
    and never contains a legal conclusion (see finding.BANNED_WORDS).
  - status == "failed" or "blocked_by_robots" carries no observations.
"""

from __future__ import annotations

import re
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Control characters, excluding the ordinary whitespace we allow (tab, newline, carriage return).
_CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def reject_control_characters(value: str, field_name: str) -> str:
    if _CONTROL_CHAR_RE.search(value):
        raise ValueError(f"{field_name} contains control characters")
    return value


class StrictModel(BaseModel):
    """Base class: forbids unknown fields, so a typo'd or injected extra key fails validation
    instead of being silently dropped or accepted."""

    model_config = ConfigDict(extra="forbid")


MAX_GREETING_LENGTH = 2000
MAX_ERROR_LENGTH = 300
_DOMAIN_RE = re.compile(r"^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$")


def normalize_domain(value: str) -> str:
    """A bare hostname: lowercase, no scheme, no path, no port. Raises on anything else."""
    d = value.strip().lower()
    d = re.sub(r"^https?://", "", d).split("/")[0].rstrip(".")
    if not _DOMAIN_RE.match(d):
        raise ValueError(f"not a domain name: {value!r}")
    return d


class Status(str, Enum):
    OK = "ok"
    FAILED = "failed"
    BLOCKED_BY_ROBOTS = "blocked_by_robots"


class AiLikely(str, Enum):
    YES = "yes"
    NO = "no"
    UNKNOWN = "unknown"


class Disclosure(str, Enum):
    PRESENT = "present"
    ABSENT = "absent"
    UNKNOWN = "unknown"


class NameDetection(str, Enum):
    """Staff-name masking outcome for the greeting (docs/SECURITY.md, approved masking)."""

    NONE = "none"  # no personal name seen
    MASKED = "masked"  # names replaced with [name] in text and blacked out in the screenshot
    NEEDS_REVIEW = "needs_review"  # looks personal, but no name could be isolated; staff see it first


class DomainInput(StrictModel):
    domain: str
    country: str | None = Field(default=None, max_length=2)

    @field_validator("domain")
    @classmethod
    def _domain(cls, v: str) -> str:
        return normalize_domain(v)

    @field_validator("country")
    @classmethod
    def _country(cls, v: str | None) -> str | None:
        if v is None or not v.strip():
            return None
        v = v.strip().upper()
        if not re.fullmatch(r"[A-Z]{2}", v):
            raise ValueError(f"country must be a two-letter code: {v!r}")
        return v


class ScanRecord(StrictModel):
    """One row of results.csv."""

    domain: str
    country: str | None = None
    scan_time_utc: datetime
    widget_vendor: str | None = None  # vendor id, "generic", "unknown", or None when no widget
    ai_likely: AiLikely = AiLikely.UNKNOWN
    ai_signal: str | None = Field(default=None, max_length=300)
    # Always the masked greeting: staff names are replaced with [name] before a record is built.
    greeting_text: str | None = Field(default=None, max_length=MAX_GREETING_LENGTH)
    name_detection: NameDetection = NameDetection.NONE
    disclosure: Disclosure = Disclosure.UNKNOWN
    obvious_ai: bool = False
    evidence_screenshot: str | None = None
    evidence_url: str | None = None
    status: Status
    error: str | None = Field(default=None, max_length=MAX_ERROR_LENGTH)
    finding_sentence: str | None = None
    disclosure_phrase: str | None = None  # the phrase that decided "present", or the weak phrase that forced "unknown"
    confidence: int = Field(default=0, ge=0, le=10)

    @field_validator("domain")
    @classmethod
    def _domain(cls, v: str) -> str:
        return normalize_domain(v)

    @field_validator("scan_time_utc")
    @classmethod
    def _utc(cls, v: datetime) -> datetime:
        if v.tzinfo is None or v.utcoffset().total_seconds() != 0:
            raise ValueError("scan_time_utc must be timezone-aware UTC")
        return v

    @field_validator("greeting_text", "ai_signal", "error", "finding_sentence")
    @classmethod
    def _no_control(cls, v: str | None, info) -> str | None:
        return None if v is None else reject_control_characters(v, info.field_name)

    @model_validator(mode="after")
    def _invariants(self) -> ScanRecord:
        if self.disclosure is Disclosure.ABSENT:
            if not self.greeting_text or not self.greeting_text.strip():
                raise ValueError("disclosure 'absent' requires a captured greeting; record 'unknown' instead")
            if not self.evidence_screenshot:
                raise ValueError("disclosure 'absent' requires a saved screenshot; record 'unknown' instead")
        if self.finding_sentence is not None:
            if self.disclosure is not Disclosure.ABSENT or self.ai_likely is not AiLikely.YES:
                raise ValueError("a finding sentence exists only when disclosure is 'absent' and ai_likely is 'yes'")
            from actevidence_engine.art50.finding import assert_no_legal_conclusion

            assert_no_legal_conclusion(self.finding_sentence)
        if self.obvious_ai and self.disclosure is not Disclosure.PRESENT:
            raise ValueError("an obviously-AI widget records disclosure 'present'")
        if self.status is not Status.OK:
            observed = (self.widget_vendor, self.greeting_text, self.evidence_screenshot, self.finding_sentence)
            if any(v is not None for v in observed) or self.disclosure is not Disclosure.UNKNOWN or self.name_detection is not NameDetection.NONE:
                raise ValueError(f"status {self.status.value!r} carries no observations")
        return self


CSV_COLUMNS = [
    "domain",
    "country",
    "scan_time_utc",
    "widget_vendor",
    "ai_likely",
    "ai_signal",
    "greeting_text",
    "disclosure",
    "obvious_ai",
    "evidence_screenshot",
    "evidence_url",
    "status",
    "error",
    "finding_sentence",
]
REVIEW_COLUMNS = CSV_COLUMNS + ["disclosure_phrase", "confidence", "name_detection"]
