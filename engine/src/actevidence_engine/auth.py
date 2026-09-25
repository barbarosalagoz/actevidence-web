"""Engine credentials and request tokens (docs/ARCHITECTURE.md, "Engine authentication").

The engine holds an Ed25519 private key; only the public key is registered with the API
(as a PASERK "k4.public." string, through the staff endpoint). For every request the engine
mints a PASETO v4.public token that expires after 60 seconds, carries a unique jti, names
one scope, and is bound to the HTTP method and path it is sent with. The footer carries the
credential id the API uses to find the public key.
"""

from __future__ import annotations

import base64
import json
import os
import stat
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import pyseto
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

TOKEN_TTL_S = 60
DEFAULT_AUDIENCE = "api.actevidence.tech"
ISSUER = "actevidence-engine"
SCOPES = ("jobs:claim", "jobs:heartbeat", "jobs:complete", "jobs:fail")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _iso(ts: int) -> str:
    return datetime.fromtimestamp(ts, UTC).strftime("%Y-%m-%dT%H:%M:%S+00:00")


def public_paserk(private_key: Ed25519PrivateKey) -> str:
    raw = private_key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return "k4.public." + _b64url(raw)


def generate_key(path: Path) -> str:
    """Writes a new private key (PEM, PKCS#8) readable only by its owner and returns the public
    key to register. Refuses to overwrite an existing file."""
    key = Ed25519PrivateKey.generate()
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(pem)
    return public_paserk(key)


def load_private_key(path: Path) -> bytes:
    """The PEM bytes. A key file others can write to is refused."""
    mode = path.stat().st_mode
    if mode & (stat.S_IWGRP | stat.S_IWOTH):
        raise PermissionError(f"{path} is writable by other users; use chmod 0600")
    pem = path.read_bytes()
    serialization.load_pem_private_key(pem, password=None)  # fails early on a malformed key
    return pem


def public_key_of(pem: bytes) -> str:
    key = serialization.load_pem_private_key(pem, password=None)
    if not isinstance(key, Ed25519PrivateKey):
        raise ValueError("the engine key must be Ed25519")
    return public_paserk(key)


class Signer:
    """Mints one token per request."""

    def __init__(
        self,
        credential_id: str,
        private_key_pem: bytes,
        audience: str = DEFAULT_AUDIENCE,
        *,
        clock: Callable[[], float] = time.time,
        random: Callable[[int], bytes] = os.urandom,
    ):
        self.credential_id = credential_id
        self.audience = audience
        self._key = pyseto.Key.new(version=4, purpose="public", key=private_key_pem)
        self._clock, self._random = clock, random

    def token(self, scope: str, method: str, path: str) -> str:
        if scope not in SCOPES:
            raise ValueError(f"unknown scope {scope}")
        now = int(self._clock())
        claims = {
            "iss": ISSUER,
            "aud": self.audience,
            "iat": _iso(now),
            "nbf": _iso(now),
            "exp": _iso(now + TOKEN_TTL_S),
            "jti": _b64url(self._random(16)),
            "scope": scope,
            "htm": method.upper(),
            "htu": path,
        }
        payload = json.dumps(claims, separators=(",", ":")).encode()
        footer = json.dumps({"kid": self.credential_id}, separators=(",", ":")).encode()
        return pyseto.encode(self._key, payload, footer=footer).decode()
