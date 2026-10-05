"""Staff-name masking (approved; docs/SECURITY.md §3).

Chat greetings often name the person, or the persona, answering: "Hi, I'm Sarah from
Acme". A name is personal data, so it is replaced with [name] in every stored text and
blacked out in the screenshot (scanner.py). Decisions (AI likely, disclosure) are made
on the unmasked text in memory; only masked text is ever written or sent.

Detection is rule-based and errs towards masking:

  - After an introduction ("I'm", "my name is", "ik ben", "je m'appelle", "ich heiße",
    "jag heter", "you're chatting with", ...) a capitalised word, and up to two more
    capitalised words after it, is a name.
  - "Sarah here", "Sarah from Acme" and an author prefix ("Sarah: Hi!") are names too.
  - Every occurrence of a detected name is masked in every surface (greeting, header,
    launcher label), so a header that shows only "Sarah" is masked as well.
  - AI-product names from vendors.json (Fin, Lyro, ...), AI words and role nouns
    ("Assistant", "Support") are never treated as names: they are the evidence.

When a greeting looks personal but no name can be isolated, the result is NEEDS_REVIEW
and staff see it first. The suspect word (an introduction followed by a lower-case word
that is not a common word) is masked all the same, so it never reaches storage; when the
introduction is followed by nothing at all, nothing can be masked in the text and the
scanner blacks out the whole greeting and header in the screenshot instead.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from actevidence_engine.art50.models import NameDetection
from actevidence_engine.art50.phrases import find_disclosure

NAME_TOKEN = "[name]"

# Introductions that can only be followed by who is speaking. A lower-case word after one of
# these that is not a common word makes the greeting NEEDS_REVIEW.
_STRONG_INTROS = [
    # en
    r"i'm",
    r"i am",
    r"my name is",
    r"my name's",
    r"my name’s",
    r"i’m",
    r"you(?:'re|’re| are) (?:chatting|talking|speaking) (?:with|to)",
    # nl
    r"ik ben",
    r"mijn naam is",
    r"je spreekt met",
    r"u spreekt met",
    r"je chat met",
    r"u chat met",
    # fr
    r"je suis",
    r"je m'appelle",
    r"je m’appelle",
    r"moi c'est",
    r"moi c’est",
    r"vous (?:parlez|discutez|échangez) avec",
    r"tu (?:parles|discutes) avec",
    # de
    r"ich bin",
    r"ich heiße",
    r"ich heisse",
    r"mein name ist",
    r"sie sprechen mit",
    r"du sprichst mit",
    r"sie chatten mit",
    r"du chattest mit",
    # sv
    r"jag heter",
    r"jag är",
    r"mitt namn är",
    r"du pratar med",
    r"du chattar med",
    # tr
    r"ben",
    r"benim adım",
    r"adım",
    r"ismim",
]
# Introductions that are also ordinary phrases ("This is great", "C'est parti"): only a
# capitalised word after them is taken as a name, and nothing else is flagged.
_WEAK_INTROS = [
    r"this is",
    r"it's",
    r"it’s",
    r"meet",
    r"chat with",
    r"talk to",
    r"speak (?:to|with)",
    r"hier is",
    r"c'est",
    r"c’est",
    r"ici",
    r"hier ist",
    r"det här är",
]

# Words that may follow an introduction and are not names. Lower-case comparison.
_NOT_NAMES = set(
    """
