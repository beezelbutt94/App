"""The Railway image must run the package: a Python new enough for pyproject.toml and the image's own Playwright."""

from __future__ import annotations

import re
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Ubuntu release of each Playwright image flavour -> the python3 it ships.
IMAGE_PYTHON = {"focal": (3, 8), "jammy": (3, 10), "noble": (3, 12)}


def test_image_python_satisfies_requires_python() -> None:
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    image = re.search(r"^FROM mcr\.microsoft\.com/playwright/python:v([\d.]+)-(\w+)$", dockerfile, re.MULTILINE)
    assert image, "Dockerfile must build on a versioned Playwright Python image"
    minimum = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))["project"]["requires-python"]
    needed = tuple(int(x) for x in re.fullmatch(r">=(\d+)\.(\d+)", minimum).groups())
    assert IMAGE_PYTHON[image.group(2)] >= needed
    # The browsers in the image belong to one Playwright release: pip must install that release.
    assert f"'playwright=={image.group(1)}'" in dockerfile


def test_image_ingests_explicit_sources() -> None:
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    assert re.search(r"^ENV SCRAPER_SOURCES=\S+$", dockerfile, re.MULTILINE)
