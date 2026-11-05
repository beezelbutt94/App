"""Bounded, provider-neutral promotion cache/cascade for *already captured* retailer cards.

IMPORTANT: This does not scrape source pages. It must run only after an independent,
robots/terms-compliant, deterministic extractor captured each complete card.
The cache contains parse SHAPES, not authoritative current shop prices. Every
observation must still be staged with evidence/validity and approved separately.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

from .promotion_hash import FlyerItem, text_digest

log = logging.getLogger(__name__)
FAST_BATCH = 20
MAX_CARDS = 500
MAX_PREMIUM_ATTEMPTS = 25  # hard per-run escalation ceiling
DIGEST_RE = re.compile(r"^[a-f0-9]{64}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

# Inject these boundaries from a least-privilege worker. No network, secrets,
# product writes, or paid model calls happen within this module.
CacheRead = Callable[[list[str]], Mapping[str, dict]]
CacheWrite = Callable[[dict[str, tuple[FlyerItem, dict]]], None]
Model = Callable[[list[tuple[str, FlyerItem]]], list[dict]]
ManualReview = Callable[[str, FlyerItem, str], None]


def _money(value: object) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    if not amount.is_finite() or not Decimal("0.05") <= amount <= Decimal(500):
        return None
    if amount != amount.quantize(Decimal("0.01")):
        return None
    return amount.quantize(Decimal("0.01"))


def _date(value: object) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not DATE_RE.fullmatch(value):
        raise ValueError("invalid promotion date")
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError("invalid calendar date") from exc
    return value


def validate_shape(item: object) -> dict:
    """Business checks AFTER model/schema checks. Do not silently repair model numbers."""
    if not isinstance(item, dict):
        raise TypeError("not an object")
    name = item.get("product_name")
    brand = item.get("brand")
    unit = item.get("unit")
    quantity = item.get("quantity")
    if not isinstance(name, str) or not 2 <= len(name.strip()) <= 220:
        raise ValueError("invalid product name")
    if not isinstance(brand, str) or len(brand) > 120:
        raise ValueError("invalid brand")
    if unit not in ("g", "ml", "kg", "l", "piece"):
        raise ValueError("invalid unit")
    if isinstance(quantity, bool) or not isinstance(quantity, (int, float)) or not 0 < quantity <= 5000:
        raise ValueError("invalid pack quantity")
    discounted = _money(item.get("discounted_price_eur"))
    regular = _money(item.get("original_price_eur"))
    if discounted is None:
        raise ValueError("missing or invalid discount price")
    if regular is not None and discounted > regular:
        raise ValueError("discount price exceeds regular price")
    if item.get("original_price_eur") is not None and regular is None:
        raise ValueError("invalid regular price")
    valid_from = _date(item.get("valid_from"))
    valid_to = _date(item.get("valid_to"))
    if valid_from and valid_to and valid_from > valid_to:
        raise ValueError("reversed promotion dates")
    if item.get("currency") != "EUR":
        raise ValueError("no verified euro conversion")
    category = item.get("aisle_category")
    if category not in ("produce", "bakery", "meat", "fish", "dairy", "eggs",
                        "frozen", "dry_goods", "pantry", "other"):
        raise ValueError("invalid category")
    # Cross-contamination and verified allergen claims are always outside this model.
    return {
        "brand": brand.strip(),
        "product_name": name.strip(),
        "unit": unit,
        "quantity": quantity,
        "discounted_price_eur": str(discounted),
        "original_price_eur": str(regular) if regular is not None else None,
        "currency": "EUR",
        "valid_from": valid_from,
        "valid_to": valid_to,
        "aisle_category": category,
        "allergen_evidence_status": "unverified",
    }


@dataclass(frozen=True)
class Outcome:
    source_cards: int
    unique_cards: int
    cache_hits: int
    cheap_batches: int
    premium_attempts: int
    parsed_new: int
    manual_review: int
    observations: dict[str, dict]

    @property
    def hit_rate(self) -> float:
        return self.cache_hits / self.unique_cards if self.unique_cards else 0.0


def process_cards(
    cards: list[FlyerItem],
    *,
    lookup: CacheRead,
    save: CacheWrite,
    cheap: Model,
    premium: Model,
    review: ManualReview,
) -> Outcome:
    """Read known hashes FIRST. Cheap batches ≤20; premium only for failed records.

    A cheap batch failure still tries each member individually on premium; a
    successful cheap record is never escalated because another row was malformed.
    Every processed row is attributed to its original chain+URL+digest.
    """
    if len(cards) > MAX_CARDS:
        raise ValueError("too many cards in a single run")
    unique: dict[str, FlyerItem] = {}
    for item in cards:
        digest = text_digest(retailer=item.retailer, source_url=item.url, language=item.language, raw=item.text)
        unique.setdefault(digest, item)
    keys = list(unique)
    cached: dict[str, dict] = {}
    # Avoid unbounded SQL IN queries, and ignore unexpected server responses.
    for start in range(0, len(keys), 200):
        wanted = keys[start:start + 200]
        found = lookup(wanted)
        for digest in wanted:
            if digest in found:
                try:
                    cached[digest] = validate_shape(found[digest])
                except (ValueError, TypeError):
                    log.warning("Invalid cached parse shape for digest %s; reparsing", digest[:12])
    pending = [(digest, unique[digest]) for digest in keys if digest not in cached]
    parsed: dict[str, dict] = {}
    failed: dict[str, str] = {}
    cheap_batches = 0
    premium_attempts = 0
    for start in range(0, len(pending), FAST_BATCH):
        batch = pending[start:start + FAST_BATCH]
        cheap_batches += 1
        try:
            responses = cheap(batch)
            if not isinstance(responses, list):
                raise TypeError("cheap model must return a list")
            # Schema must echo the exact cache key to prevent row-order contamination.
            lookup_rows: dict[str, dict] = {}
            repeated: set[str] = set()
            for response in responses:
                if not isinstance(response, dict) or not DIGEST_RE.fullmatch(str(response.get("digest", ""))):
                    continue
                digest = response["digest"]
                if digest in lookup_rows:
                    repeated.add(digest)
                elif digest not in repeated:
                    lookup_rows[digest] = response
            # Even three or more conflicting copies of a digest must not
            # restore a seemingly valid response after a duplicate was found.
            for digest in repeated:
                lookup_rows[digest] = {}
            for digest, item in batch:
                try:
                    if digest not in lookup_rows:
                        raise ValueError("missing cheap output")
                    parsed[digest] = validate_shape(lookup_rows[digest])
                except (ValueError, TypeError) as exc:
                    failed[digest] = str(exc)
        except Exception as exc:  # noqa: BLE001 - untrusted provider errors fail closed
            for digest, _ in batch:
                failed[digest] = "cheap model failed: " + type(exc).__name__
    for digest, item in pending:
        if digest not in failed:
            continue
        if premium_attempts >= MAX_PREMIUM_ATTEMPTS:
            review(digest, item, "premium_attempt_budget_exhausted")
            continue
        premium_attempts += 1
        try:
            responses = premium([(digest, item)])
            if not isinstance(responses, list) or len(responses) != 1 or not isinstance(responses[0], dict):
                raise ValueError("invalid premium response shape")
            if responses[0].get("digest") != digest:
                raise ValueError("premium digest mismatch")
            parsed[digest] = validate_shape(responses[0])
            failed.pop(digest, None)
        except Exception as exc:  # noqa: BLE001 - failed provider never publishes
            # No raw product, price or allergen is promoted after a failed premium parse.
            review(digest, item, str(exc)[:500])
    if parsed:
        save({digest: (unique[digest], shape) for digest, shape in parsed.items()})
    # Hit rows are memoized structure, not fresh price or source validity.
    observations = {**cached, **parsed}
    return Outcome(
        source_cards=len(cards), unique_cards=len(keys), cache_hits=len(cached),
        cheap_batches=cheap_batches, premium_attempts=premium_attempts,
        parsed_new=len(parsed), manual_review=len(failed), observations=observations,
    )
