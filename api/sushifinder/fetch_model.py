"""Download the embedding model, pinned to one revision and checked by hash.

python -m sushifinder.fetch_model
"""

from __future__ import annotations

import hashlib
import shutil
import sys
import urllib.request
from pathlib import Path

from .config import get_settings
from .tls import trusted_context

REPO = "Xenova/gte-small"
REVISION = "5927d1727bb12db490052a1b33265ad78058de08"
FILES = {
    "onnx/model_quantized.onnx": (
        "model.onnx",
        "18dec105109b6004369799ca4761fb8fb413c64172c02147bcfac186b5c5f6cb",
    ),
    "tokenizer.json": (
        "tokenizer.json",
        "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
    ),
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while chunk := file.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def fetch(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for source, (name, expected) in FILES.items():
        target = folder / name
        if target.is_file() and sha256(target) == expected:
            print(f"{name}: already here")
            continue
        url = f"https://huggingface.co/{REPO}/resolve/{REVISION}/{source}"
        partial = target.with_suffix(".part")
        with (
            urllib.request.urlopen(url, timeout=60, context=trusted_context()) as response,
            partial.open("wb") as file,
        ):
            shutil.copyfileobj(response, file)
        if sha256(partial) != expected:
            partial.unlink()
            sys.exit(f"{name}: the download does not match the expected hash")
        partial.replace(target)
        print(f"{name}: downloaded")


if __name__ == "__main__":
    fetch(get_settings().model_dir)
