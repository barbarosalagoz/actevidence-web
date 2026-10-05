"""Staff-name masking (docs/SECURITY.md §3): names become [name]; a greeting that looks personal
but has no name we can isolate is NEEDS_REVIEW; AI-product names and AI wording survive."""

from __future__ import annotations

import pytest

from actevidence_engine.art50.masking import NAME_TOKEN, find_names, mask_names
from actevidence_engine.art50.models import NameDetection

KEEP = {"Fin", "Lyro", "Freddy", "Apollo"}


def masked(greeting: str, **other) -> tuple[str, NameDetection]:
    r = mask_names({"greeting": greeting, **other}, KEEP)
    return r.texts["greeting"], r.detection


@pytest.mark.parametrize(
    "greeting, expected",
    [
        ("Hi, I'm Sarah from Acme. How can I help?", "Hi, I'm [name] from Acme. How can I help?"),
        ("Hello! My name is Tom Jansen, how can I help?", "Hello! My name is [name], how can I help?"),
        ("Hi there, this is Priya 👋", "Hi there, this is [name] 👋"),
        ("You're chatting with Ana-Maria.", "You're chatting with [name]."),
        ("Kai from support here!", "[name] from support here!"),
        ("Hi, Sarah here. Ask me anything.", "Hi, [name] here. Ask me anything."),
        ("Sarah: Welcome to Acme!", "[name]: Welcome to Acme!"),
        ("Hallo, ik ben Lotte van de klantenservice.", "Hallo, ik ben [name] van de klantenservice."),
        ("Bonjour, je m'appelle Élodie !", "Bonjour, je m'appelle [name] !"),
        ("Hallo, ich heiße Jürgen. Wie kann ich helfen?", "Hallo, ich heiße [name]. Wie kann ich helfen?"),
        ("Hej! Jag heter Åsa.", "Hej! Jag heter [name]."),
        ("Hi, I’m Sarah", "Hi, I’m [name]"),
    ],
)
def test_names_are_masked(greeting, expected):
    text, detection = masked(greeting)
    assert text == expected and detection is NameDetection.MASKED


@pytest.mark.parametrize(
    "greeting",
    [
        "Hi! How can I help?",
        "Hi, I'm an AI assistant. How can I help?",
        "I'm your virtual assistant",
        "I'm here to help!",
        "I'm happy to help you today.",
        "Hallo! Ik ben de chatbot van deze winkel",
        "Je suis un assistant IA",
        "Ich bin ein KI-Assistent",
        "Hej! Jag är en chattbot",
        "Welcome to Acme Shoes!",
        "Hello from Amsterdam!",
        "Greetings from the Acme team",
        "This is great, ask us anything",
        "C'est parti !",
    ],
)
def test_ordinary_greetings_are_untouched(greeting):
    text, detection = masked(greeting)
    assert text == greeting and detection is NameDetection.NONE


@pytest.mark.parametrize(
    "greeting",
    [
        "Hi, I'm Fin, an AI agent. How can I help?",
        "I'm Lyro, your AI assistant",
        "I am the Acme Chatbot",
    ],
)
def test_ai_product_names_and_ai_words_are_evidence_not_names(greeting):
    text, _ = masked(greeting)
    assert text == greeting


@pytest.mark.parametrize(
    "greeting, expected",
    [
        ("hi, i'm sarah! how can i help?", f"hi, i'm {NAME_TOKEN}! how can i help?"),
        ("hey, my name is tom", f"hey, my name is {NAME_TOKEN}"),
        ("hallo, ik ben lotte", f"hallo, ik ben {NAME_TOKEN}"),
        ("merhaba, ben ayşe", f"merhaba, ben {NAME_TOKEN}"),
    ],
)
def test_a_lower_case_word_after_an_introduction_is_masked_and_flagged(greeting, expected):
    text, detection = masked(greeting)
    assert detection is NameDetection.NEEDS_REVIEW  # staff still see it first
    assert text == expected  # but the suspect word never reaches storage


@pytest.mark.parametrize("greeting", ["Hi, I'm", "Hello, my name is …"])
def test_an_introduction_without_a_word_after_it_is_needs_review(greeting):
    text, detection = masked(greeting)
    assert detection is NameDetection.NEEDS_REVIEW and text == greeting


@pytest.mark.parametrize(
    "greeting, expected",
    [
        ("Merhaba, ben Ayşe. Nasıl yardımcı olabilirim?", f"Merhaba, ben {NAME_TOKEN}. Nasıl yardımcı olabilirim?"),
        ("Benim adım Mehmet, size yardımcı olayım", f"Benim adım {NAME_TOKEN}, size yardımcı olayım"),
    ],
)
def test_turkish_introductions_are_masked(greeting, expected):
    text, detection = masked(greeting)
    assert detection is NameDetection.MASKED and text == expected


@pytest.mark.parametrize("greeting", ["Merhaba! Ben yardımcı olabilirim.", "Ben buradayım, sorun sorabilirsiniz"])
def test_turkish_greetings_without_a_name_are_untouched(greeting):
    text, detection = masked(greeting)
    assert detection is NameDetection.NONE and text == greeting


def test_a_name_is_masked_on_every_surface():
    r = mask_names({"greeting": "Hi, I'm Sarah!", "header": "Sarah", "launcher": "Chat with Sarah"}, KEEP)
    assert r.texts == {"greeting": f"Hi, I'm {NAME_TOKEN}!", "header": NAME_TOKEN, "launcher": f"Chat with {NAME_TOKEN}"}
    assert r.names == ("Sarah",)


def test_name_found_only_in_the_header_is_masked_in_the_greeting_too():
    r = mask_names({"greeting": "Sarah will be right with you.", "header": "Chat with Sarah"}, KEEP)
    assert r.texts["greeting"] == f"{NAME_TOKEN} will be right with you."
    assert r.detection is NameDetection.MASKED


def test_full_names_are_one_token():
    text, _ = masked("I'm Mary Ann Smith, happy to help")
    assert text == f"I'm {NAME_TOKEN}, happy to help"


def test_whole_words_only():
    r = mask_names({"greeting": "I'm Ann. Announcements are below."}, KEEP)
    assert r.texts["greeting"] == f"I'm {NAME_TOKEN}. Announcements are below."


def test_masking_never_breaks_the_disclosure_phrase():
    text, _ = masked("Hi, I'm Aria, your AI assistant")
    assert text == f"Hi, I'm {NAME_TOKEN}, your AI assistant"


def test_find_names_reports_the_review_reason():
    names, reason = find_names("hi, i'm sarah")
    assert names == ["sarah"] and reason and "lower-case" in reason
