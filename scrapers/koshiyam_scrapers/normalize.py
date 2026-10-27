"""Deterministic normalisation of raw supermarket product names.

"Pork Minced Meat 1kg" at METRO and "Mince Pork 1000g" at BILLA must both end up as
`pork_mince`, 1.0 kg, so the planner can compare price per kilogram. Pack sizes are
parsed here with rules; names the rules cannot map are queued for the AI data
structurer (backend `/api/cron/normalize`).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation

_NUM = r"(\d+(?:[.,]\d+)?)"

# (regex, base unit, multiplier into the base unit)
_SIZE_PATTERNS: list[tuple[re.Pattern[str], str, float]] = [
    (re.compile(rf"{_NUM}\s*(?:x|х|\*)\s*{_NUM}\s*(?:г|гр|g|gr)\b", re.IGNORECASE), "kg_multi", 0.001),
    (re.compile(rf"{_NUM}\s*(?:x|х|\*)\s*{_NUM}\s*(?:мл|ml)\b", re.IGNORECASE), "l_multi", 0.001),
    (re.compile(rf"{_NUM}\s*(?:x|х|\*)\s*{_NUM}\s*(?:кг|kg)", re.IGNORECASE), "kg_multi", 1.0),
    (re.compile(rf"{_NUM}\s*(?:x|х|\*)\s*{_NUM}\s*(?:л|l)(?![a-zа-я])", re.IGNORECASE), "l_multi", 1.0),
    (re.compile(rf"{_NUM}\s*(?:кг|kg|килограм)", re.IGNORECASE), "kg", 1.0),
    (re.compile(rf"{_NUM}\s*(?:г|гр|g|gr|грама)(?![a-zа-я])", re.IGNORECASE), "kg", 0.001),
    (re.compile(rf"{_NUM}\s*(?:л|l|литра|литър)(?![a-zа-я])", re.IGNORECASE), "l", 1.0),
    (re.compile(rf"{_NUM}\s*(?:мл|ml)(?![a-zа-я])", re.IGNORECASE), "l", 0.001),
    (re.compile(rf"{_NUM}\s*(?:бр|броя|бройки|pcs|pc)\b\.?", re.IGNORECASE), "pc", 1.0),
]
_APPROX_WEIGHT = re.compile(rf"(?:около|ок\.|~|прибл\.?|approx\.?)\s*{_NUM}\s*(кг|kg|л|l)(?![a-zа-я])", re.IGNORECASE)
# "до 5 кг на покупка" is a purchase limit, not a pack size.
_PURCHASE_LIMIT = re.compile(r"(?:до|макс\.?|максимум)\s*\d+(?:[.,]\d+)?\s*(?:кг|бр|л)\.?\s*(?:на\s+(?:покупка|клиент|касова бележка))?", re.IGNORECASE)
_PER_KG = re.compile(r"(?:на|за|/|\bper\b)\s*(?:1\s*)?(?:кг|kg)\b|\bкг\.?$|^кг\.?$", re.IGNORECASE)
_PER_L = re.compile(r"(?:на|за|/|\bper\b)\s*(?:1\s*)?(?:л|l|литър)\b", re.IGNORECASE)
_PER_PC = re.compile(r"(?:на|за|/)\s*(?:1\s*)?(?:бр|брой)\b|^бр\.?$", re.IGNORECASE)


def _to_float(raw: str) -> float:
    return float(raw.replace(",", "."))


@dataclass(frozen=True)
class PackSize:
    quantity: float  # in base units
    unit: str  # kg | l | pc


def parse_pack_size(name: str, unit_hint: str | None = None) -> PackSize | None:
    """Return the pack size of a product in base units, or None if it cannot be determined.

    `unit_hint` is a retailer-provided unit label such as "кг" or "бр." (Kaufland tiles).
    """
    text = _PURCHASE_LIMIT.sub(" ", " ".join(name.split()))
    # "около 2кг", "ок.1,4 кг", "~10КГ": a variable-weight item. Bulgarian shelf prices for weighed
    # goods are per kg/l, so the listed price is taken as the price of ONE base unit. If a retailer
    # actually meant the whole pack, this over- rather than under-estimates the cost (budget-safe).
    approx = _APPROX_WEIGHT.search(text)
    if approx:
        return PackSize(1.0, "l" if approx.group(1).lower() in ("л", "l") else "kg")
    for pattern, unit, mult in _SIZE_PATTERNS:
        m = pattern.search(text)
        if not m:
            continue
        if unit.endswith("_multi"):
            count, each = _to_float(m.group(1)), _to_float(m.group(2))
            qty = count * each * mult
            unit = unit.removesuffix("_multi")
        else:
            qty = _to_float(m.group(1)) * mult
        if qty > 0:
            return PackSize(round(qty, 4), unit)
    for candidate in (text, unit_hint or ""):
        if _PER_KG.search(candidate):
            return PackSize(1.0, "kg")
        if _PER_L.search(candidate):
            return PackSize(1.0, "l")
        if _PER_PC.search(candidate):
            return PackSize(1.0, "pc")
    return None


# --- Quality ------------------------------------------------------------------------------

# Bulgarian labelling rules require imitation dairy and mechanically separated meat to be
# declared on the pack, so these markers are reliable signals of a low-quality product.
_STRONG_LOW_QUALITY: list[tuple[str, str]] = [
    ("имитиращ", "imitation product"),
    ("растителни мазнини", "contains vegetable fats instead of milk fat"),
    ("растителна мазнина", "contains vegetable fats instead of milk fat"),
    ("сирене продукт", "cheese-like product"),
    ("млечен продукт", "dairy-like product"),
    ("мдм", "mechanically separated meat"),
    ("механично обезкостено", "mechanically separated meat"),
    ("аналог", "analogue product"),
]
_SOFT_PENALTIES: list[tuple[str, int, str]] = [
    ("палмов", 20, "palm oil"),
    ("соев протеин", 15, "soy protein filler"),
    ("нишесте", 10, "starch filler"),
    ("ароматизирано", 5, "flavoured"),
    ("икономичн", 5, "economy line"),
]


@dataclass(frozen=True)
class Quality:
    score: int  # 0-100
    is_low: bool
    reason: str | None


def assess_quality(name: str) -> Quality:
    lowered = name.lower()
    for marker, reason in _STRONG_LOW_QUALITY:
        if re.search(rf"(?<![а-яa-z]){re.escape(marker)}", lowered):
            return Quality(score=20, is_low=True, reason=reason)
    score, reasons = 100, []
    for marker, penalty, reason in _SOFT_PENALTIES:
        if marker in lowered:
            score -= penalty
            reasons.append(reason)
    return Quality(score=score, is_low=score < 60, reason=", ".join(reasons) or None)


# --- Prices -------------------------------------------------------------------------------

def parse_price(raw: str | None) -> Decimal | None:
    """Parse '2,79', '2.79 €', '0' or '' into a Decimal EUR amount (None for empty/zero)."""
    if raw is None:
        return None
    cleaned = re.sub(r"[^\d,.]", "", raw.strip())
    if not cleaned:
        return None
    if cleaned.count(",") == 1 and cleaned.count(".") == 0:
        cleaned = cleaned.replace(",", ".")
    elif cleaned.count(",") >= 1 and cleaned.count(".") == 1:
        cleaned = cleaned.replace(",", "")
    try:
        value = Decimal(cleaned).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except InvalidOperation:
        return None
    return value if value > 0 else None


def clean_name(name: str) -> str:
    return " ".join(name.replace(" ", " ").split()).strip(" ,;-")
