"""Turn raw offers into catalog rows: map to ingredients, parse pack sizes, grade quality."""

from __future__ import annotations

import logging
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field, replace
from decimal import Decimal, InvalidOperation
from statistics import median

from .catalog_data import by_id
from .db import PriceRow, ProductRow, StoreRow
from .geo import city_for
from .kaufland_items import HELD, SCOPED, SHELF
from .matcher import IngredientMatcher, rejected_identity
from .models import RawOffer
from .normalize import assess_quality, parse_pack_size

_INGREDIENTS = by_id()
log = logging.getLogger(__name__)


@dataclass
class Batch:
    stores: dict[tuple[str, str], StoreRow] = field(default_factory=dict)
    products: dict[tuple[str, str], ProductRow] = field(default_factory=dict)
    prices: list[PriceRow] = field(default_factory=list)
    offers_seen: int = 0
    mapped: int = 0
    dropped_invalid_price: int = 0  # a layout change or bad feed row: dropped, never written, never fatal


MAX_PRICE_EUR = Decimal(1000)


def _amount(value: object) -> Decimal | None:
    """A usable EUR amount or None: rejects None, NaN, infinities, text, zero, negatives and absurd values."""
    if value is None or isinstance(value, bool):
        return None
    try:
        d = value if isinstance(value, Decimal) else Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not d.is_finite() or d <= 0 or d > MAX_PRICE_EUR:
        return None
    return d


def sanitize_offer(offer: RawOffer) -> RawOffer | None:
    """Drop an offer whose shelf price is missing or broken; clear a promo or card price that is not a discount."""
    price = _amount(offer.price_eur)
    if price is None:
        return None
    promo = _amount(offer.promo_price_eur)
    loyalty = _amount(offer.loyalty_price_eur)
    return replace(
        offer,
        price_eur=price,
        promo_price_eur=promo if promo is not None and promo < price else None,
        loyalty_price_eur=loyalty if loyalty is not None and loyalty < price else None,
    )


def build_batch(offers: Iterable[RawOffer], matcher: IngredientMatcher,
                known: dict[str, tuple[str | None, float | None, str | None, str | None]] | None = None) -> Batch:
    """`known` holds mappings already in the database (incl. AI/manual ones) keyed by product code."""
    known = known or {}
    batch = Batch()
    raw = list(offers)
    identities: dict[str, str] = {}
    conflicting: set[str] = set()
    for offer in raw:
        if offer.chain == "kaufland" and offer.source == "kzp_open_data" and offer.product_code.isdecimal():
            name = " ".join(offer.name.lower().split())
            if identities.setdefault(offer.product_code, name) != name:
                conflicting.add(offer.product_code)
    if conflicting:
        log.warning("Kaufland KZP: skipped %d ambiguous numeric product codes", len(conflicting))
        raw = [o for o in raw if not (o.chain == "kaufland" and o.source == "kzp_open_data"
                                     and o.product_code in conflicting)]
    offers = []
    held: Counter[str] = Counter()
    scoped: Counter[str] = Counter()
    for x in raw:
        o = sanitize_offer(x)
        if o is None:
            batch.dropped_invalid_price += 1
            continue
        if o.chain == "kaufland":
            code = o.product_code
            # This prefix belongs to this importer only.
            if code.startswith("kzp:"):
                held["reserved prefix"] += 1
                continue
            if o.source == "kzp_open_data":
                if code in HELD:
                    held[code] += 1
                    continue
                item = SHELF.get(code)
                if item is not None:
                    if item.name != o.name or not o.store_external_id or rejected_identity(
                        item.ingredient, o.name, o.chain, code
                    ):
                        held[code] += 1
                        continue
                    o = replace(o, product_code="kzp:" + code)
                    scoped[code] += 1
        offers.append(o)
    if held:
        log.warning("Kaufland KZP: %d observations held for review: %s", sum(held.values()), dict(held))
    if scoped:
        log.info("Kaufland KZP: %d exact shelf observations across %d separate codes before price checks",
                 sum(scoped.values()), len(scoped))
    for offer in offers:
        pkey = (offer.chain, offer.product_code)
        if pkey not in batch.products:
            batch.products[pkey] = _product_for(offer, matcher, known.get(offer.product_code))
    # Screen every distinct observation, including those with a reused code,
    # before unit-price medians and writes. A veto invalidates the whole batch
    # identity, even if a different branch supplied a shorter name first.
    for chain, code, name in {(o.chain, o.product_code, o.name) for o in offers}:
        p = batch.products[(chain, code)]
        if rejected_identity(p.ingredient_id, name, chain, code):
            p.ingredient_id, p.pack_size, p.pack_unit = None, None, None
            p.is_low_quality = True
            p.low_quality_reason = "Rejected retail ingredient identity"
    for code in scoped:
        external = "kzp:" + code
        item = SCOPED[external]
        product = batch.products[("kaufland", external)]
        if (product.ingredient_id, product.pack_size, product.pack_unit, product.sold_by_weight) != (
            item.ingredient, item.size, item.unit, item.loose
        ) or product.is_low_quality:
            product.ingredient_id = None
            product.pack_size = None
            log.warning("Kaufland KZP: withholding %s after pack or ingredient mismatch", code)
    _reject_unit_price_outliers(batch, offers)

    for offer in offers:
        batch.offers_seen += 1
        if offer.store_external_id:
            key = (offer.chain, offer.store_external_id)
            if key not in batch.stores:
                batch.stores[key] = StoreRow(
                    chain=offer.chain,
                    external_id=offer.store_external_id,
                    name=offer.store_name or offer.store_external_id,
                    address=offer.store_address,
                    city=city_for(offer.ekatte, offer.store_name),
                    ekatte=offer.ekatte,
                )

        product = batch.products[(offer.chain, offer.product_code)]
        if product.ingredient_id is None or product.pack_size is None:
            continue
        batch.mapped += 1
        batch.prices.append(
            PriceRow(
                chain=offer.chain,
                product_code=offer.product_code,
                store_external_id=offer.store_external_id,
                price_eur=offer.price_eur,
                promo_price_eur=offer.promo_price_eur,
                valid_from=offer.valid_from,
                valid_to=offer.valid_to,
                source=offer.source,
                loyalty_price_eur=offer.loyalty_price_eur,
                observed_name=offer.name,
            )
        )
    return batch


