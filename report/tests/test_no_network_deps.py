"""Nothing in the PDF comes from a model or a network: the runtime lock may contain no HTTP client and no
language-model client. Keep this list in step with what would make the rule false."""

import re
from pathlib import Path

FORBIDDEN = ("anthropic", "openai", "httpx", "requests", "aiohttp", "urllib3", "google-genai", "litellm")


def test_runtime_lock_has_no_network_or_model_client():
    lock = (Path(__file__).parents[1] / "requirements.lock").read_text()
    names = {m.group(1).lower() for m in re.finditer(r"^([A-Za-z0-9_.-]+)==", lock, re.M)}
    assert names, "lock is empty?"
    assert not names & set(FORBIDDEN), names & set(FORBIDDEN)
