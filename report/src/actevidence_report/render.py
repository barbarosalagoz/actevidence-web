"""Draws the PDF with reportlab from a checked Report and the fixed template of one language.

Every string that comes from the report passes through esc() before reaching a Paragraph, so markup-like
text is shown literally. The footer of every page carries the approved sentence from the site's content
rules and the first 16 hex characters of the content hash; the details page carries the full hash.
"""

import hashlib
import json
from functools import cache
from importlib import resources
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, NextPageTemplate, PageBreak, PageTemplate, Paragraph, Spacer, Table, TableStyle

from .model import Report

LANGUAGES = ("en", "tr")
INK = colors.HexColor("#0E1726")
PAPER = colors.HexColor("#F5F3EC")
LINE = colors.HexColor("#DAD6CA")
MUTED = colors.HexColor("#3B4658")
ACCENT = colors.HexColor("#0F7B5F")
MINT = colors.HexColor("#34D399")
MARGIN = 20 * mm
FOOTER_Y = 12 * mm
MAX_EVIDENCE_BYTES = 2 * 1024 * 1024  # the database stores at most this much per screenshot
MAX_IMAGE_HEIGHT = 150 * mm  # an embedded screenshot always fits on a page with room for its caption


def esc(text: str) -> str:
    """Report text as literal characters inside reportlab's mini-markup."""
    return escape(text).replace("\n", "<br/>")


@cache
def strings(lang: str) -> dict:
    if lang not in LANGUAGES:
        raise ValueError(f"unsupported language {lang!r}; use one of {', '.join(LANGUAGES)}")
    return json.loads(resources.files(__package__).joinpath(f"locales/{lang}.json").read_text(encoding="utf-8"))


def _register_fonts() -> None:
    if "Inter" in pdfmetrics.getRegisteredFontNames():
        return
    fonts = resources.files(__package__).joinpath("fonts")
    for name, file in (
        ("Inter", "Inter-Regular.ttf"),
        ("Inter-Medium", "Inter-Medium.ttf"),
        ("Inter-SemiBold", "Inter-SemiBold.ttf"),
        ("Inter-Bold", "Inter-Bold.ttf"),
    ):
        pdfmetrics.registerFont(TTFont(name, str(fonts.joinpath(file))))
    pdfmetrics.registerFontFamily("Inter", normal="Inter", bold="Inter-SemiBold", italic="Inter", boldItalic="Inter-SemiBold")


def _styles() -> dict[str, ParagraphStyle]:
    body = ParagraphStyle("Body", fontName="Inter", fontSize=9.5, leading=14, textColor=INK)
    return {
        "body": body,
        "muted": ParagraphStyle("Muted", parent=body, fontSize=8.5, leading=12, textColor=MUTED),
        # Headings keep with what follows them, so none sits alone at the foot of a page.
        "h1": ParagraphStyle("H1", parent=body, fontName="Inter-SemiBold", fontSize=17, leading=22, spaceAfter=6 * mm, textColor=INK, keepWithNext=1),
        "h2": ParagraphStyle(
            "H2", parent=body, fontName="Inter-SemiBold", fontSize=11.5, leading=15, spaceBefore=5 * mm, spaceAfter=2 * mm, textColor=ACCENT, keepWithNext=1
        ),
        "key": ParagraphStyle("Key", parent=body, fontName="Inter-Medium", fontSize=8.5, leading=12, textColor=MUTED),
        "mono": ParagraphStyle("Mono", parent=body, fontName="Courier", fontSize=8, leading=11, textColor=INK),
        "callout": ParagraphStyle("Callout", parent=body, fontSize=9, leading=13, leftIndent=4 * mm),
    }


def _date(value: str | None) -> str:
    return value[:10] if value else "—"


