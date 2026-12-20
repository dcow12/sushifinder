"""Takes the dotted lines between names and prices out of a menu photo.

Text recognition reads "Hamachi ........ 8.00" as one long strip, most of it
dots, and then loses the price. Without the dots, the name and the price are two
short pieces of text that it reads well.
"""

from __future__ import annotations

import cv2
import numpy as np

#: A row needs this many dots to count. An ellipsis or a decimal point stays.
MIN_DOTS = 6
#: From this many on, a row may have gaps and broken dots.
LONG_ROW = 24
#: More specks than this is noise in the photo, not a menu.
MAX_SPECKS = 20_000


def erase_leaders(image: np.ndarray) -> np.ndarray:
    """Paint over evenly spaced rows of dots, dark on light or light on dark."""
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    dots = _Ink(255 - gray if _light_on_dark(gray) else gray).dots()
    if dots is None:
        return image
    around = cv2.dilate(dots, np.ones((5, 5), np.uint8))
    return cv2.inpaint(image, around, 3, cv2.INPAINT_TELEA)


def _light_on_dark(gray: np.ndarray) -> bool:
    """Around lettering there is more paper than ink, so the usual pixel there is paper."""
    edges = cv2.morphologyEx(gray, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 60
    near = gray[cv2.dilate(edges.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0]
    if not near.size:
        return False
    low, paper, high = np.percentile(near, (5, 50, 95))
    return bool(paper < (low + high) / 2)


class _Ink:
    """Everything darker than its surroundings, as separate blobs."""

    def __init__(self, gray: np.ndarray) -> None:
        height, width = gray.shape
        block = max(31, min(height, width) // 25 | 1)
        ink = cv2.adaptiveThreshold(
            gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, block, 12
        )
        self.count, self.labels, stats, centers = cv2.connectedComponentsWithStats(
            ink, connectivity=8
        )
        self.centers = centers[1:]  # The first one is the background.
        self.w, self.h, self.area = stats[1:, 2], stats[1:, 3], stats[1:, 4]
        letter = (self.h > 8) & (self.h < height // 8) & (self.w < width // 8) & (self.area > 30)
        self.letters = int(letter.sum())
        #: The height of a letter. Larger blobs count for more, or big dots would decide it.
        self.size = _middle(self.h[letter], self.area[letter])

    def dots(self) -> np.ndarray | None:
        """A mask of the dotted lines, if there are any."""
        if self.letters < 20:
            return None
        w, h, area, centers = self.w, self.h, self.area, self.centers
        size = self.size
        dot, dash = (
            (h <= 0.42 * size) & (w <= 0.5 * size),
            (h <= 0.25 * size) & (w <= 1.2 * size),
        )
        specks = np.flatnonzero((dot | dash) & (area >= 0.012 * size**2))
        if not MIN_DOTS <= len(specks) <= MAX_SPECKS:
            return None
        specks = specks[np.argsort(centers[specks, 0], kind="stable")]
        x, y = centers[specks, 0], centers[specks, 1]
        text = np.concatenate(([False], ~(dot | dash)))[self.labels]
        following = _next_on_the_row(x, y, size, text)

        is_dot = np.zeros(self.count, np.uint8)
        seen = np.zeros(len(specks), bool)
        for first in range(len(specks)):
            row = [first]
            while not seen[row[-1]] and following[row[-1]] >= 0:
                seen[row[-1]] = True
                row.append(following[row[-1]])
            if len(row) < MIN_DOTS:
                continue
            # Wood grain and the holes in small letters line up too, but never this evenly.
            most = 0.8 if len(row) < LONG_ROW else 0.5
            gaps, areas = np.diff(x[row]), area[specks[row]]
            if _even(gaps, 0.25, 1) >= most and _even(areas, 0.6, 3) >= most:
                is_dot[specks[row] + 1] = 255
        return is_dot[self.labels] if is_dot.any() else None


def _middle(values: np.ndarray, weights: np.ndarray) -> float:
    order = np.argsort(values)
    total = np.cumsum(weights[order])
    return float(values[order][np.searchsorted(total, total[-1] / 2)]) if len(values) else 0.0


def _even(values: np.ndarray, spread: float, pixels: float) -> float:
    """The share of values close to the middle one, give or take a few pixels."""
    middle = np.median(values)
    return float(np.mean(np.abs(values - middle) <= max(spread * middle, pixels)))


def _next_on_the_row(x: np.ndarray, y: np.ndarray, size: float, text: np.ndarray) -> np.ndarray:
    """For each speck, the nearest one to its right at the same height, or -1.

    Text in between ends the row. Otherwise the dots before "8.50" would take its point along.
    """
    following = np.full(len(x), -1)
    reach = np.searchsorted(x, x + 2 * size, side="right")
    for at in range(len(x)):
        near = np.arange(at + 1, reach[at])
        near = near[(np.abs(y[near] - y[at]) <= 0.16 * size) & (x[near] > x[at] + 1)]
        if len(near):
            top, bottom = int(max(0, y[at] - 0.6 * size)), int(y[at] + 0.6 * size)
            if not text[top:bottom, int(x[at]) : int(x[near[0]])].any():
                following[at] = near[0]
    return following
