"""The fixed templates: both languages carry the same keys, the footer sentence is the approved one from the
site's content rules, and no banned phrase appears in either."""

import json
import re
from pathlib import Path

LOCALES = Path(__file__).parents[1] / "src" / "actevidence_report" / "locales"
RULES = Path(__file__).parents[2] / "web" / "scripts" / "content-rules.mjs"


def load(lang: str) -> dict:
    return json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))


def test_both_languages_have_the_same_keys():
    assert set(load("en")) == set(load("tr"))


def test_footer_sentences_are_the_approved_ones_from_the_content_rules():
    rules = RULES.read_text(encoding="utf-8")
    en = re.search(r"en: \{\s*footer: '([^']+)'", rules).group(1)
    tr = re.search(r"tr: \{\s*footer: '([^']+)'", rules).group(1)
    assert load("en")["footer"] == en
    assert load("tr")["footer"] == tr


def test_no_banned_phrase_in_the_templates():
    banned_en = [r"\bcertified\b", r"\bfully[\s-]compliant\b", r"\bfull compliance\b", r"\bguarantee[ds]?\b", r"\btamper[\s-]?proof\b", r"\bimmutable\b"]
    banned_tr = ["sertifikalı", "tam uyum", "garanti", "değiştirilemez", "hukuki danışmanlık"]
    en_text = " ".join(v for v in load("en").values() if isinstance(v, str))
    tr_text = " ".join(v for v in load("tr").values() if isinstance(v, str)).lower()
    for pattern in banned_en:
        assert not re.search(pattern, en_text, re.I), pattern
    for phrase in banned_tr:
        assert phrase not in tr_text, phrase
