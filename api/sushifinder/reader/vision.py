"""An optional reader for photos: Claude copies out the text, the same parser sorts it.

Off unless SUSHI_VISION_KEY is set, because it sends the photo to an outside service
and costs money. When a call fails, the photo is read locally instead.
"""

from __future__ import annotations

import base64
from collections.abc import Callable

from pydantic import BaseModel, Field

from .draft import SourceLine

MODEL = "claude-opus-5-5"
#: Dollars for a million tokens in and out, from the price list on 2026-12-21.
PRICE_IN, PRICE_OUT = 4.0, 20.0
PROMPT = """\
Copy out the text of the restaurant menu in this photo, from top to bottom, one column \
after the other.

Put each dish on one line with its price, like "Salmon belly  9.00". Headings are lines of \
their own and keep any piece count they carry, like "NIGIRI (2 pc)". A note under a dish \
goes on the line after it. Keep the wording and the numbers as printed. Leave out what you \
cannot read instead of guessing. If the photo shows no menu, return no lines."""


class VisionUnavailable(Exception):
    """The model could not be asked, or gave no usable answer."""


class Transcript(BaseModel):
    lines: list[str] = Field(description="The lines of the menu, in reading order")


class VisionReader:
    def __init__(
        self,
        key: str,
        base_url: str | None = None,
        on_call: Callable[[bool, float], None] = lambda failed, cost_usd: None,
    ) -> None:
        self._on_call = on_call
        try:
            import anthropic
        except ImportError as error:
            raise RuntimeError(
                "SUSHI_VISION_KEY is set, but its package is missing. "
                'Run pip install -e ".[vision]".'
            ) from error
        self._errors = anthropic.AnthropicError
        # No retries: someone is waiting, and the local reader is the next thing to try.
        self._client = anthropic.Anthropic(
            api_key=key, base_url=base_url, timeout=45, max_retries=0
        )

    def read(self, jpeg: bytes) -> list[SourceLine]:
        photo = {
            "type": "base64",
            "media_type": "image/jpeg",
            "data": base64.standard_b64encode(jpeg).decode(),
        }
        try:
            answer = self._client.beta.messages.parse(
                model=MODEL,
                max_tokens=16_000,
                output_config={"effort": "medium"},
                output_format=Transcript,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {"type": "image", "source": photo},
                            {"type": "text", "text": PROMPT},
                        ],
                    }
                ],
            )
        except (self._errors, ValueError) as error:
            # What an answer in the wrong format cost is not known here.
            self._on_call(True, 0)
            raise VisionUnavailable(type(error).__name__) from error
        cost = answer.usage.input_tokens * PRICE_IN + answer.usage.output_tokens * PRICE_OUT
        useless = answer.stop_reason != "end_turn" or answer.parsed_output is None
        self._on_call(useless, cost / 1_000_000)
        if answer.stop_reason != "end_turn" or answer.parsed_output is None:
            raise VisionUnavailable(f"stopped with {answer.stop_reason}")
        return [SourceLine(line[:300]) for line in answer.parsed_output.lines if line.strip()]
