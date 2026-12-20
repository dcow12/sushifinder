"""Menu photos: local text recognition, then rows and columns put back in order."""

from __future__ import annotations

import io
import re
from collections.abc import Callable
from dataclasses import dataclass, replace
from functools import lru_cache
from threading import Lock
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from .draft import SourceLine
from .leaders import erase_leaders

MAX_SIDE = 2200
MAX_PIXELS = 50_000_000
FORMATS = ("JPEG", "PNG", "WEBP")
#: How many of the longest strips of text decide which way up a photo is.
STRIPS = 8
#: How much better those strips must read upside down before the page is turned.
CLEARLY_BETTER = 0.1
#: The most that the slope of a line may change from the middle of a photo to its edge.
CHANGE_MOST = 0.1
#: At least this many of the longest lines decide the slope of a page.
LONG_LINES = 8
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
    #: How far its line goes down for every pixel to the right.
    slope: float

    @property
    def has_name(self) -> bool:
        # "21.95 per person" is a price.
        text = re.sub(r"\d\W*(?:(?:per|a|for)\b\W*)?(?:person|adult|piece|order)\b", "", self.text)
        return re.search(r"[A-Za-z]{3}", text) is not None


_lock = Lock()


@lru_cache
def _engine() -> Any:
    from rapidocr import RapidOCR

    return RapidOCR(params={"Global.log_level": "error"})


def _run(image: np.ndarray, *, find: bool = True, read: bool = True) -> Any:
    with _lock:  # The engine keeps its settings between calls, so each call gives all three.
        # Its guess at upside-down lines is wrong for small type, so it stays off.
        return _engine()(image, use_det=find, use_cls=False, use_rec=read)


def recognize(image: np.ndarray) -> tuple[list[Word], tuple[int, int]]:
    result = _run(image)
    height, width = image.shape[:2]
    if result.boxes is None or not len(result):
        return [], (width, height)
    boxes = np.asarray(result.boxes, dtype=float)
    level, slopes = level_out(image, boxes)
    words = to_words(boxes, level, slopes, list(result.txts), list(result.scores))
    return words, (width, height)


