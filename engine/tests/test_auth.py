"""Engine credentials and request tokens. The shared vector (shared/engine-token-vector.json) is
minted here and verified by the API's Rust tests, so both sides agree on the format."""

from __future__ import annotations

import json
import os
import stat
from datetime import datetime
from pathlib import Path

import pyseto
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from actevidence_engine.auth import (
    SCOPES,
    TOKEN_TTL_S,
    Signer,
    generate_key,
    load_private_key,
    public_key_of,
    public_paserk,
)

VECTOR = json.loads((Path(__file__).parents[2] / "shared" / "engine-token-vector.json").read_text())


def _vector_key() -> bytes:
    key = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(VECTOR["seed_hex"]))
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())


def _now() -> int:
    return int(datetime.fromisoformat(VECTOR["now"]).timestamp())


def test_shared_vector_is_reproduced_exactly():
    pem = _vector_key()
    signer = Signer(VECTOR["credential_id"], pem, VECTOR["audience"], clock=_now, random=lambda n: bytes(n))
    assert signer.token(VECTOR["scope"], VECTOR["method"], VECTOR["path"]) == VECTOR["token"]
    assert public_key_of(pem) == VECTOR["public_key"]


def test_token_claims_and_footer():
    pem = _vector_key()
    signer = Signer("cred-1", pem, clock=_now)
    token = signer.token("jobs:heartbeat", "post", "/v1/engine/jobs/abc/heartbeat")
    public = pyseto.Key.new(
        4,
        "public",
        serialization.load_pem_private_key(pem, None).public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo),
    )
    decoded = pyseto.decode(public, token)
    claims = json.loads(decoded.payload)
    assert json.loads(decoded.footer) == {"kid": "cred-1"}
    assert claims["scope"] == "jobs:heartbeat" and claims["htm"] == "POST"
    assert claims["htu"] == "/v1/engine/jobs/abc/heartbeat" and claims["aud"] == "api.actevidence.tech"
    lifetime = datetime.fromisoformat(claims["exp"]) - datetime.fromisoformat(claims["iat"])
    assert lifetime.total_seconds() == TOKEN_TTL_S == 60
    assert token.startswith("v4.public.")


def test_every_token_has_a_fresh_jti():
    signer = Signer("cred-1", _vector_key())
    jtis = {json.loads(pyseto.decode(pyseto.Key.new(4, "public", _public_pem()), signer.token("jobs:claim", "POST", "/x")).payload)["jti"] for _ in range(50)}
    assert len(jtis) == 50


def _public_pem() -> bytes:
    key = serialization.load_pem_private_key(_vector_key(), None)
    return key.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)


def test_only_the_four_queue_scopes_exist():
    assert SCOPES == ("jobs:claim", "jobs:heartbeat", "jobs:complete", "jobs:fail")
    with pytest.raises(ValueError):
        Signer("c", _vector_key()).token("leads:read", "GET", "/staff/v1/leads")


def test_keygen_writes_an_owner_only_key_and_never_overwrites(tmp_path):
    path = tmp_path / "engine_key"
    public = generate_key(path)
    assert public.startswith("k4.public.") and stat.S_IMODE(path.stat().st_mode) == 0o600
    assert public_key_of(load_private_key(path)) == public
    with pytest.raises(FileExistsError):
        generate_key(path)


def test_a_key_file_others_can_write_is_refused(tmp_path):
    path = tmp_path / "engine_key"
    generate_key(path)
    os.chmod(path, 0o620)  # group-writable is enough to be refused
    with pytest.raises(PermissionError):
        load_private_key(path)


def test_public_key_is_paserk_of_the_raw_key():
    key = Ed25519PrivateKey.generate()
    assert len(public_paserk(key).removeprefix("k4.public.")) == 43  # 32 bytes, base64url without padding
