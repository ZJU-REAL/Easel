import importlib.util
from datetime import date
from pathlib import Path

import pytest

path = Path(__file__).resolve().parents[1] / "skills/builtin/skill-event-calendar/scripts/lunar.py"
spec = importlib.util.spec_from_file_location("lunar_under_test", path)
lunar = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lunar)


@pytest.mark.parametrize("solar,expected", [
    (date(1933, 7, 22), (1933, 5, 30, True)),
    (date(1933, 7, 23), (1933, 6, 1, False)),
    (date(1996, 7, 15), (1996, 5, 30, False)),
    (date(1996, 9, 27), (1996, 8, 15, False)),
    (date(2060, 4, 29), (2060, 3, 29, False)),
    (date(2060, 4, 30), (2060, 4, 1, False)),
])
def test_corrected_month_boundaries_match_official_anchors(solar, expected):
    assert lunar.s2l(solar) == expected
    assert lunar.l2s(*expected) == solar


def test_mid_autumn_1996_uses_correct_solar_date():
    assert lunar.festival("中秋", 1996) == date(1996, 9, 27)