def _reject_unit_price_outliers(batch: Batch, offers: list[RawOffer], factor: float = 3.0) -> None:
    """A mis-parsed pack size ("200-220/100 г" read as 100 g) makes an item look 10x cheaper than it is.
    Rule-mapped products whose price per base unit is more than `factor` away from the ingredient's
    median are un-sized, so they get no prices until the AI structurer (or a human) confirms them."""
    first_price: dict[tuple[str, str], float] = {}
    for o in offers:
        first_price.setdefault((o.chain, o.product_code), float(o.price_eur))
    per_unit: dict[str, list[float]] = {}
    for key, p in batch.products.items():
        if p.ingredient_id and p.pack_size and key in first_price:
            per_unit.setdefault(p.ingredient_id, []).append(first_price[key] / p.pack_size)
    medians = {k: median(v) for k, v in per_unit.items() if len(v) >= 3}
    for key, p in batch.products.items():
        m = medians.get(p.ingredient_id or "")
        if not m or not p.pack_size or key not in first_price or p.normalized_by_rules is False:
            continue
        unit_price = first_price[key] / p.pack_size
        if unit_price < m / factor or unit_price > m * factor:
            p.pack_size, p.pack_unit = None, None


def _product_for(offer: RawOffer, matcher: IngredientMatcher,
                 known: tuple[str | None, float | None, str | None, str | None] | None) -> ProductRow:
    quality = assess_quality(offer.name)
    by_rules = True
    loose = False
    if known and known[3] in ("ai", "manual"):
        ingredient_id, pack_size, pack_unit = known[0], known[1], known[2]
        by_rules = False
    else:
        match = matcher.match(offer.name, chain=offer.chain, source=offer.source, code=offer.product_code)
        ingredient_id = match.ingredient.id if match else None
        size = parse_pack_size(offer.name, offer.unit_hint)
        pack_size, pack_unit = (size.quantity, size.unit) if size else (None, None)
        loose = bool(size and size.loose)
        if ingredient_id and size and size.unit != _INGREDIENTS[ingredient_id].base_unit:
            pack_size, pack_unit = _convert(size.quantity, size.unit, _INGREDIENTS[ingredient_id].base_unit)
    return ProductRow(
        chain=offer.chain,
        code=offer.product_code,
        name=offer.name,
        ingredient_id=ingredient_id,
        pack_size=pack_size,
        pack_unit=pack_unit,
        quality_score=quality.score,
        is_low_quality=quality.is_low,
        low_quality_reason=quality.reason,
        image_url=offer.image_url,
        normalized_by_rules=by_rules,
        sold_by_weight=loose,
    )


def _convert(quantity: float, unit: str, base_unit: str) -> tuple[float | None, str | None]:
    """kg <-> l at density 1 is close enough for milk, oil and passata; pieces cannot be converted."""
    if {unit, base_unit} == {"kg", "l"}:
        return quantity, base_unit
    return None, None
