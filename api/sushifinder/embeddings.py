"""Sentence embeddings on the CPU through ONNX Runtime.

The model is a quantized MiniLM or BGE export of about 30 MB, so there is no
PyTorch. Anything with the same two methods can stand in for it.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal, Protocol

import numpy as np
from numpy.typing import NDArray

Vector = NDArray[np.float32]


class ModelMissing(RuntimeError):
    """The model files have not been downloaded."""


class Embedder(Protocol):
    name: str
    dim: int

    def embed(self, texts: list[str]) -> Vector:
        """One unit-length row per text."""
        ...

    def embed_query(self, text: str) -> Vector:
        """One unit-length vector for a search query."""
        ...


class OnnxEmbedder:
    def __init__(
        self,
        folder: Path,
        name: str,
        pooling: Literal["mean", "cls"] = "mean",
        query_prefix: str = "",
        max_tokens: int = 128,
    ) -> None:
        model_file, tokenizer_file = folder / "model.onnx", folder / "tokenizer.json"
        if not model_file.is_file() or not tokenizer_file.is_file():
            raise ModelMissing(f"No model in {folder}. Run: python -m sushifinder.fetch_model")
        import onnxruntime as ort
        from tokenizers import Tokenizer

        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self._session = ort.InferenceSession(
            str(model_file), options, providers=["CPUExecutionProvider"]
        )
        self._inputs = {i.name for i in self._session.get_inputs()}
        self._tokenizer = Tokenizer.from_file(str(tokenizer_file))
        self._tokenizer.enable_truncation(max_tokens)
        self._tokenizer.enable_padding()
        self._pooling = pooling
        self._prefix = query_prefix
        self.name = name
        self.dim = int(self._session.get_outputs()[0].shape[-1])
        self._cached_query = lru_cache(maxsize=512)(self._embed_query)

    def embed(self, texts: list[str]) -> Vector:
        if not texts:
            return np.zeros((0, self.dim), dtype=np.float32)
        # The quantized model takes its number ranges from the whole batch, so texts that
        # share one move each other's vectors. Alone, a text always gives the same one.
        return np.concatenate([self._embed(text) for text in texts])

    def _embed(self, text: str) -> Vector:
        batch = [self._tokenizer.encode(text)]
        mask = np.array([e.attention_mask for e in batch], dtype=np.int64)
        feed = {
            "input_ids": np.array([e.ids for e in batch], dtype=np.int64),
            "attention_mask": mask,
            "token_type_ids": np.zeros_like(mask),
        }
        hidden = self._session.run(None, {k: v for k, v in feed.items() if k in self._inputs})[0]
        if self._pooling == "cls":
            pooled = hidden[:, 0]
        else:
            weights = mask[..., None].astype(np.float32)
            pooled = (hidden * weights).sum(axis=1) / weights.sum(axis=1)
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        return (pooled / np.maximum(norms, 1e-9)).astype(np.float32)

    def embed_query(self, text: str) -> Vector:
        return self._cached_query(text)

    def _embed_query(self, text: str) -> Vector:
        return self.embed([self._prefix + text])[0]
