from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal


@dataclass(frozen=True)
class RawOffer:
    """One observed price, before it is mapped to the catalog."""

    chain: str  # lidl | kaufland | billa | metro
    source: str  # kzp_open_data | scraper
    product_code: str  # retailer code, or a stable slug of the name when the retailer has none
    name: str
    price_eur: Decimal  # regular shelf price
    promo_price_eur: Decimal | None
    valid_from: date
    valid_to: date | None
    store_external_id: str | None = None  # None = valid in every store of the chain
    store_name: str | None = None
    store_address: str | None = None
    ekatte: str | None = None
    unit_hint: str | None = None
    image_url: str | None = None
    # Price only for holders of the chain's loyalty card (Kaufland Card); never used in totals.
    loyalty_price_eur: Decimal | None = None

    @property
    def effective_price(self) -> Decimal:
        return self.promo_price_eur if self.promo_price_eur is not None else self.price_eur
