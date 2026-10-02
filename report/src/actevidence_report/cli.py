"""actevidence-report render <report.json> --lang tr|en --out <file.pdf> [--evidence-dir DIR]

The JSON is the response of GET /staff/v1/reports/{id}. Only an approved or released report whose content
matches its stored hash is rendered; anything else exits with code 2 and writes nothing.
"""

import argparse
import sys
from pathlib import Path

from .model import ReportRefused, load_report
from .render import LANGUAGES, render_pdf


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="actevidence-report", description="Renders a released ActEvidence report as a PDF.")
    sub = parser.add_subparsers(dest="command", required=True)
    render = sub.add_parser("render", help="render the PDF from the report JSON")
    render.add_argument("report", type=Path, help="JSON of GET /staff/v1/reports/{id}")
    render.add_argument("--lang", choices=LANGUAGES, required=True)
    render.add_argument("--out", type=Path, required=True)
    render.add_argument("--evidence-dir", type=Path, help="masked screenshots named <evidence id>.png; embedded only when their hash matches the report")
    args = parser.parse_args(argv)

    try:
        report = load_report(args.report.read_text(encoding="utf-8"))
    except (OSError, ReportRefused) as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2
    render_pdf(report, args.lang, args.out, evidence_dir=args.evidence_dir)
    print(f"wrote {args.out} ({report.status}, version {report.version}, content sha256 {report.content_sha256})")
    return 0
