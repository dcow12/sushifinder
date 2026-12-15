"""The craving map: cuts, their names and how they relate."""

from __future__ import annotations

import json
from pathlib import Path

from .schemas import Cut, CutGroup


class Ontology:
    def __init__(self, cuts: list[Cut], groups: list[CutGroup]) -> None:
        self.cuts = cuts
        self.groups = groups
        self.by_id = {cut.id: cut for cut in cuts}

    @classmethod
    def load(cls, data_dir: Path) -> Ontology:
        raw = json.loads((data_dir / "ontology.json").read_text(encoding="utf-8"))
        return cls(
            [Cut.model_validate(c) for c in raw["cuts"]],
            [CutGroup.model_validate(g) for g in raw["groups"]],
        )

    def describe(self, cut: Cut) -> str:
        """The text that stands for a cut in vector search."""
        return (
            f"{cut.label}. {cut.note}. {cut.look}. {cut.species}, {cut.preparation}. "
            f"Texture: {', '.join(cut.texture)}. Flavor: {', '.join(cut.flavor)}."
        )
