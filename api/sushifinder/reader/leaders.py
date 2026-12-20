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
        #: The heights of the blobs that could be letters.
        self.letters = self.h[letter]

    def dots(self) -> np.ndarray | None:
        """A mask of the dotted lines, if there are any."""
        if len(self.letters) < 20:
            return None
        w, h, area, centers = self.w, self.h, self.area, self.centers
        size = float(np.median(self.letters))
        specks = np.flatnonzero((h <= 0.42 * size) & (w <= 0.5 * size) & (area >= 0.012 * size**2))
        if not MIN_DOTS <= len(specks) <= MAX_SPECKS:
            return None
        specks = specks[np.argsort(centers[specks, 0], kind="stable")]
        x, y = centers[specks, 0], centers[specks, 1]
        following = _next_on_the_row(x, y, size)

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
            if _even(np.diff(x[row]), 0.25, 1) and _even(area[specks[row]], 0.6, 3):
                is_dot[specks[row] + 1] = 255
        return is_dot[self.labels] if is_dot.any() else None


def _even(values: np.ndarray, spread: float, pixels: float) -> bool:
    """Whether nearly all values lie close to the middle one, give or take a few pixels."""
    middle = np.median(values)
    return bool(np.mean(np.abs(values - middle) <= max(spread * middle, pixels)) >= 0.8)


def _next_on_the_row(x: np.ndarray, y: np.ndarray, size: float) -> np.ndarray:
    """For each speck, the nearest one to its right at the same height, or -1."""
    following = np.full(len(x), -1)
    reach = np.searchsorted(x, x + 1.3 * size, side="right")
    for at in range(len(x)):
        near = np.arange(at + 1, reach[at])
        near = near[(np.abs(y[near] - y[at]) <= 0.16 * size) & (x[near] > x[at] + 1)]
        if len(near):
            following[at] = near[0]
    return following