a an the your our my here there happy glad pleased delighted available online offline away back busy not just so very
ready always currently now sorry afraid still also only one someone somebody from with of on at in to and or but
ai bot chatbot assistant assistent agent helper support team service customer virtual digital smart automated robot
een de het je uw jouw hier blij beschikbaar graag er
un une le la les votre ton ta ici heureux heureuse ravi ravie disponible là
ein eine einer der die das dein ihr ihre hier froh gerne verfügbar da gleich
en ett din er här glad tillgänglig gärna
hello hi hey welcome greetings good morning afternoon evening hallo hoi goedemorgen goedemiddag bonjour bonsoir
salut guten tag moin hej hejsan god dag thanks thank
i i'm i’m we we're we’re you it it's it’s he she they
bir bu şu siz size sizin sizlere burada buradayım yardımcı yardım destek ekibi ekibinden müşteri hizmetleri hizmetler
asistan asistanım asistanınız asistanınızım sanal dijital akıllı yapay zekâ zeka zekâyım zekayım hemen şimdi her nasıl
için ile merhaba selam hoş hoşgeldiniz iyi günler günaydın teşekkürler mağaza mağazanın şirket sohbet
""".split()
)

# Capitalised words that are roles, products or greetings, never a person's name.
_NOT_NAME_TITLES = {w.capitalize() for w in _NOT_NAMES} | {
    "AI",
    "KI",
    "IA",
    "Bot",
    "Chatbot",
    "Assistant",
    "Assistent",
    "Agent",
    "Support",
    "Team",
    "Service",
    "Help",
    "Helpdesk",
    "Customer",
    "Care",
    "Sales",
    "Virtual",
    "Digital",
    "Smart",
    "Robot",
    "Klantenservice",
    "Kundenservice",
    "Kundtjänst",
    "Hello",
    "Hi",
    "Hey",
    "Welcome",
    "Hallo",
    "Bonjour",
    "Salut",
    "Hej",
    "Moin",
    "Merhaba",
    "Selam",
    "Yapay",
    "Zekâ",
    "Zeka",
    "Asistan",
    "Destek",
    "Müşteri",
    "Sanal",
    "Dijital",
    "Akıllı",
}

_WORD = r"[^\W\d_][\w'’.-]*"


def _norm(text: str) -> str:
    return unicodedata.normalize("NFC", text)


def _intro_re(intros: list[str]) -> re.Pattern[str]:
    alternatives = "|".join(intros)
    # The introduction is case-insensitive; the word after it is captured with its case.
    return re.compile(r"(?<![\w'’])(?i:" + alternatives + r")[,:]?\s+(" + _WORD + r")((?:\s+" + _WORD + r"){0,2})")


_STRONG_RE = _intro_re(_STRONG_INTROS)
_WEAK_RE = _intro_re(_WEAK_INTROS)
_STRONG_AT_END_RE = re.compile(r"(?<![\w'’])(?i:" + "|".join(_STRONG_INTROS) + r")[,:]?\s*(?:[.!?…]|$)")
_HERE_RE = re.compile(r"(?:^|[.!?]\s+|,\s*)(" + _WORD + r")(?:\s+(" + _WORD + r"))?\s+(?i:here|hier|ici|här)\b")
_FROM_RE = re.compile(r"(?<![\w'’])(" + _WORD + r")\s+(?:from|van|von|från)\s+(?:the\s+)?[A-Z]")
# "Kai from support here": a capitalised word opening the greeting (or following "Hi,") before "from".
_SUBJECT_FROM_RE = re.compile(r"(?:^|[.!?]\s+|(?i:hi|hello|hey|hallo|hoi|bonjour|salut|hej)[,!]?\s+)(" + _WORD + r")\s+(?:from|van|von|de|från)\s+\S")
_AUTHOR_RE = re.compile(r"^\s*(" + _WORD + r")(?:\s+(" + _WORD + r"))?\s*[:•|–—]\s")


def _strip(word: str) -> str:
    return word.strip(".'’-")


def _is_name(word: str, keep: set[str]) -> bool:
    w = _strip(word)
    if len(w) < 2 or not w[0].isupper() or w in keep or w in _NOT_NAME_TITLES:
        return False
    if w.isupper() and len(w) <= 3:  # acronyms: AI, KI, IA, FAQ
        return False
    return find_disclosure({"header": w}) is None  # "Chatbot", "KI-Assistent": AI wording, not a name


def _names_after(first: str, rest: str, keep: set[str]) -> list[str]:
    """The captured name: the first word, then following capitalised words until one is not a name
    or a sentence ends ("I'm Ann. Announcements ..." masks only Ann)."""
    if not _is_name(first, keep):
        return []
    words, previous = [_strip(first)], first
    for w in rest.split():
        if previous.endswith(".") or not _is_name(w, keep) or _strip(w).lower() in _NOT_NAMES:
            break
        words.append(_strip(w))
        previous = w
    return words


@dataclass(frozen=True)
class MaskResult:
    texts: dict[str, str | None]  # the same surfaces, with every detected name replaced by [name]
    names: tuple[str, ...]  # the individual words masked, longest first (the screenshot masks these)
    detection: NameDetection
    reason: str | None = None  # why NEEDS_REVIEW, for the evidence file


def find_names(text: str, keep: set[str] | frozenset[str] = frozenset()) -> tuple[list[str], str | None]:
    """(names to mask, needs-review reason or None) for one text. With a reason, the list still holds the
    suspect word, if there is one: it is masked, and a person checks the result."""
    text = _norm(text)
    keep = set(keep)
    names: list[str] = []
    review: str | None = None
    for m in _STRONG_RE.finditer(text):
        found = _names_after(m.group(1), m.group(2), keep)
        suspect = _strip(m.group(1))
        if found:
            names += found
        elif not suspect[0].isupper() and suspect.lower() not in _NOT_NAMES and find_disclosure({"header": suspect}) is None:
            review = "introduction followed by a lower-case word that may be a name"
            names.append(suspect)
    for m in _WEAK_RE.finditer(text):
        names += _names_after(m.group(1), m.group(2), keep)
    for rx in (_HERE_RE, _AUTHOR_RE):
        for m in rx.finditer(text):
            names += _names_after(m.group(1), m.group(2) or "", keep)
    for rx in (_FROM_RE, _SUBJECT_FROM_RE):
        for m in rx.finditer(text):
            names += _names_after(m.group(1), "", keep)
    if not names and review is None and _STRONG_AT_END_RE.search(text):
        review = "introduction without a readable name (the name may be shown as an image)"
    return names, review


def mask_names(texts: dict[str, str | None], keep: set[str] | frozenset[str] = frozenset()) -> MaskResult:
    """Detect names in every surface and mask them in all of them. `keep`: words that are
    evidence and must survive (the vendor's AI-product names)."""
    names: list[str] = []
    reasons: list[str] = []
    for text in texts.values():
        if text:
            found, review = find_names(text, keep)
            names += found
            if review:
                reasons.append(review)
    unique = sorted(set(names), key=lambda n: (-len(n), n))
    masked = dict(texts)
    if unique:
        rx = re.compile(r"(?<![\w-])(?:" + "|".join(re.escape(n) for n in unique) + r")(?![\w-])")
        masked = {k: (rx.sub(NAME_TOKEN, _norm(v)) if v else v) for k, v in texts.items()}
        # Adjacent masks ("[name] [name]") read as one name.
        masked = {k: (re.sub(r"\[name\](?:\s+\[name\])+", NAME_TOKEN, v) if v else v) for k, v in masked.items()}
    if reasons:
        # Uncertain: whatever could be masked is masked, and a person checks before anything else.
        return MaskResult(masked, tuple(unique), NameDetection.NEEDS_REVIEW, reasons[0])
    if unique:
        return MaskResult(masked, tuple(unique), NameDetection.MASKED)
    return MaskResult(masked, (), NameDetection.NONE)
