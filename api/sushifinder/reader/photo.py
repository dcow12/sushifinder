"""Menu photos: local text recognition, then rows and columns put back in order."""

from __future__ import annotations

import io
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from threading import Lock
from typing import Any

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from .draft import Box, SourceLine
from .leaders import erase_leaders

MAX_SIDE = 2200
MAX_PIXELS = 50_000_000
FORMATS = ("JPEG", "PNG", "WEBP")
#: A page read with less certainty than this may be lying on its side.
UPRIGHT_SCORE = 0.8
TOO_MANY_PIXELS = "This image has too many pixels. Use one under 50 megapixels."


class UnreadableImage(Exception):
    """The file is not an image this can open."""


def prepare(data: bytes) -> bytes:
    """Check an upload and return a smaller JPEG without its metadata."""
    try:
        image = Image.open(io.BytesIO(data), formats=FORMATS)
        if image.width * image.height > MAX_PIXELS:
            raise UnreadableImage(TOO_MANY_PIXELS)
        image = ImageOps.exif_transpose(image).convert("RGB")
    except Image.DecompressionBombError as error:
        raise UnreadableImage(TOO_MANY_PIXELS) from error
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as error:
        raise UnreadableImage("This file is not a JPEG, PNG or WebP image.") from error
    if min(image.size) < 80:
        raise UnreadableImage("This image is too small to read.")
    image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    image.save(out, "JPEG", quality=88)
    return out.getvalue()


@dataclass
class Word:
    """One recognized piece of text. Positions are in pixels after straightening."""

    text: str
    score: float
    x0: float
    x1: float
    y: float
    height: float
    #: left, top, right and bottom in the original picture.
    outline: tuple[float, float, float, float]

    @property
    def has_name(self) -> bool:
        return re.search(r"[A-Za-z]{3}", self.text) is not None


_lock = Lock()


@lru_cache
def _engine() -> Any:
    from rapidocr import RapidOCR

    return RapidOCR(params={"Global.log_level": "error"})


def recognize(image: np.ndarray) -> tuple[list[Word], tuple[int, int]]:
    with _lock:  # The engine keeps state between its steps.
        # Its guess at upside-down lines is wrong for small type, so it stays off.
        result = _engine()(image, use_cls=False)
    height, width = image.shape[:2]
    if result.boxes is None or not len(result):
        return [], (width, height)
    boxes = np.asarray(result.boxes, dtype=float)
    return straighten(boxes, list(result.txts), list(result.scores)), (width, height)


def straighten(boxes: np.ndarray, texts: list[str], scores: list[float]) -> list[Word]:
    """Turn the text level, using the slope of the widest boxes."""
    edges = boxes[:, 1] - boxes[:, 0]
    widths = np.hypot(edges[:, 0], edges[:, 1])
    wide = widths >= np.quantile(widths, 0.5)
    angle = float(np.median(np.arctan2(edges[wide, 1], edges[wide, 0])))
    cos, sin = math.cos(-angle), math.sin(-angle)
    words = []
    for box, text, score in zip(boxes, texts, scores, strict=True):
        x = box[:, 0] * cos - box[:, 1] * sin
        y = box[:, 0] * sin + box[:, 1] * cos
        words.append(
            Word(
                text=text.strip(),
                score=float(score),
                x0=float(x.min()),
                x1=float(x.max()),
                y=float(y.mean()),
                height=float((y[2] + y[3] - y[0] - y[1]) / 2),
                outline=(
                    float(box[:, 0].min()),
                    float(box[:, 1].min()),
                    float(box[:, 0].max()),
                    float(box[:, 1].max()),
                ),
            )
        )
    return [w for w in words if w.text]


def split_columns(words: list[Word], depth: int = 0) -> list[list[Word]]:
    """Find an empty strip with dish names on both sides of it."""
    if len(words) < 8 or depth == 2:
        return [words]
    left = min(w.x0 for w in words)
    right = max(w.x1 for w in words)
    best: tuple[float, float] | None = None
    for x in np.linspace(left, right, 120)[12:-12]:
        crossing = [w for w in words if w.x0 < x < w.x1]
        if len(crossing) > max(2, len(words) * 0.08):
            continue
        before = [w for w in words if w.x1 <= x]
        after = [w for w in words if w.x0 >= x]
        if any(len(side) < 4 or _named(side) < 0.4 for side in (before, after)):
            continue
        # Words just right of a real column gap are names. Right of a price gap they are prices.
        edge = min(w.x0 for w in after)
        if _named([w for w in after if w.x0 < edge + 0.1 * (right - left)]) < 0.6:
            continue
        gap = edge - max(w.x1 for w in before)
        if best is None or gap > best[0]:
            best = (gap, float(x))
    if best is None:
        return [words]
    x = best[1]
    before = [w for w in words if (w.x0 + w.x1) / 2 < x or w.x0 < x < w.x1]
    after = [w for w in words if w not in before]
    return [*split_columns(before, depth + 1), *split_columns(after, depth + 1)]


def _named(words: list[Word]) -> float:
    return sum(w.has_name for w in words) / len(words)


def to_lines(words: list[Word], size: tuple[int, int]) -> list[SourceLine]:
    lines = []
    for column in split_columns(words):
        rows: list[list[Word]] = []
        for word in sorted(column, key=lambda w: w.y):
            row = next(
                (
                    r
                    for r in reversed(rows[-3:])
                    if abs(np.mean([w.y for w in r]) - word.y)
                    < 0.5 * min(word.height, min(w.height for w in r))
                ),
                None,
            )
            if row is None:
                rows.append([word])
            else:
                row.append(word)
        for row in rows:
            row.sort(key=lambda w: w.x0)
            x0 = min(w.outline[0] for w in row) / size[0]
            y0 = min(w.outline[1] for w in row) / size[1]
            x1 = max(w.outline[2] for w in row) / size[0]
            y1 = max(w.outline[3] for w in row) / size[1]
            box = tuple(round(max(0.0, min(1.0, v)), 4) for v in (x0, y0, x1 - x0, y1 - y0))
            lines.append(
                SourceLine("   ".join(w.text for w in row), min(w.score for w in row), box)
            )
    return lines


def certainty(words: list[Word]) -> float:
    """How well a page reads this way up, from 0 to 1."""
    long = [w.outline for w in words if len(w.text) >= 4]
    standing = [right - left < bottom - top for left, top, right, bottom in long]
    if sum(standing) > len(long) / 2:
        return 0.0  # Single strips were turned to read them, but the page lies on its side.
    letters = sum(len(w.text) for w in words)
    return sum(w.score * len(w.text) for w in words) / letters if letters else 0.0


def turn_back(box: Box, quarters: int) -> Box:
    """Where a box lies in the picture before it was turned counterclockwise."""
    left, top, width, height = box
    for _ in range(quarters):
        left, top, width, height = 1 - top - height, left, height, width
    return (round(left, 4), round(top, 4), width, height)


def read_photo(jpeg: bytes) -> list[SourceLine]:
    image = np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"))[:, :, ::-1]
    best: tuple[float, int, list[Word], tuple[int, int]] = (0.0, 0, [], (1, 1))
    for quarters in (0, 2, 1, 3):
        words, size = recognize(erase_leaders(np.rot90(image, quarters).copy()))
        score = certainty(words)
        if score > best[0]:
            best = (score, quarters, words, size)
        if score >= UPRIGHT_SCORE:
            break
    _, quarters, words, size = best
    if not words:
        return []
    return [
        line._replace(box=turn_back(line.box, quarters)) if line.box else line
        for line in to_lines(words, size)
    ]
