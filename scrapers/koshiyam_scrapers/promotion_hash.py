"""Content-addressed cache contract for *pre-extracted* public flyer strings.

This MUST run before a paid TinyFish/LLM parse. Do not confuse hashing the
TinyFish output after billing with skipping the billed run. A crawler must first
extract a stable, complete promotion text block with robots/terms respected.
Only cached *parsed structure* is reusable; current prices/dates must be
rechecked against source evidence and promotion validity on every observation.
"""
from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
import re

PARSER_VERSION = "promo-parse-v1"
MAX_TEXT_BYTES = 32_768
MAX_BATCH_ITEMS = 50


def canonical_text(raw: str) -> str:
    """Canonicalize whitespace only: never remove prices, dates, or units."""
    if not isinstance(raw, str):
        raise ValueError("raw text must be string")
    clean = re.sub(r"\\s+", " ", raw).strip()
    if not clean or len(clean.encode("utf-8")) > MAX_TEXT_BYTES:
        raise ValueError("invalid or oversized promotion text")
    return clean


def text_digest(*, retailer: str, source_url: str, language: str, raw: str,
                parser_version: str = PARSER_VERSION) -> str:
    """Deterministic key scoped by chain, URL, language, and parse schema."""
    if not re.fullmatch(r"[a-z][a-z0-9_-]{1,30}", retailer):
        raise ValueError("invalid retailer")
    if language not in ("bg", "en") or not source_url.startswith("https://"):
        raise ValueError("invalid language/source")
    value = json.dumps(
        [retailer, source_url, language, parser_version, canonical_text(raw)],
        ensure_ascii=False, separators=(",", ":"),
    )
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


@dataclass(frozen=True)
class FlyerItem:
    retailer: str
    url: str
    text: str
    language: str = "bg"


def unique_new_strings(items: list[FlyerItem], known_hashes: set[str]) -> tuple[list[FlyerItem], dict[str, int]]:
    """Return only uncached distinct strings; preserve index mapping for reuse.

    Caller must fetch known hashes in one batched DB query, then send only these
    unique new source strings to the parser in bounded batches.
    """
    if len(items) > 5_000:
        raise ValueError("too many candidate items")
    todo: list[FlyerItem] = []
    seen = set(known_hashes)
    mapping: dict[str, int] = {}
    for index, item in enumerate(items):
        digest = text_digest(retailer=item.retailer, source_url=item.url,
                             language=item.language, raw=item.text)
        if digest not in seen:
            seen.add(digest)
            todo.append(item)
        mapping[digest] = index
    return todo, mapping


def bounded_batches(items: list[FlyerItem]) -> list[list[FlyerItem]]:
    return [items[i:i + MAX_BATCH_ITEMS] for i in range(0, len(items), MAX_BATCH_ITEMS)]
