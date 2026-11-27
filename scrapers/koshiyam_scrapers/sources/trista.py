"""Quarantined Magazini 300 / Trista brochure parser.

This module deliberately has no network fetch and is NOT wired into the live
scraper runner. Only independently reviewed brochure rows may enter staging.
City variants must not be mixed, and expired promotions are never returned.
"""
from __future__ import annotations

import hashlib
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation

SOURCE_HOST = "trista.bg"
CITIES = frozenset({"varna", "sofia"})
PACK_RE = re.compile(r"^\\d+(?:[.,]\\d+)?(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?\\s*(?:г|гр|kg|кг|л|мл|бр)$", re.IGNORECASE)
EURO_RE = re.compile(r"^\\d{1,3}(?:\\.\\d{2})$")


@dataclass(frozen=True)
class StagedTristaOffer:
    code: str
    city: str
    name: str
    pack: str
    price_eur: Decimal
    regular_price_eur: Decimal
    valid_from: date
    valid_to: date
    source_url: str
    page: int


def _price(value: object) -> Decimal:
    text = str(value)
    if not EURO_RE.fullmatch(text):
        raise ValueError("EUR prices must be explicit two-decimal strings")
    try:
        price = Decimal(text)
    except InvalidOperation as exc:
        raise ValueError("bad EUR price") from exc
    if not Decimal("0.05") <= price <= Decimal("500.00"):
        raise ValueError("price outside safe bounds")
    return price


def validate_rows(rows: list[Mapping[str, object]], *, today: date) -> list[StagedTristaOffer]:
    """Fail closed on malformed rows, missing provenance or expired promotions."""
    result: list[StagedTristaOffer] = []
    seen: set[str] = set()
    for row in rows:
        if row.get("review_status") != "approved":
            raise ValueError("brochure row awaits independent visual review")
        city = str(row.get("city", "")).lower()
        url = str(row.get("source_url", ""))
        if city not in CITIES or not url.startswith("https://trista.bg/t300/bro/"):
            raise ValueError("unsupported city or brochure URL")
        # A source URL must identify the corresponding city variant, not another city's brochure.
        if f"/{city}/" not in url or not url.endswith("/broshura.pdf"):
            raise ValueError("brochure city mismatch")
        start, end = date.fromisoformat(str(row["valid_from"])), date.fromisoformat(str(row["valid_to"]))
        if start > end or (end - start).days > 31:
            raise ValueError("invalid brochure period")
        if today < start or today > end:
            continue  # Never import expired or future offers as current.
        name = " ".join(str(row.get("name", "")).split())
        pack = " ".join(str(row.get("pack", "")).split())
        if len(name) < 4 or not PACK_RE.fullmatch(pack):
            raise ValueError("missing product name or measurable quantity")
        price, regular = _price(row.get("price_eur")), _price(row.get("regular_price_eur"))
        if price >= regular:
            raise ValueError("promotion must be below regular price")
        page = int(row.get("page", 0))
        if page < 1 or page > 100:
            raise ValueError("invalid evidence page")
        code = hashlib.sha256(f"{city}|{name.casefold()}|{pack.casefold()}".encode()).hexdigest()[:20]
        if code in seen:
            continue
        seen.add(code)
        result.append(StagedTristaOffer(code, city, name, pack, price, regular, start, end, url, page))
    return result
