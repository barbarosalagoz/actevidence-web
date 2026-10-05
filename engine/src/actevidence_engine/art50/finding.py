"""The one sentence that may reach a company, and the words it may never contain.

The scanner reports what it observed. It never says a company violates the law,
is non-compliant, or risks a fine: that is a legal conclusion an outside-in scan
cannot reach (docs/ART50_SCAN.md, "Wording").
"""

from __future__ import annotations

import re

BANNED_WORDS = [
    "violate",
    "violates",
    "violated",
    "violation",
    "violations",
    "violating",
    "illegal",
    "illegally",
    "unlawful",
    "unlawfully",
    "non-compliant",
    "noncompliant",
    "non compliant",
    "non-compliance",
    "noncompliance",
    "fine",
    "fines",
    "fined",
    "penalty",
    "penalties",
    "breach",
    "breaches",
    "infringe",
    "infringes",
    "infringement",
]
_BANNED_RE = re.compile(r"(?<![\w-])(" + "|".join(re.escape(w) for w in BANNED_WORDS) + r")(?![\w-])", re.IGNORECASE)
MAX_QUOTE = 160


def legal_conclusion_words(text: str) -> list[str]:
    return [m.group(0) for m in _BANNED_RE.finditer(text)]


def assert_no_legal_conclusion(text: str) -> None:
    found = legal_conclusion_words(text)
    if found:
        raise ValueError(f"finding sentence contains legal-conclusion wording: {found}")


def _quote(greeting: str) -> str:
    g = " ".join(greeting.split())
    return g if len(g) <= MAX_QUOTE else g[: MAX_QUOTE - 1].rstrip() + "…"


SURFACES = "Neither that message nor the widget's header or launcher said it is an AI."


def finding_sentence(domain: str, greeting: str) -> str:
    """Two factual English sentences, limited to what was observed: one desktop load, the first message, the
    widget's header and its launcher. If the greeting itself contains a banned word (a greeting can say
    "Hope you're doing fine!"), it is not quoted: the evidence JSON still holds it verbatim."""
    quoted = _quote(greeting).replace("'", "’")
    sentence = f"On one desktop load of {domain}, the chat assistant's first message was '{quoted}'. {SURFACES}"
    if legal_conclusion_words(sentence):
        sentence = (
            f"On one desktop load of {domain}, neither the chat assistant's first message nor the widget's header or launcher "
            "said it is an AI (first message quoted in the evidence file)."
        )
    if legal_conclusion_words(sentence):  # the domain itself, e.g. fine.nl
        sentence = (
            "On one desktop load of this site, neither the chat assistant's first message nor the widget's header or launcher "
            "said it is an AI (domain and first message in the evidence file)."
        )
    assert_no_legal_conclusion(sentence)
    return sentence
