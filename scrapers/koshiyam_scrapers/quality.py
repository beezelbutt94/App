"""Quality heuristic: additives, processing markers and brand tiers -> a 0-100 score.

The score drives two decisions:
  * `is_low_quality` products are never used when an alternative exists (imitation dairy,
    vegetable-fat "cheese", mechanically separated meat, banned additives);
  * when the budget has room, the planner upgrades lines to higher-scoring products
    (backend `upgradeQuality`), e.g. БДС yoghurt instead of an economy-line one.

Retail price feeds rarely include ingredient lists, so the checks run on the product name and,
when a source provides it, the ingredient text. The AI Data Structurer adds brand knowledge for
names these rules cannot judge.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# Bulgarian labelling rules require these to be declared on the front of the pack.
STRONG_LOW_QUALITY: list[tuple[str, str]] = [
    ("имитиращ", "imitation product"),
    ("растителни мазнини", "vegetable fats instead of milk fat"),
    ("растителна мазнина", "vegetable fats instead of milk fat"),
    ("сирене продукт", "cheese-like product"),
    ("млечен продукт", "dairy-like product"),
    ("мдм", "mechanically separated meat"),
    ("механично обезкостено", "mechanically separated meat"),
    ("аналог", "analogue product"),
    ("хидрогенирани", "hydrogenated fats"),
    ("e171", "titanium dioxide (banned in the EU since 2022)"),
]

# E-number -> (penalty, reason). Penalties are deliberately moderate: these are legal additives,
# the score only steers choices between otherwise similar products.
ADDITIVES: dict[str, tuple[int, str]] = {
    "e249": (15, "nitrite preservative"), "e250": (15, "nitrite preservative"),
    "e251": (12, "nitrate preservative"), "e252": (12, "nitrate preservative"),
    "e102": (12, "azo colour"), "e104": (12, "azo colour"), "e110": (12, "azo colour"),
    "e122": (12, "azo colour"), "e124": (12, "azo colour"), "e129": (12, "azo colour"),
    "e150d": (5, "caramel colour IV"),
    "e211": (8, "benzoate preservative"),
    "e320": (12, "BHA antioxidant"), "e321": (12, "BHT antioxidant"),
    "e407": (6, "carrageenan"),
    "e450": (8, "phosphates (added water in meat)"), "e451": (8, "phosphates"), "e452": (8, "phosphates"),
    "e621": (8, "flavour enhancer (MSG)"),
    "e950": (8, "sweetener"), "e951": (10, "sweetener (aspartame)"), "e955": (8, "sweetener"),
    "e1422": (5, "modified starch"),
}

# Plain-language processing markers (names and ingredient text).
PROCESSING_MARKERS: list[tuple[str, int, str]] = [
    ("палмов", 15, "palm oil"),
    ("глюкозо-фруктозен", 12, "glucose-fructose syrup"),
    ("соев протеин", 12, "soy protein filler"),
    ("подобрител на вкуса", 8, "flavour enhancer"),
    ("с добавена вода", 10, "added water"),
    ("нишесте", 6, "starch filler"),
    ("ароматизирано", 5, "flavoured"),
    ("с аромат", 5, "flavoured"),
]

# Retailer economy lines (cheapest tier of own brands) and quality markers. Being an economy line
# is not "low quality" by itself; it only lowers the score so better products win when affordable.
ECONOMY_LINES: list[str] = ["aro", "clever", "икономичн", "economy", "s-budget", "eurospar budget"]
PREMIUM_MARKERS: list[tuple[str, int, str]] = [
    ("бдс", 15, "БДС (Bulgarian state standard)"),
    ("био", 12, "organic"),
    ("bio", 12, "organic"),
    ("deluxe", 10, "premium line"),
    ("k-bio", 12, "organic"),
    ("gourmet", 8, "premium line"),
    ("от собствената ферма", 8, "farm product"),
    ("свободно отглеждани", 8, "free range"),
    ("подово отглеждани", 4, "barn eggs"),
    ("extra virgin", 8, "extra virgin"),
    ("екстра върджин", 8, "extra virgin"),
]

BASE_SCORE = 70
LOW_QUALITY_THRESHOLD = 45

_E_NUMBER = re.compile(r"(?<![a-zа-я0-9])[eе]\s?-?(\d{3,4}[a-d]?)(?![0-9])", re.IGNORECASE)


@dataclass(frozen=True)
class Quality:
    score: int  # 0-100
    is_low: bool
    reason: str | None


def _word(marker: str, text: str) -> bool:
    return re.search(rf"(?<![а-яa-z]){re.escape(marker)}(?![а-яa-z])", text) is not None


def assess_quality(name: str, ingredients: str | None = None) -> Quality:
    text = f"{name} {ingredients or ''}".lower()
    for marker, reason in STRONG_LOW_QUALITY:
        if re.search(rf"(?<![а-яa-z]){re.escape(marker)}", text):
            return Quality(score=15, is_low=True, reason=reason)

    score, reasons = BASE_SCORE, []
    for code in {m.group(1).lower() for m in _E_NUMBER.finditer(text)}:
        penalty = ADDITIVES.get(f"e{code}")
        if penalty:
            score -= penalty[0]
            reasons.append(f"E{code.upper()}: {penalty[1]}")
    for marker, penalty, reason in PROCESSING_MARKERS:
        if marker in text:
            score -= penalty
            reasons.append(reason)
    if any(_word(line, text) for line in ECONOMY_LINES):
        score -= 10
        reasons.append("economy line")
    for marker, bonus, reason in PREMIUM_MARKERS:
        if _word(marker, text):
            score += bonus
            reasons.append(reason)
    score = max(0, min(100, score))
    return Quality(score=score, is_low=score < LOW_QUALITY_THRESHOLD, reason="; ".join(reasons) or None)
