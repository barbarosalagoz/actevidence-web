"""PostgreSQL's jsonb text form, reproduced byte for byte.

The database hashes a report as sha256(convert_to(content::text, 'UTF8')), where content is jsonb. To check
a report against its stored hash, the renderer needs the same text: object members ordered by key byte
length and then bytewise, ", " between members and elements, ": " after a key, and strings escaped as
json.c's escape_json does. Floats never occur in a report (the only number, confidence, is a smallint) and
are refused, because numeric formatting is the one place the two systems could silently differ.
"""

import hashlib
import json

_SHORT = {'"': '\\"', "\\": "\\\\", "\b": "\\b", "\f": "\\f", "\n": "\\n", "\r": "\\r", "\t": "\\t"}


def _string(value: str) -> str:
    out = []
    for ch in value:
        if ch in _SHORT:
            out.append(_SHORT[ch])
        elif ch < " ":
            out.append(f"\\u{ord(ch):04x}")
        else:
            out.append(ch)
    return '"' + "".join(out) + '"'


def _key_order(key: str) -> tuple[int, bytes]:
    raw = key.encode("utf-8")
    return (len(raw), raw)


def canonical_jsonb_text(value) -> str:
    if value is None:
        return "null"
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, float):
        raise TypeError("float values have no agreed canonical form; a report contains none")
    if isinstance(value, int):
        return str(value)
    if isinstance(value, str):
        return _string(value)
    if isinstance(value, list):
        return "[" + ", ".join(canonical_jsonb_text(v) for v in value) + "]"
    if isinstance(value, dict):
        members = sorted(((str(k), v) for k, v in value.items()), key=lambda kv: _key_order(kv[0]))
        return "{" + ", ".join(f"{_string(k)}: {canonical_jsonb_text(v)}" for k, v in members) + "}"
    raise TypeError(f"unsupported JSON value {type(value).__name__}")


def content_sha256(content: dict) -> str:
    """Hex SHA-256 of the content as the database would hash it."""
    return hashlib.sha256(canonical_jsonb_text(content).encode("utf-8")).hexdigest()


def load_json(text: str):
    """Parses report JSON without turning integers into floats."""
    return json.loads(text, parse_float=_refuse_float)


def _refuse_float(s: str):
    raise TypeError(f"float {s!r} in report JSON; a report contains no floats")
