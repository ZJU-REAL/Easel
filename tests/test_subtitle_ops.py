"""Regression tests for skills/shared/scripts/subtitle_ops.py ASS parsing."""
from __future__ import annotations

import importlib.util
from pathlib import Path

SUBTITLE_OPS_PATH = (
    Path(__file__).resolve().parents[1] / "skills" / "shared" / "scripts" / "subtitle_ops.py"
)


def _load_subtitle_ops():
    spec = importlib.util.spec_from_file_location("subtitle_ops_test_mod", SUBTITLE_OPS_PATH)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def test_parse_ass_round_trips_generated_ass_with_styles_section(tmp_path):
    so = _load_subtitle_ops()
    cues = [
        {"idx": 1, "start": 1.0, "end": 3.5, "text": "Hello, world!"},
        {"idx": 2, "start": 4.2, "end": 6.8, "text": "Second line\nwith newline"},
    ]
    ass_text = so._render_ass_mono(cues, "Noto Sans CJK SC")
    parsed = so._parse_ass(ass_text)
    assert parsed == cues

    ass_file = tmp_path / "sample.ass"
    ass_file.write_text("\ufeff" + ass_text, encoding="utf-8")
    assert so.parse_file(ass_file) == cues


def test_parse_ass_does_not_truncate_dialogue_with_many_commas():
    so = _load_subtitle_ops()
    many_commas = ",".join(f"w{i}" for i in range(15))
    cues = [{"idx": 1, "start": 1.0, "end": 3.5, "text": many_commas}]
    ass_text = so._render_ass_mono(cues, "Noto Sans CJK SC")
    parsed = so._parse_ass(ass_text)
    assert len(parsed) == 1
    assert parsed[0]["text"] == many_commas


def test_parse_ass_supports_bare_dialogue_snippet_without_section_headers():
    so = _load_subtitle_ops()
    raw = "Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,Hello, ASS\n"
    parsed = so._parse_ass(raw)
    assert parsed == [{"idx": 1, "start": 1.0, "end": 2.5, "text": "Hello, ASS"}]
