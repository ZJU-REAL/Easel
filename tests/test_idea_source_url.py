import json

import pytest
import web.app as web
from tests.test_agent_harnesses import sandbox


@pytest.fixture
def ideas(sandbox, monkeypatch, tmp_path):
    monkeypatch.setattr(web, "IDEAS_FILE", tmp_path / "ideas.json")
    return sandbox


def test_source_url_survives_read_edit_and_status_advancement(ideas):
    url = "https://example.com/%61?ref=one&lang=zh#section"
    item = ideas.post("/api/ideas", json={"title": "选题", "source": "热点来源", "source_url": url}).json()
    assert item["source_url"] == url and item["source"] == "热点来源"
    assert ideas.get("/api/ideas").json()[0]["source_url"] == url
    edited = ideas.put(f"/api/ideas/{item['id']}", json={"title": "选题", "note": "新的角度"}).json()
    assert edited["source_url"] == url and edited["note"] == "新的角度"
    advanced = ideas.put(f"/api/ideas/{item['id']}", json={**edited, "status": "doing"}).json()
    assert advanced["source_url"] == url and advanced["status"] == "doing"
    cleared = ideas.put(f"/api/ideas/{item['id']}", json={**advanced, "source_url": ""}).json()
    assert cleared["source_url"] == ""


def test_old_records_and_missing_urls_remain_usable(ideas):
    web.IDEAS_FILE.write_text(json.dumps([{"id": "old", "title": "旧选题", "status": "pending"}]))
    assert ideas.get("/api/ideas").json()[0]["title"] == "旧选题"
    assert ideas.put("/api/ideas/old", json={"title": "旧选题", "note": "补充"}).status_code == 200
    assert ideas.post("/api/ideas", json={"title": "手动选题"}).json()["source_url"] == ""


@pytest.mark.parametrize("url", ["javascript:alert(1)", "data:text/html,test", "/relative",
                                 "https://user:password@example.com/", "https://example.com:0/",
                                 "https://example.com:99999/", "https://example.com/\\x",
                                 "https://example.com/\n", "https://example.com/\ud800"])
def test_invalid_source_urls_are_rejected_without_writes(ideas, url):
    response = ideas.post("/api/ideas", content=json.dumps({"title": "选题", "source_url": url}),
                          headers={"Content-Type": "application/json"})
    assert response.status_code in (400, 422)
    assert not web.IDEAS_FILE.exists()