def _cover(report: Report, t: dict):
    logo = resources.files(__package__).joinpath("brand/lockup-dark.png")
    status = t["status_released"] if report.status == "released" else t["status_approved"]

    def draw(canvas, doc):
        canvas.saveState()
        w, h = A4
        canvas.setFillColor(INK)
        canvas.rect(0, 0, w, h, fill=1, stroke=0)
        canvas.setFillColor(MINT)
        canvas.rect(0, h - 1.6 * mm, w, 1.6 * mm, fill=1, stroke=0)
        with resources.as_file(logo) as path:
            reader = ImageReader(str(path))
            iw, ih = reader.getSize()
            lw = 62 * mm
            canvas.drawImage(reader, MARGIN, h - 32 * mm - lw * ih / iw, width=lw, height=lw * ih / iw, mask="auto")
        canvas.setFillColor(PAPER)
        canvas.setFont("Inter-SemiBold", 24)
        y = h * 0.62
        for line in _wrap(canvas, t["title"], "Inter-SemiBold", 24, w - 2 * MARGIN):
            canvas.drawString(MARGIN, y, line)
            y -= 30
        canvas.setFont("Inter", 11)
        canvas.setFillColor(MINT)
        canvas.drawString(MARGIN, y - 4, t["subtitle"].format(host=report.target_host))
        canvas.setFillColor(PAPER)
        canvas.setFont("Inter", 10)
        lines = [
            f"{status} · {t['cover_version'].format(version=report.version)}",
            f"{t['label_built']}: {_date(report.built_at)} · {t['label_approved']}: {_date(report.approved_at)}"
            + (f" · {t['label_released']}: {_date(report.released_at)}" if report.released_at else ""),
            t["cover_hash"].format(short=report.content_sha256[:16]),
        ]
        yy = y - 12 * mm
        for line in lines:
            canvas.drawString(MARGIN, yy, line)
            yy -= 6 * mm
        canvas.setFont("Inter", 8.5)
        canvas.setFillColor(PAPER)
        canvas.drawString(MARGIN, FOOTER_Y, t["footer"])
        canvas.drawRightString(w - MARGIN, FOOTER_Y, f"{t['brand']} · {t['site']} · {report.content_sha256[:16]}")
        canvas.restoreState()

    return draw


def _wrap(canvas, text: str, font: str, size: float, width: float) -> list[str]:
    words, lines, current = text.split(), [], ""
    for word in words:
        trial = f"{current} {word}".strip()
        if canvas.stringWidth(trial, font, size) <= width:
            current = trial
        else:
            lines.append(current)
            current = word
    return [*lines, current] if current else lines


def _footer(report: Report, t: dict):
    def draw(canvas, doc):
        canvas.saveState()
        w, _ = A4
        canvas.setStrokeColor(LINE)
        canvas.setLineWidth(0.6)
        canvas.line(MARGIN, FOOTER_Y + 5 * mm, w - MARGIN, FOOTER_Y + 5 * mm)
        canvas.setStrokeColor(ACCENT)
        canvas.setLineWidth(1.6)
        canvas.line(MARGIN, FOOTER_Y + 5 * mm, MARGIN + 10 * mm, FOOTER_Y + 5 * mm)
        canvas.setFont("Inter", 7.8)
        canvas.setFillColor(MUTED)
        canvas.drawString(MARGIN, FOOTER_Y, t["footer"])
        canvas.drawRightString(w - MARGIN, FOOTER_Y, f"{t['brand']} · {report.content_sha256[:16]} · {t['page'].format(n=doc.page)}")
        canvas.restoreState()

    return draw


def _table(rows: list[tuple[str, str]], s: dict, widths=(48 * mm, 122 * mm)) -> Table:
    table = Table([[Paragraph(esc(k), s["key"]), Paragraph(v, s["body"])] for k, v in rows], colWidths=list(widths))
    table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 2.5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
                ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE),
            ]
        )
    )
    return table


def _details(report: Report, t: dict, s: dict) -> list:
    engines = ", ".join(sorted({f.engine_version for f in report.findings}))
    rows = [
        (t["label_target"], esc(report.target_url)),
        (t["label_report_id"], esc(report.id)),
        (t["label_request_id"], esc(report.scan_request_id)),
        (t["label_version"], str(report.version)),
        (t["label_built"], esc(_date(report.built_at))),
        (t["label_approved"], esc(f"{_date(report.approved_at)} · {report.approved_by or '—'}")),
    ]
    if report.released_at:
        rows.append((t["label_released"], esc(f"{_date(report.released_at)} · {report.released_by or '—'}")))
    rows += [(t["label_engine"], esc(engines)), (t["label_hash"], f'<font name="Courier" size="8">{report.content_sha256}</font>')]
    return [
        Paragraph(esc(t["details_heading"]), s["h1"]),
        _table(rows, s),
        Spacer(1, 2 * mm),
        Paragraph(esc(t["hash_note"]), s["muted"]),
        Paragraph(esc(t["method_heading"]), s["h2"]),
        Paragraph(esc(t["method_body"]), s["body"]),
        Paragraph(esc(t["limitations_heading"]), s["h2"]),
        Paragraph(esc(report.limitations), s["callout"]),
    ]


