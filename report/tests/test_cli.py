"""The command staff run on the laptop after a report is released."""

import json
import os
import subprocess
import sys
from pathlib import Path

from conftest import report


def run(*args):
    env = {**os.environ, "PYTHONPATH": str(Path(__file__).parents[1] / "src")}
    return subprocess.run([sys.executable, "-m", "actevidence_report", *args], capture_output=True, text=True, env=env)


def test_render_writes_the_pdf_and_prints_the_hash(approved_json, tmp_path):
    src = tmp_path / "report.json"
    src.write_text(approved_json)
    out = tmp_path / "report.pdf"
    result = run("render", str(src), "--lang", "tr", "--out", str(out))
    assert result.returncode == 0, result.stderr
    assert out.exists() and out.read_bytes()[:5] == b"%PDF-"
    assert json.loads(approved_json)["contentSha256"] in result.stdout


def test_a_draft_is_refused_with_exit_code_2(tmp_path):
    src = tmp_path / "draft.json"
    src.write_text(json.dumps(report("draft")))
    result = run("render", str(src), "--lang", "en", "--out", str(tmp_path / "x.pdf"))
    assert result.returncode == 2
    assert "draft" in result.stderr
    assert not (tmp_path / "x.pdf").exists()
