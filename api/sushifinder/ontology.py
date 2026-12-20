"""The craving map: cuts, their names and how they relate."""

from __future__ import annotations

import json
from pathlib import Path

from .schemas import AbsentName, Cut, CutGroup


class Ontology:
    def __init__(
        self,
        cuts: list[Cut],
        groups: list[CutGroup],
        absent: list[AbsentName] | None = None,
        japanese: dict[str, str] | None = None,
    ) -> None:
        self.cuts = cuts
        self.groups = groups
        #: Names people ask for that no sample menu lists.
        self.absent = absent or []
        #: Names in Japanese script and how they are read, longest first.
        self.japanese = japanese or {}
        self.by_id = {cut.id: cut for cut in cuts}

    @classmethod
    def load(cls, data_dir: Path) -> Ontology:
        raw = json.loads((data_dir / "ontology.json").read_text(encoding="utf-8"))
        return cls(
            [Cut.model_validate(c) for c in raw["cuts"]],
            [CutGroup.model_validate(g) for g in raw["groups"]],
            [AbsentName.model_validate(a) for a in raw["absent"]],
            raw["japanese"],
        )

    def describe(self, cut: Cut) -> str:
        """The text that stands for a cut in vector search."""
        return (
            f"{cut.label}. {cut.note}. {cut.look}. {cut.species}, {cut.preparation}. "
            f"Texture: {', '.join(cut.texture)}. Flavor: {', '.join(cut.flavor)}."
        )