def level_out(image: np.ndarray, boxes: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """How high the corners of the boxes would be on a flat, square page, and the slope of each.

    Lines that are parallel on paper all point at one spot in a photo. So one slope in the
    middle of the page, and how it changes further down, describe every line.
    """
    middle = np.array([image.shape[1] / 2, image.shape[0] / 2])
    boxes = boxes - middle
    edges = (boxes[:, 1] - boxes[:, 0] + boxes[:, 2] - boxes[:, 3]) / 2
    flat = edges[:, 0] > np.abs(edges[:, 1])
    if not flat.any():
        return boxes[:, :, 1], np.zeros(len(boxes))
    boxes_x, boxes_y = boxes.mean(axis=1).T

    # The boxes come from a coarse grid, where a slight slope is lost, so the letters decide: at
    # the right slope a line has its ink on the fewest rows. A tall first letter makes a short
    # word look slanted, so only the longest lines have a say.
    rank = np.flatnonzero(flat)[np.argsort(-edges[flat, 0])]
    long = rank[: max(LONG_LINES, len(rank) // 4)]
    tries = np.median(edges[long, 1] / edges[long, 0]) + np.linspace(-0.1, 0.1, 81)
    gray = cv2.GaussianBlur(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY), (3, 3), 0)
    votes = np.array([_sharpness(gray, boxes[at] + middle, tries) for at in long])
    x, y, lines = boxes_x[long], boxes_y[long], np.arange(len(long))

    def sharp(slope: np.ndarray, change: np.ndarray) -> np.ndarray:
        at = (slope + change * y) / np.maximum(1 + change * x, 0.2)
        spot = ((at - tries[0]) / (tries[1] - tries[0])).clip(0, len(tries) - 1.001)
        left, share = spot.astype(int), spot % 1
        return votes[lines, left] * (1 - share) + votes[lines, left + 1] * share

    start = (float(np.median(tries)), 0.0)
    reach = (0.1, CHANGE_MOST / middle[1])
    slope, change = _best(sharp, start, reach)

    # Then the last pixels: a name and its price stand at one height.
    height = float(np.median(np.linalg.norm(boxes[:, 3] - boxes[:, 0], axis=1)))
    level = (boxes_y - slope * boxes_x) / np.maximum(1 + change * boxes_x, 0.2)
    ends, starts = boxes[:, :, 0].max(axis=1), boxes[:, :, 0].min(axis=1)
    one, other = np.nonzero(
        (ends[:, None] < starts) & (np.abs(level[:, None] - level) < 0.8 * height)
    )
    if len(one) >= 3:

        def lined_up(slope: np.ndarray, change: np.ndarray) -> np.ndarray:
            level = (boxes_y - slope * boxes_x) / np.maximum(1 + change * boxes_x, 0.2)
            return np.exp(-(((level[..., one] - level[..., other]) / (0.15 * height)) ** 2))

        reach = (0.3 * height / middle[0], 0.3 * height / middle[0] / middle[1])
        slope, change = _best(lined_up, (slope, change), reach)
    across = boxes[:, :, 0]
    level = (boxes[:, :, 1] - slope * across) / np.maximum(1 + change * across, 0.2)
    return level, slope + change * level.mean(axis=1)


def _best(
    score: Callable[[np.ndarray, np.ndarray], np.ndarray],
    start: tuple[float, float],
    reach: tuple[float, float],
) -> tuple[float, float]:
    """The slope and change with the highest score: everywhere first, then closer by."""
    (slope, change), (wide, deep) = start, reach
    for _ in range(3):
        slopes = slope + np.linspace(-wide, wide, 41)
        changes = change + np.linspace(-deep, deep, 33)
        found = score(slopes[:, None, None], changes[None, :, None]).sum(axis=2)
        # Of equal answers, take the middle one.
        best = np.argwhere(found >= found.max() - 1e-9).mean(axis=0).round().astype(int)
        slope, change = float(slopes[best[0]]), float(changes[best[1]])
        wide, deep = wide / 8, deep / 8
    return slope, change


def _sharpness(gray: np.ndarray, box: np.ndarray, tries: np.ndarray) -> np.ndarray:
    """How well the letters of one line share their edges at each slope, times its length."""
    (x0, y0), (x1, y1) = box.min(axis=0).clip(0).astype(int), box.max(axis=0).astype(int) + 1
    part = gray[y0:y1, x0:x1].astype(float)
    contrast = np.abs(part - np.median(part))  # Paper fills more of a box than ink does.
    down, across = np.nonzero(contrast > np.quantile(contrast, 0.98) / 2)
    rows = np.rint(down - tries[:, None] * (across - part.shape[1] / 2)).astype(int)
    rows -= rows.min()
    sharp = np.array([float((np.bincount(row) ** 2.0).sum()) for row in rows])
    return (sharp / sharp.mean() - 1) * part.shape[1]


def tidy(text: str) -> str:
    """Undo what reading a photo does to text: lost spaces, and zeros read as the letter o."""
    text = re.sub(r"(?<=\d)[oO]+(?=[\doO]*\b)", lambda m: "0" * len(m[0]), text)
    text = re.sub(r"(?<=[a-z]{2})(?=[A-Z][a-z])|(?<=[A-Za-z]{3})(?=\$?\d)", " ", text)
    text = re.sub(r"(?<=\d)( ?)pes\b", r"\1pcs", text)
    return re.sub(r"\b(A5(?=[a-z])|AYCE(?=[A-Z]{3}))", r"\1 ", text)


def to_words(
    boxes: np.ndarray,
    level: np.ndarray,
    slopes: np.ndarray,
    texts: list[str],
    scores: list[float],
) -> list[Word]:
    words = []
    for box, y, slope, text, score in zip(boxes, level, slopes, texts, scores, strict=True):
        x = box[:, 0]
        words.append(
            Word(
                text=tidy(text.strip()),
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
                slope=float(slope),
            )
        )
    return [w for w in words if w.text]


def find_columns(words: list[Word]) -> list[list[Word]]:
    """The columns of a menu. In a photo taken at an angle, the gap between them leans."""
    for lean in (0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2):
        upright = [replace(w, x0=w.x0 - lean * w.y, x1=w.x1 - lean * w.y) for w in words]
        columns = split_columns(upright)
        if len(columns) > 1:
            return columns
    return [words]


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
    for column in find_columns(words):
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
            drop = float(np.mean([w.slope for w in row])) * (x1 - x0) * size[0] / size[1]
            text = "   ".join(w.text for w in row)
            lines.append(SourceLine(text, min(w.score for w in row), box, round(drop, 4)))
    return lines


def quarters_to_upright(image: np.ndarray) -> int:
    """How many quarter turns counterclockwise put the text the right way up."""
    boxes = _run(image, read=False).boxes
    if boxes is None or not len(boxes):
        return 0
    corners = np.asarray(boxes, dtype=float)
    low, high = corners.min(axis=1).clip(0).astype(int), corners.max(axis=1).astype(int) + 1
    width, height = (high - low).T
    quarters = int(np.sum(height > width) > len(boxes) / 2)
    as_is, flipped = 0.0, 0.0
    for at in np.argsort(-np.maximum(width, height))[:STRIPS]:
        strip = image[low[at, 1] : high[at, 1], low[at, 0] : high[at, 0]]
        as_is += _legibility(np.rot90(strip, quarters))
        flipped += _legibility(np.rot90(strip, quarters + 2))
    margin = 0 if quarters else CLEARLY_BETTER * min(STRIPS, len(boxes))
    return quarters + 2 if flipped > as_is + margin else quarters


def _legibility(strip: np.ndarray) -> float:
    scores = _run(np.ascontiguousarray(strip), find=False).scores
    return float(scores[0]) if scores else 0.0


def turn_upright(jpeg: bytes) -> bytes:
    """The same photo with its text the right way up. Not every photo says how it was held."""
    picture = Image.open(io.BytesIO(jpeg)).convert("RGB")
    quarters = quarters_to_upright(np.asarray(picture)[:, :, ::-1])
    if quarters == 0:
        return jpeg
    out = io.BytesIO()
    picture.rotate(90 * quarters, expand=True).save(out, "JPEG", quality=92)
    return out.getvalue()


def read_photo(jpeg: bytes) -> list[SourceLine]:
    """The lines of a photo that is the right way up."""
    image = np.asarray(Image.open(io.BytesIO(jpeg)).convert("RGB"))[:, :, ::-1].copy()
    words, size = recognize(erase_leaders(image))
    return to_lines(words, size) if words else []
