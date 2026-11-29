import importlib.util
import sys
from pathlib import Path
from types import ModuleType


def test_aihot_collector_uses_current_feed_and_keeps_label_and_window(monkeypatch):
    path = Path(__file__).resolve().parents[1] / "skills/builtin/skill-news-intelligence/scripts/fetch_news.py"
    spec = importlib.util.spec_from_file_location("news_under_test", path)
    news = importlib.util.module_from_spec(spec); spec.loader.exec_module(news)
    calls = []
    parser = ModuleType("rss_parser")
    parser.fetch_rss_feed = lambda url, source, limit: calls.append((url, source)) or [{"title": "AI 新闻"}]
    monkeypatch.setitem(sys.modules, "rss_parser", parser)
    windows = []
    monkeypatch.setattr(news, "filter_by_hours", lambda rows, hours: windows.append(hours) or rows)
    name, url, topic, hours = news.RSS_SOURCES["aihot"]
    result = news.create_single_rss_fetcher(url, name, hours)(limit=1)
    assert calls == [("https://aihot.news/feed.xml", "AIHOT")]
    assert windows == [24] and topic == "AI 资讯" and result[0]["title"] == "AI 新闻"
