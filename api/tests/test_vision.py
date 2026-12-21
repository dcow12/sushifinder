"""The optional vision reader, against a local stand-in for the API.

The real service is never called here. What is tested is the request that goes out and
what happens with good, cut-off, refused and failed answers.
"""

from __future__ import annotations

import base64
import json
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from typing import Any

import pytest

pytest.importorskip("anthropic")

from sushifinder.config import Settings
from sushifinder.imports import photo_lines
from sushifinder.reader.vision import VisionReader, VisionUnavailable

LINES = ["NIGIRI (2 pc)", "Salmon belly  9.00", "", "torched, sea salt"]


class StandIn:
    """Answers every request with the status and body it was given."""

    def __init__(self) -> None:
        self.status = 200
        self.stop_reason = "end_turn"
        self.text = json.dumps({"lines": LINES})
        self.requests: list[dict[str, Any]] = []
        stand_in = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self) -> None:
                size = int(self.headers["Content-Length"])
                body = json.loads(self.rfile.read(size))
                stand_in.requests.append({"key": self.headers["Authorization"], "body": body})
                answer = json.dumps(stand_in.answer()).encode()
                self.send_response(stand_in.status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(answer)))
                self.end_headers()
                self.wfile.write(answer)

            def log_message(self, *args: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def answer(self) -> dict[str, Any]:
        if self.status != 200:
            return {"type": "error", "error": {"type": "invalid_request_error", "message": "no"}}
        return {
            "id": "msg_1",
            "type": "message",
            "role": "assistant",
            "model": "claude-opus-5-5",
            "content": [{"type": "text", "text": self.text}],
            "stop_reason": self.stop_reason,
            "stop_sequence": None,
            "usage": {"input_tokens": 1, "output_tokens": 1},
        }


@pytest.fixture
def api() -> Iterator[StandIn]:
    stand_in = StandIn()
    Thread(target=stand_in.server.serve_forever, kwargs={"poll_interval": 0.02}).start()
    yield stand_in
    stand_in.server.shutdown()
    stand_in.server.server_close()


def test_sends_the_photo_and_reads_the_lines(api: StandIn) -> None:
    lines = VisionReader("test-key", api.url).read(b"jpeg bytes")
    assert [line.text for line in lines] == ["NIGIRI (2 pc)", "Salmon belly  9.00", LINES[3]]
    [request] = api.requests
    assert request["key"] == "Bearer test-key"
    image, prompt = request["body"]["messages"][0]["content"]
    assert base64.b64decode(image["source"]["data"]) == b"jpeg bytes"
    assert "Copy out the text" in prompt["text"]
    assert request["body"]["output_config"]["format"]["type"] == "json_schema"


@pytest.mark.parametrize(
    "change",
    [
        {"status": 400},
        {"stop_reason": "max_tokens", "text": '{"lines": ["Salm'},
        {"stop_reason": "refusal", "text": ""},
        {"text": "Here is the menu"},
    ],
    ids=["error", "cut off", "refused", "not the format"],
)
def test_reads_locally_when_the_answer_is_no_use(api: StandIn, change: dict[str, Any]) -> None:
    for name, value in change.items():
        setattr(api, name, value)
    vision = VisionReader("test-key", api.url)
    with pytest.raises(VisionUnavailable):
        vision.read(b"jpeg bytes")
    lines = photo_lines(b"jpeg bytes", vision, lambda _: ["read here"])
    assert lines == ["read here"]


def test_uses_the_model_when_it_answers(api: StandIn) -> None:
    lines = photo_lines(b"jpeg bytes", VisionReader("test-key", api.url), lambda _: [])
    assert len(lines) == 3


def test_counts_what_a_photo_cost(api: StandIn) -> None:
    calls: list[tuple[bool, float]] = []
    vision = VisionReader("test-key", api.url, lambda *call: calls.append(call))
    vision.read(b"jpeg bytes")
    api.stop_reason = "refusal"
    with pytest.raises(VisionUnavailable):
        vision.read(b"jpeg bytes")
    api.status = 400
    with pytest.raises(VisionUnavailable):
        vision.read(b"jpeg bytes")
    # One token in and one out: 4 and 20 dollars a million.
    assert calls == [(False, 0.000024), (True, 0.000024), (True, 0)]


def test_is_off_without_its_own_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """A key someone has set for other tools must not start sending photos out."""
    monkeypatch.setenv("ANTHROPIC_API_KEY", "for-something-else")
    monkeypatch.delenv("SUSHI_VISION_KEY", raising=False)
    assert Settings(_env_file=None).vision_key is None
