"""MiniMax 原生视频 provider 的离线单测。

项目规范禁止测试调用真实模型/平台：这里全部 mock 掉网络层（http_request /
download_video），不读取真实 Key、不发起任何真实请求。
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[1]
VIDEO_SCRIPT = PROJECT_ROOT / "skills" / "shared" / "scripts" / "ai_video.py"

sys.path.insert(0, str(VIDEO_SCRIPT.parent))
import ai_video  # noqa: E402


CLEAN_ENV = (
    "MINIMAX_API_KEY", "MINIMAX_BASE_URL", "MINIMAX_VIDEO_MODEL",
    "VIDEO_API_KEY", "VIDEO_BASE_URL", "VIDEO_MODEL", "VIDEO_PROVIDER",
    "VIDEO_CAPABILITIES_JSON",
)

# 明显的假 key：只用于离线 check，确认输出只给掩码、不回显完整值。
DUMMY_KEY = "minimax-offline-dummy-key"


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for name in CLEAN_ENV:
        monkeypatch.delenv(name, raising=False)


def _args(tmp_path: Path, **overrides) -> argparse.Namespace:
    values = {
        "provider": "minimax",
        "model": None,
        "prompt": "一只猫在阳光下伸懒腰",
        "duration": None,
        "ratio": None,
        "resolution": None,
        "audio": "auto",
        "output": str(tmp_path / "clip.mp4"),
        "poll_interval": 0,
        "timeout": 30,
    }
    values.update(overrides)
    return argparse.Namespace(**values)


def _ok(**extra):
    return {"base_resp": {"status_code": 0, "status_msg": "success"}, **extra}


class FakeAPI:
    """按 URL 分派的假 http_request；记录每次调用以便断言请求体与顺序。"""

    def __init__(self, submit=None, query=None, retrieve=None):
        self.submit = submit if submit is not None else _ok(task_id="task-1")
        self.query = query if query is not None else _ok(status="Success", file_id="file-1")
        self.retrieve = retrieve if retrieve is not None else _ok(
            file={"file_id": "file-1", "download_url": "https://cdn.example.com/video.mp4"})
        self.calls: list[dict] = []
        self.query_calls = 0

    def __call__(self, url, headers, method="GET", payload=None, timeout=60, direct=False):
        self.calls.append({"url": url, "method": method, "payload": payload, "headers": headers})
        if url.endswith("/v1/video_generation"):
            return self.submit
        if "/v1/query/video_generation" in url:
            self.query_calls += 1
            if isinstance(self.query, list):
                index = min(self.query_calls - 1, len(self.query) - 1)
                return self.query[index]
            return self.query
        if "/v1/files/retrieve" in url:
            return self.retrieve
        raise AssertionError(f"未预期的请求 URL：{url}")


def _capture_download(monkeypatch):
    downloads: list[tuple[str, Path]] = []

    def fake_download(url, output, timeout=300, direct=False):
        downloads.append((url, Path(output)))
        return Path(output)

    monkeypatch.setattr(ai_video, "download_video", fake_download)
    return downloads


# ── 提交/下载链路 ──────────────────────────────────────────

def test_text2video_submits_native_payload_and_follows_success_chain(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    args = _args(tmp_path, duration=6, resolution="768p")
    result = ai_video.generate_minimax(args, None)

    submit, query, retrieve = api.calls
    assert submit["url"] == "https://api.minimaxi.com/v1/video_generation"
    assert submit["method"] == "POST"
    assert submit["headers"]["Authorization"] == "Bearer offline-test-key"
    body = submit["payload"]
    assert body["model"] == "MiniMax-Hailuo-2.3"
    assert body["prompt"] == "一只猫在阳光下伸懒腰"
    assert body["duration"] == 6
    assert body["resolution"] == "768P"
    assert body["prompt_optimizer"] is True
    assert "first_frame_image" not in body

    assert query["url"].startswith(
        "https://api.minimaxi.com/v1/query/video_generation?task_id=task-1")
    assert retrieve["url"].startswith(
        "https://api.minimaxi.com/v1/files/retrieve?file_id=file-1")
    assert downloads == [("https://cdn.example.com/video.mp4", Path(args.output))]
    assert result == Path(args.output)
    assert "offline-test-key" not in capsys.readouterr().err


def test_polling_continues_through_queueing_processing_then_success(tmp_path, monkeypatch):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(query=[
        _ok(status="Queueing"),
        _ok(status="Preparing"),
        _ok(status="Processing"),
        _ok(status="Success", file_id="file-1"),
    ])
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    ai_video.generate_minimax(_args(tmp_path), None)

    assert api.query_calls == 4
    assert downloads == [("https://cdn.example.com/video.mp4", Path(_args(tmp_path).output))]


def test_image2video_sends_first_frame_image(tmp_path, monkeypatch):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    image = tmp_path / "frame.png"
    image.write_bytes(b"\x89PNG\r\n\x1a\nfake-image-bytes")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    ai_video.generate_minimax(_args(tmp_path, prompt=None), str(image))

    body = api.calls[0]["payload"]
    assert body["first_frame_image"].startswith("data:image/png;base64,")
    assert "prompt" not in body   # 空 prompt 不发送，避免官方接口报 "prompt can't be empty"


def test_model_can_be_overridden_by_env_and_cli(tmp_path, monkeypatch):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    monkeypatch.setenv("MINIMAX_VIDEO_MODEL", "MiniMax-Hailuo-02")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    ai_video.generate_minimax(_args(tmp_path), None)
    assert api.calls[0]["payload"]["model"] == "MiniMax-Hailuo-02"

    api.calls.clear()
    ai_video.generate_minimax(_args(tmp_path, model="T2V-01-Director"), None)
    assert api.calls[0]["payload"]["model"] == "T2V-01-Director"


@pytest.mark.parametrize("base", [
    "https://api.minimax.cn/v1",
    "https://api.minimax.cn/v1/",
    "https://api.minimax.cn/",
    "https://api.minimax.io",
])
def test_base_url_with_or_without_v1_builds_single_v1_path(tmp_path, monkeypatch, base):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    monkeypatch.setenv("MINIMAX_BASE_URL", base)
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    ai_video.generate_minimax(_args(tmp_path), None)

    expected = base.rstrip("/")
    if expected.endswith("/v1"):
        expected = expected[:-3]
    assert api.calls[0]["url"] == f"{expected}/v1/video_generation"
    assert "/v1/v1" not in api.calls[0]["url"]


def test_ratio_is_documented_as_unsupported_and_not_sent(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    ai_video.generate_minimax(_args(tmp_path, ratio="9:16"), None)

    assert "ratio" not in api.calls[0]["payload"]
    assert "--ratio 已忽略" in capsys.readouterr().err


def test_invalid_duration_and_resolution_fail_before_request(tmp_path, monkeypatch):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path, duration=5), None)
    assert exc.value.code == 1
    with pytest.raises(SystemExit):
        ai_video.generate_minimax(_args(tmp_path, resolution="4K"), None)
    with pytest.raises(SystemExit):
        ai_video.generate_minimax(_args(tmp_path, duration=10, resolution="1080P"), None)
    assert api.calls == []


def test_audio_on_is_rejected_because_minimax_video_has_no_native_audio(tmp_path, monkeypatch):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path, audio="on"), None)
    assert exc.value.code == 1
    assert api.calls == []


# ── base_resp 业务错误（HTTP 200 也可能是失败）────────────────

@pytest.mark.parametrize("code,message", [
    (1008, "insufficient balance"),
    (2013, "invalid params"),
])
def test_submit_base_resp_error_fails_with_code_and_message(tmp_path, monkeypatch, capsys, code, message):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(submit={"base_resp": {"status_code": code, "status_msg": message}})
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    err = capsys.readouterr().err
    assert str(code) in err and message in err
    assert "offline-test-key" not in err
    assert downloads == []


def test_poll_base_resp_error_stops_immediately_instead_of_polling_forever(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(query={"base_resp": {"status_code": 1008, "status_msg": "insufficient balance"}})
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path, timeout=60), None)

    assert exc.value.code == 1
    assert api.query_calls == 1   # 非 0 立即失败，不重试/不空转
    assert "1008" in capsys.readouterr().err
    assert downloads == []


def test_poll_fail_status_fails(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(query=_ok(status="Fail"))
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    assert "任务失败" in capsys.readouterr().err
    assert downloads == []


def test_success_without_file_id_fails(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(query=_ok(status="Success"))
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    assert "file_id" in capsys.readouterr().err


def test_retrieve_without_download_url_fails(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(retrieve=_ok(file={"file_id": "file-1"}))
    monkeypatch.setattr(ai_video, "http_request", api)
    downloads = _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    assert "取文件失败" in capsys.readouterr().err
    assert downloads == []


def test_retrieve_base_resp_error_fails(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("MINIMAX_API_KEY", "offline-test-key")
    api = FakeAPI(retrieve={"base_resp": {"status_code": 1004, "status_msg": "invalid file id"}})
    monkeypatch.setattr(ai_video, "http_request", api)
    _capture_download(monkeypatch)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    assert "1004" in capsys.readouterr().err


def test_missing_required_key_fails_before_any_request(tmp_path, monkeypatch, capsys):
    api = FakeAPI()
    monkeypatch.setattr(ai_video, "http_request", api)

    with pytest.raises(SystemExit) as exc:
        ai_video.generate_minimax(_args(tmp_path), None)

    assert exc.value.code == 1
    assert "MINIMAX_API_KEY" in capsys.readouterr().err
    assert api.calls == []


def test_capabilities_declare_no_native_audio():
    cap = ai_video.provider_capabilities("minimax")
    assert cap["native_audio"] is False
    assert cap["dialogue"] is False


# ── check 子命令（子进程 + --env-file，离线）──────────────────

def _run_check(tmp_path: Path, env_file: Path, *, provider_args: list[str] | None = None):
    env = os.environ.copy()
    for name in CLEAN_ENV:
        env.pop(name, None)
    env["PYTHONPATH"] = str(VIDEO_SCRIPT.parent)
    return subprocess.run(
        [sys.executable, str(VIDEO_SCRIPT), "check", *(
            provider_args if provider_args is not None else ["--provider", "minimax"]),
         "--env-file", str(env_file)],
        cwd=tmp_path,
        env=env,
        text=True,
        encoding="utf-8",
        capture_output=True,
        check=False,
    )


def test_check_accepts_minimax_env_file_without_leaking_key(tmp_path):
    env_file = tmp_path / "minimax.env"
    env_file.write_text(f"MINIMAX_API_KEY={DUMMY_KEY}\n", encoding="utf-8")

    result = _run_check(tmp_path, env_file)

    assert result.returncode == 0, result.stderr
    assert "[OK]   MINIMAX_API_KEY [必填]" in result.stdout
    assert "[默认] MINIMAX_BASE_URL [可选]" in result.stdout
    assert "[默认] MINIMAX_VIDEO_MODEL [可选]" in result.stdout
    assert DUMMY_KEY not in result.stdout
    assert DUMMY_KEY not in result.stderr


def test_check_reports_missing_minimax_key(tmp_path):
    env_file = tmp_path / "minimax.env"
    env_file.write_text("# 故意留空\n", encoding="utf-8")

    result = _run_check(tmp_path, env_file)

    assert result.returncode == 1
    assert "MINIMAX_API_KEY" in result.stdout
    assert "缺少必填配置" in result.stderr


def test_check_resolves_minimax_from_video_provider_env(tmp_path):
    env_file = tmp_path / "minimax.env"
    env_file.write_text(f"MINIMAX_API_KEY={DUMMY_KEY}\n", encoding="utf-8")
    env = os.environ.copy()
    for name in CLEAN_ENV:
        env.pop(name, None)
    env["PYTHONPATH"] = str(VIDEO_SCRIPT.parent)
    env["VIDEO_PROVIDER"] = "minimax"

    result = subprocess.run(
        [sys.executable, str(VIDEO_SCRIPT), "check", "--env-file", str(env_file)],
        cwd=tmp_path, env=env, text=True, encoding="utf-8", capture_output=True, check=False,
    )

    assert result.returncode == 0, result.stderr
    assert "provider = minimax" in result.stdout