def _evidence_file(evidence_dir: Path | None, evidence_id: str, sha256: str) -> Path | None:
    """The screenshot file for this evidence id, only if its bytes hash to what the report says."""
    if evidence_dir is None:
        return None
    path = evidence_dir / f"{evidence_id}.png"
    if not path.is_file() or path.stat().st_size > MAX_EVIDENCE_BYTES:
        return None
    return path if hashlib.sha256(path.read_bytes()).hexdigest() == sha256 else None


def _findings(report: Report, t: dict, s: dict, evidence_dir: Path | None, width: float) -> list:
    out = [Paragraph(esc(t["findings_heading"]), s["h1"])]
    for n, f in enumerate(report.findings, start=1):
        rows = [
            (t["label_ai_likely"], esc(t[f.ai_likely])),
            (t["label_disclosure"], esc(t[f.disclosure])),
            (t["label_obvious"], esc(t["yes"] if f.obvious_ai else t["no"])),
            (t["label_confidence"], esc(t["confidence_of"].format(n=f.confidence))),
            (t["label_vendor"], esc(f.widget_vendor or t["none"])),
            (t["label_observation"], esc(f.finding_sentence or t["none"])),
            (t["label_phrase"], esc(f.disclosure_phrase or t["none"])),
            (t["label_greeting"], esc(f.greeting_redacted or t["none"])),
            (t["label_reviewed"], esc(_date(f.reviewed_at))),
        ]
        # The title stays with its table; the evidence list and screenshots flow on, so a tall screenshot
        # never pushes a whole finding (and the heading before it) to the next page.
        block = [
            KeepTogether([Paragraph(esc(t["finding_title"].format(n=n, control=f.control_id)), s["h2"]), _table(rows, s)]),
            Spacer(1, 2 * mm),
            Paragraph(esc(t["evidence_heading"]), s["key"]),
        ]
        for e in f.evidence:
            kind = t.get(f"kind_{e.kind}", e.kind)
            path = _evidence_file(evidence_dir, e.id, e.sha256) if e.kind == "screenshot" and e.masked else None
            if path is None:
                block.append(Paragraph(f"{esc(kind)} — {esc(t['evidence_on_file'].format(sha=e.sha256))}", s["muted"]))
            else:
                reader = ImageReader(str(path))
                iw, ih = reader.getSize()
                w = min(width, 120 * mm, MAX_IMAGE_HEIGHT * iw / ih)  # never taller than MAX_IMAGE_HEIGHT
                caption = Paragraph(f"{esc(kind)} — {esc(t['evidence_embedded'].format(sha=e.sha256))}", s["muted"])
                block.append(KeepTogether([caption, Image(str(path), width=w, height=w * ih / iw)]))
        out += block
        out.append(Spacer(1, 4 * mm))
    return out


def render_pdf(report: Report, lang: str, out: Path, evidence_dir: Path | None = None) -> None:
    t = strings(lang)
    _register_fonts()
    s = _styles()
    doc = BaseDocTemplate(
        str(out),
        pagesize=A4,
        leftMargin=MARGIN,
        rightMargin=MARGIN,
        topMargin=20 * mm,
        bottomMargin=24 * mm,
        title=f"{t['title']} — {report.target_host}",
        author=t["brand"],
        subject=f"SHA-256 {report.content_sha256}",
    )
    content_frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="content")
    cover_frame = Frame(0, 0, A4[0], A4[1], id="cover", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates(
        [
            PageTemplate(id="Cover", frames=[cover_frame], onPage=_cover(report, t)),
            PageTemplate(id="Content", frames=[content_frame], onPageEnd=_footer(report, t)),
        ]
    )
    story = [NextPageTemplate("Content"), PageBreak(), *_details(report, t, s), PageBreak(), *_findings(report, t, s, evidence_dir, doc.width)]
    doc.build(story)
