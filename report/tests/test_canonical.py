"""The content hash the database stores is sha256 of the jsonb text form (db/migrations/*report_lifecycle.sql:
sha256(convert_to(content::text, 'UTF8'))). The renderer must reproduce that text exactly, or the hash
gate is worthless. Expected strings below follow PostgreSQL's jsonb output rules: object keys ordered by
byte length and then bytewise, ", " between members, ": " after a key, strings escaped like json.c's
escape_json (only \", \\, \b \f \n \r \t and \\u00xx for other control characters; non-ASCII kept)."""

import hashlib

import pytest

from actevidence_report.canonical import canonical_jsonb_text, content_sha256


def test_short_keys_come_before_long_keys_then_bytewise():
    assert canonical_jsonb_text({"bb": 1, "a": 2, "c": 3}) == '{"a": 2, "c": 3, "bb": 1}'


def test_nested_values_use_postgres_separators():
    assert canonical_jsonb_text({"b": 1, "a": [True, None, "x", {"zz": 1, "y": 2}]}) == '{"a": [true, null, "x", {"y": 2, "zz": 1}], "b": 1}'


def test_strings_escape_like_postgres_and_keep_non_ascii():
    assert canonical_jsonb_text({"s": 'Hi, I\'m "x"\\ \n\t\x01 çğış'}) == '{"s": "Hi, I\'m \\"x\\"\\\\ \\n\\t\\u0001 çğış"}'


def test_slash_is_not_escaped():
    assert canonical_jsonb_text({"u": "https://shop.test/path/"}) == '{"u": "https://shop.test/path/"}'


def test_key_order_is_bytewise_not_locale():
    # "Z" (0x5a) sorts before "a" (0x61); "é" is two bytes, so it is a longer key than "e".
    assert canonical_jsonb_text({"a": 1, "Z": 2, "é": 3, "e": 4}) == '{"Z": 2, "a": 1, "e": 4, "é": 3}'


def test_floats_are_refused_rather_than_formatted_differently():
    with pytest.raises(TypeError, match="float"):
        canonical_jsonb_text({"confidence": 0.5})


def test_content_sha256_is_hex_of_the_utf8_canonical_text():
    content = {"schema": 1, "target": {"url": "http://shop.test/", "host": "shop.test"}}
    expected = hashlib.sha256(b'{"schema": 1, "target": {"url": "http://shop.test/", "host": "shop.test"}}').hexdigest()
    assert content_sha256(content) == expected
