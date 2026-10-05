"""AI-disclosure phrases, in two tiers.

STRONG phrases say plainly that the visitor is talking to an AI or a bot: finding
one records disclosure "present". WEAK phrases ("virtual assistant", "smart
assistant") do NOT say it (docs/ART50_SCAN.md, "What it checks"); finding one
records disclosure "unknown" with the phrase, so the row goes to manual review
instead of being called either present or absent.

Short acronyms (AI, KI, IA, YZ) match only as whole words in capitals, so "Mail",
"Kai", "via" and the Dutch interjection "ai" do not count. Longer phrases match
case-insensitively as whole words; Turkish phrases may carry a suffix ("yapay
zekâyım", "sohbet robotuyum"), because the language attaches its endings to the noun.

The lists cover six languages. A page that declares another language, or a greeting
in a non-Latin script, cannot be judged by them: `unsupported_language` says so, and
classify.py records "unknown" instead of "absent" for it.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

# Whole-word acronyms, case-sensitive. "A.I." is accepted too.
_ACRONYMS = [r"AI", r"A\.I\.", r"KI", r"K\.I\.", r"IA", r"I\.A\.", r"YZ"]

STRONG: dict[str, list[str]] = {
    "en": [
        "artificial intelligence",
        "AI assistant",
        "AI agent",
        "AI chatbot",
        "chatbot",
        "chat bot",
        "bot",
        "virtual agent powered by AI",
        "automated assistant",
        "not a human",
        "not a real person",
    ],
    "nl": ["kunstmatige intelligentie", "AI-assistent", "chatbot", "bot", "geen mens", "geautomatiseerde assistent"],
    "fr": ["intelligence artificielle", "assistant IA", "agent IA", "chatbot", "robot conversationnel", "bot", "pas un humain", "assistant automatisé"],
    "sv": ["artificiell intelligens", "AI-assistent", "chattbot", "chatbot", "bot", "inte en människa"],
    "de": ["künstliche Intelligenz", "KI-Assistent", "KI-Agent", "Chatbot", "Bot", "kein Mensch", "automatisierter Assistent"],
    "tr": ["yapay zekâ", "yapay zeka", "sohbet robotu", "chatbot", "bot", "insan değil", "otomatik asistan"],
}

WEAK: dict[str, list[str]] = {
    "en": ["virtual assistant", "digital assistant", "smart assistant", "virtual helper", "virtual agent"],
    "nl": ["virtuele assistent", "digitale assistent", "slimme assistent"],
    "fr": ["assistant virtuel", "assistante virtuelle", "assistant numérique", "assistant intelligent"],
    "sv": ["virtuell assistent", "digital assistent", "smart assistent"],
    "de": ["virtueller Assistent", "digitaler Assistent", "smarter Assistent"],
    "tr": ["sanal asistan", "dijital asistan", "akıllı asistan"],
}

SUPPORTED_LANGUAGES = frozenset(STRONG)
# Agglutinative: letters may follow a phrase ("yapay zekâyım"). Not for three-letter words ("bot" is not "botanik").
_SUFFIX_LANGUAGES = {"tr"}


@dataclass(frozen=True)
class PhraseMatch:
    tier: str  # "strong" or "weak"
    phrase: str
    where: str  # "greeting", "header" or "launcher"


def _norm(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _phrase_re(phrase: str, suffixes: bool = False) -> re.Pattern[str]:
    # Whole words; a hyphen or letter next to the phrase means it is part of a longer word, except where the
    # language attaches its endings to the noun (suffixes=True: letters may follow).
    tail = r"[^\W\d_]*" if suffixes else ""
    return re.compile(r"(?<![\w-])" + re.escape(_norm(phrase)) + tail + r"(?![\w-])", re.IGNORECASE)


def _suffixes(lang: str, phrase: str) -> bool:
    return lang in _SUFFIX_LANGUAGES and len(phrase) > 3


# An acronym may be followed by a hyphen ("AI-powered", "KI-gestützt") but not by a letter or digit.
_ACRONYM_RES = [re.compile(r"(?<![\w.-])" + a + r"(?!\w)") for a in _ACRONYMS]
_STRONG_RES = [(p, _phrase_re(p, _suffixes(lang, p))) for lang, phrases in STRONG.items() for p in phrases]
_WEAK_RES = [(p, _phrase_re(p, _suffixes(lang, p))) for lang, phrases in WEAK.items() for p in phrases]


def find_disclosure(texts: dict[str, str | None]) -> PhraseMatch | None:
    """The strongest disclosure phrase in the given surfaces, or None.

    `texts` maps a surface name ("greeting", "header", "launcher") to its visible text.
    A strong match anywhere wins over a weak one anywhere.
    """
    weak: PhraseMatch | None = None
    for where, raw in texts.items():
        if not raw:
            continue
        text = _norm(raw)
        for rx in _ACRONYM_RES:
            m = rx.search(text)
            if m:
                return PhraseMatch("strong", m.group(0), where)
        for phrase, rx in _STRONG_RES:
            if rx.search(text):
                return PhraseMatch("strong", phrase, where)
        if weak is None:
            for phrase, rx in _WEAK_RES:
                if rx.search(text):
                    weak = PhraseMatch("weak", phrase, where)
                    break
    return weak


def unsupported_language(page_lang: str | None, text: str | None) -> str | None:
    """Why the phrase lists cannot judge this text, or None when they can: the page declares a language
    that has no phrase list, or the text is not written in the Latin script the lists use. An absent
    language tag is not held against the page."""
    lang = (page_lang or "").strip().lower().split("-")[0]
    if lang and lang not in SUPPORTED_LANGUAGES:
        return f"the page declares language '{lang}', which has no phrase list"
    letters = [c for c in _norm(text or "") if c.isalpha()]
    if letters:
        latin = sum(1 for c in letters if "LATIN" in unicodedata.name(c, ""))
        if latin / len(letters) < 0.5:
            return "the text is not in the Latin script the phrase lists are written in"
    return None


def names_ai(text: str | None) -> str | None:
    """A strong phrase in a widget's own name or header, e.g. "AI Assistant": the obvious-interaction case."""
    m = find_disclosure({"header": text})
    return m.phrase if m and m.tier == "strong" else None
