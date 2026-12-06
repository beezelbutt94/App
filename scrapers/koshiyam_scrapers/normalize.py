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
_PACK_CONTAINER = re.compile(r"\s+(?:в мрежа|в опаковка|кен|бутилка|PET|BIB)$", re.IGNORECASE)


def _to_float(raw: str) -> float:
    return float(raw.replace(",", "."))


@dataclass(frozen=True)
class PackSize:
    quantity: float  # in base units
    unit: str  # kg | l | pc
    # Sold by weight (counter, bulk, produce per kg): the price is per kg or l and any amount can be bought, so a
    # recipe needing 300 g pays for 300 g, not a whole kilo.
    loose: bool = False


# Counter and bulk goods: weighed for the customer.
_LOOSE_WORDS = re.compile(r"насип|свежата витрина|на тегло|на кантар|от витрината|деликатесна витрина", re.IGNORECASE)


def parse_pack_size(name: str, unit_hint: str | None = None) -> PackSize | None:
    """Return the pack size of a product in base units, or None if it cannot be determined.

    `unit_hint` is a retailer-provided unit label such as "кг" or "бр." (Kaufland tiles).
    """
    text = _PURCHASE_LIMIT.sub(" ", " ".join(name.split()))
    # Kaufland lists the actual pack in a separate field. A numeric hint must
    # describe exactly one pack: a range, purchase limit or bundle is ambiguous.
    hint = " ".join((unit_hint or "").lower().split()).rstrip(".")
    numeric_hint = bool(re.search(r"\d", hint))
    if numeric_hint:
        # A labelled reference price ("за 1 кг") still denotes loose goods.
        if _PER_KG.fullmatch(hint):
            return PackSize(1.0, "kg", loose=True)
        if _PER_L.fullmatch(hint):
            return PackSize(1.0, "l", loose=True)
        if _PER_PC.fullmatch(hint):
            return PackSize(1.0, "pc")
        text = _PACK_CONTAINER.sub("", hint).rstrip(".")
        text = re.sub(r"(?<=\d)\s*бр\.?\s*(?=[xх])", " ", text, flags=re.IGNORECASE)
    # "около 2кг", "ок.1,4 кг", "~10КГ": a variable-weight item. Bulgarian shelf prices for weighed
    # goods are per kg/l, so the listed price is taken as the price of ONE base unit. If a retailer
    # actually meant the whole pack, this over- rather than under-estimates the cost (budget-safe).
    approx = _APPROX_WEIGHT.search(text)
    if approx and not numeric_hint:
        # A variable-weight item priced per kg ("~10КГ КАРТОФИ", "около 2 кг"): the shopper takes what the week's
        # menu needs and pays the per-kg price for it, so it is bought by weight.
        return PackSize(1.0, "l" if approx.group(1).lower() in ("л", "l") else "kg", loose=True)
    # The retailer's price-unit hint takes precedence over weight in the title:
    # "10КГ КАРТОФИ" can describe a bulk batch, while a shelf tile marked "кг"
    # explicitly prices one kilogram. Never reinterpret a "бр." tile this way.
    if hint:
        if hint in ("кг", "kg"):
            return PackSize(1.0, "kg", loose=True)
        if hint in ("л", "l", "литър", "литра"):
            return PackSize(1.0, "l", loose=True)
    # "181/260,13kg" and "121/140, 2,5kg" combine an olive grade and
    # a bulk weight. A pack price or a per-kg price cannot be inferred.
    if re.search(r"\d+\s*/\s*\d+\s*,\s*\d+(?:[.,]\d+)?\s*(?:кг|kg)", text, re.IGNORECASE):
        return None
    for pattern, unit, mult in _SIZE_PATTERNS:
        m = pattern.fullmatch(text) if numeric_hint else pattern.search(text)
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
    if numeric_hint:
        return None
    for candidate in (text, unit_hint or ""):
        if _PER_KG.search(candidate):
            return PackSize(1.0, "kg", loose=True)
        if _PER_L.search(candidate):
            return PackSize(1.0, "l", loose=True)
        if _PER_PC.search(candidate):
            return PackSize(1.0, "pc")
    if _LOOSE_WORDS.search(text):
        return PackSize(1.0, "kg", loose=True)
    return None


# Quality grading lives in quality.py; re-exported for existing callers.
from .quality import Quality, assess_quality  # noqa: F401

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
