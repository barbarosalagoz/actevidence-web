"""The PDF: built from the checked report only, in both languages, with the hash and the approved footer
sentence on every page, and evidence embedded only when its bytes hash to what the report says."""

import hashlib
import json
from pathlib import Path

import pypdf
import pytest
from PIL import Image

from actevidence_report.model import load_report
from actevidence_report.render import render_pdf
from conftest import SCREENSHOT_ID, content, finding, report

APPROVED_FOOTER = {
    "en": "Not a legal opinion, a formal audit or a compliance certificate.",
    "tr": "Hukuki görüş, resmî denetim ya da uyum sertifikası değildir.",
}


def pages(path: Path) -> list[str]:
    return [p.extract_text() for p in pypdf.PdfReader(str(path)).pages]


def squash(text: str) -> str:
    return " ".join(text.split())


@pytest.mark.parametrize("lang", ["en", "tr"])
def test_renders_a_three_page_report_in_each_language(approved_json, tmp_path, lang):
    out = tmp_path / f"report-{lang}.pdf"
    render_pdf(load_report(approved_json), lang, out)
    text = pages(out)
    assert len(text) == 3, "cover, details, findings: a changed count means a section was lost or duplicated"
    title = {"en": "Article 50 Findings and Evidence Report", "tr": "Madde 50 Bulgu ve Kanıt Raporu"}[lang]
    assert title in squash(text[0])
    assert "shop.test" in squash(text[0])


@pytest.mark.parametrize("lang", ["en", "tr"])
def test_every_page_carries_the_approved_footer_sentence_and_the_short_hash(approved_json, tmp_path, lang):
    out = tmp_path / "r.pdf"
    loaded = load_report(approved_json)
    render_pdf(loaded, lang, out)
    for page in pages(out):
        assert APPROVED_FOOTER[lang] in squash(page)
        assert loaded.content_sha256[:16] in squash(page)


def test_details_page_prints_the_full_hash_and_the_limitations_verbatim(approved_json, tmp_path):
    out = tmp_path / "r.pdf"
    loaded = load_report(approved_json)
    render_pdf(loaded, "en", out)
    details = squash(pages(out)[1])
    assert loaded.content_sha256 in details.replace(" ", "")
    assert squash(loaded.limitations) in details


def test_findings_page_shows_the_observation_and_the_masked_greeting(approved_json, tmp_path):
    out = tmp_path / "r.pdf"
    render_pdf(load_report(approved_json), "en", out)
    page = squash(pages(out)[2])
    assert "does not say it is an AI" in page
    assert "[name]" in page
    assert "8/10" in page


def test_turkish_glyphs_render_in_report_text(tmp_path):
    body = content(findings=[finding(findingSentence="Sohbet asistanı ğüşıöç ĞÜŞİÖÇ ile selamlıyor.")])
    out = tmp_path / "r.pdf"
    render_pdf(load_report(json.dumps(report("approved", body=body))), "tr", out)
    page = squash(pages(out)[2])
    for ch in "ğüşıöçĞÜŞİÖÇ":
        assert ch in page


def test_markup_in_report_text_is_shown_literally_not_interpreted(tmp_path):
    body = content(findings=[finding(findingSentence="Greets with <b>Hi</b> & <script>alert(1)</script> and does not say it is an AI.")])
    out = tmp_path / "r.pdf"
    render_pdf(load_report(json.dumps(report("approved", body=body))), "en", out)
    page = squash(pages(out)[2])
    assert "<b>Hi</b>" in page and "<script>" in page


def _png(path: Path, size=(120, 80)) -> bytes:
    Image.new("RGB", size, "#336699").save(path, "PNG")
    return path.read_bytes()


def _images_on(path: Path, page_index: int) -> int:
    return len(pypdf.PdfReader(str(path)).pages[page_index].images)


def test_screenshot_is_embedded_only_when_its_bytes_hash_to_the_report(tmp_path):
    evidence_dir = tmp_path / "evidence"
    evidence_dir.mkdir()
    png = _png(evidence_dir / f"{SCREENSHOT_ID}.png")
    good = finding()
    good["evidence"][0]["sha256"] = hashlib.sha256(png).hexdigest()
    out = tmp_path / "with.pdf"
    render_pdf(load_report(json.dumps(report("approved", body=content(findings=[good])))), "en", out, evidence_dir=evidence_dir)
    assert _images_on(out, 2) >= 1

    bad = finding()  # sha256 of 00..00 does not match the file
    out2 = tmp_path / "without.pdf"
    render_pdf(load_report(json.dumps(report("approved", body=content(findings=[bad])))), "en", out2, evidence_dir=evidence_dir)
    assert _images_on(out2, 2) == 0
    assert "on file" in squash(pages(out2)[2])


def test_without_an_evidence_dir_evidence_is_listed_by_hash_only(approved_json, tmp_path):
    out = tmp_path / "r.pdf"
    render_pdf(load_report(approved_json), "en", out)
    page = squash(pages(out)[2])
    assert _images_on(out, 2) == 0
    assert "00" * 8 in page.replace(" ", "")


def test_released_report_states_release_on_the_cover(released_json, tmp_path):
    out = tmp_path / "r.pdf"
    render_pdf(load_report(released_json), "en", out)
    assert "Released" in squash(pages(out)[0])


def test_unknown_language_is_refused(approved_json, tmp_path):
    with pytest.raises(ValueError, match="language"):
        render_pdf(load_report(approved_json), "fr", tmp_path / "r.pdf")


def test_findings_heading_and_first_finding_share_a_page_even_with_a_screenshot(tmp_path):
    evidence_dir = tmp_path / "evidence"
    evidence_dir.mkdir()
    png = _png(evidence_dir / f"{SCREENSHOT_ID}.png", size=(390, 520))  # a real widget screenshot is this tall
    good = finding()
    good["evidence"][0]["sha256"] = hashlib.sha256(png).hexdigest()
    out = tmp_path / "r.pdf"
    render_pdf(load_report(json.dumps(report("approved", body=content(findings=[good])))), "en", out, evidence_dir=evidence_dir)
    third = squash(pages(out)[2])
    assert "Findings" in third and "Finding 1" in third, "the heading must not sit alone on a page"
    # pages after the cover (the cover carries the logo image)
    assert sum(_images_on(out, i) for i in range(1, len(pages(out)))) == 1, "the screenshot must still be embedded"
    caption_page = next(
        i
        for i, p in enumerate(pages(out))
        if "SHA-256 " + good["evidence"][0]["sha256"][:12] in squash(p).replace(" ", "")[-2000:] or good["evidence"][0]["sha256"] in squash(p).replace(" ", "")
    )
    assert _images_on(out, caption_page) == 1, "the screenshot stays on the same page as its caption"
