"""The sandboxed browser.

Chromium runs in its own container (engine/browser/): non-root, read-only, no
capabilities, a seccomp profile that allows only what its namespace sandbox needs, and a
network whose only reachable service is the egress proxy. The container launches Chromium
itself, with the sandbox on and the proxy fixed, and refuses to start if the sandbox is not
active; the engine only connects to it over the Playwright protocol. Nothing in the engine
launches a browser, so no code path can turn the sandbox or the proxy off.
"""

from __future__ import annotations

import os
from pathlib import Path

CONNECT_TIMEOUT_MS = 30_000


def endpoint_from_env() -> str | None:
    """ENGINE_BROWSER_WS (ws://browser:3000), plus the secret path the browser serves on, from
    ENGINE_BROWSER_WS_PATH or the file named by ENGINE_BROWSER_WS_PATH_FILE."""
    base = os.environ.get("ENGINE_BROWSER_WS")
    if not base:
        return None
    path = os.environ.get("ENGINE_BROWSER_WS_PATH")
    if not path and os.environ.get("ENGINE_BROWSER_WS_PATH_FILE"):
        path = Path(os.environ["ENGINE_BROWSER_WS_PATH_FILE"]).read_text(encoding="utf-8").strip()
    return base.rstrip("/") + "/" + path.lstrip("/") if path else base


def connect(playwright, ws_endpoint: str):
    if not ws_endpoint.startswith(("ws://", "wss://")):
        raise ValueError("the browser endpoint must be a ws:// or wss:// URL")
    return playwright.chromium.connect(ws_endpoint, timeout=CONNECT_TIMEOUT_MS)
