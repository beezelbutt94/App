"""Kaufland Bulgaria weekly offers (https://www.kaufland.bg/aktualni-predlozheniya/oferti.html).

The weekly page is specific to its selected store. KZP separately supplies daily
store-level prices.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
from collections.abc import Iterator
from datetime import date
from decimal import Decimal
from functools import lru_cache

from bs4 import BeautifulSoup

from ..clock import sofia_today
from ..db import StoreRow
from ..http import PoliteClient, fetch_rendered
from ..models import RawOffer
from ..normalize import clean_name, parse_price

log = logging.getLogger(__name__)

OFFERS_URL = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html"
STORES_URL = "https://www.kaufland.bg/.klstorefinder.json"  # the store finder's public data file
# Sofia-Mladost, Varna-Vladislav Varnenchik, Burgas-Slaveykov and Vratsa-Holiday Park.
FLYER_STORES = ("BG1000", "BG3400", "BG4000", "BG2020")
TILE_SELECTOR = "a.k-product-tile"
MIN_EXPECTED_TILES = 50  # fewer means the layout changed or we were served a stub page

_DATE = r"(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\.?(?![\d.])"
_DATE_RANGE = re.compile(r"(?<!\d)" + _DATE + r"\s*(?:г\.)?\s*(?:[-–—]|до)\s*" + _DATE, re.IGNORECASE)
_SINGLE_DATE = re.compile(r"валидн(?:и|о)\s+на\s+" + _DATE, re.IGNORECASE)
_MULTIBUY = re.compile(r"\b\d+\s*\+\s*\d+\b|\bвземи\s+\d+\s*,?\s*плати\s+\d+\b", re.IGNORECASE)
_PURCHASE_CAP = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:кг|г|мл|л|бр\.?|брой|броя|опаковки|пакета|бутилки)?"
    r"\s+(?:на|за)\s+(?:(?:един|една|едно)\s+)?(?:покупка|клиент|домакинство)\b",
    re.IGNORECASE,
)
_PAGE_DATA = re.compile(r"""window\.SSR\[['"][^'"]+['"]\]\s*=\s*(?=\{\s*"component"\s*:\s*"OfferTemplate")""")


class LayoutChanged(RuntimeError):
    """Raised when the page no longer looks like the offers page we know how to parse."""


def _nearby_year(month: int, today: date) -> int:
    # Yearless weekly flyers on either side of New Year belong to the nearest season.
    if month - today.month > 6:
        return today.year - 1
    if today.month - month > 6:
        return today.year + 1
    return today.year


@lru_cache(maxsize=128)
def parse_validity(text: str, today: date) -> tuple[date, date] | None:
    """Return only a retailer-specified range or an explicitly single-day promotion."""
    try:
        match = _DATE_RANGE.search(text)
        if match:
            first_day, first_month, first_year, last_day, last_month, last_year = match.groups()
            december_to_january = int(first_month) == 12 and int(last_month) == 1
            if first_year:
                start_year = int(first_year)
            elif last_year:
                start_year = int(last_year) - int(december_to_january)
            else:
                start_year = _nearby_year(int(first_month), today)
            end_year = int(last_year) if last_year else start_year + int(december_to_january)
            start = date(start_year, int(first_month), int(first_day))
            end = date(end_year, int(last_month), int(last_day))
            return (start, end) if start <= end else None
        match = _SINGLE_DATE.search(text)
        if match:
            day, month, year = match.groups()
            single = date(int(year) if year else _nearby_year(int(month), today), int(month), int(day))
            return single, single
    except ValueError:
        # Invalid calendar dates in one section must not discard the other sections.
        return None
    return None


def _text(node, selector: str) -> str:
    found = node.select_one(selector)
    return clean_name(found.get_text(" ")) if found else ""


def _parse_archived_tiles(html: str, today: date) -> list[RawOffer]:
    soup = BeautifulSoup(html, "lxml")
    tiles = soup.select(TILE_SELECTOR)
    if len(tiles) < MIN_EXPECTED_TILES:
        raise LayoutChanged(f"only {len(tiles)} product tiles found")

    offers: list[RawOffer] = []
    seen: set[str] = set()
    for tile in tiles:
        title = _text(tile, ".k-product-tile__title")
        subtitle = _text(tile, ".k-product-tile__subtitle")
        unit = _text(tile, ".k-product-tile__unit-price")
        normal = tile.select_one(".k-product-tile__pricetags-normal")
        loyalty = tile.select_one(".k-product-tile__pricetags-loyalty")
        if normal is not None:
            price = parse_price(_text(normal, ".k-price-tag__price"))
            old_price = parse_price(_text(normal, ".k-price-tag__old-price"))
        elif loyalty is not None:
            # K-Card-only offer: everyone else pays the struck-through price, so that is the price used.
            price, old_price = parse_price(_text(loyalty, ".k-price-tag__old-price")), None
        else:
            price = parse_price(_text(tile, ".k-price-tag__price"))
            old_price = parse_price(_text(tile, ".k-price-tag__old-price"))
        if not title or price is None:
            continue
        card_price = parse_price(_text(loyalty, ".k-price-tag__price")) if loyalty is not None else None
        section = tile.find_parent(class_="k-product-section")
        # A two-pack promotion can display the crossed-out *total for both*
        # beside the single-pack size. Neither amount is a single-pack quote.
        promotion = _text(tile, ".k-product-tile__promo")
        heading = _text(section, ".k-product-section__headline") if section else ""
        if _MULTIBUY.search(promotion) or _MULTIBUY.search(heading):
            continue
        validity_text = _text(section, ".k-product-section__subheadline") if section else ""
        validity = parse_validity(validity_text, today)
        if validity is None or validity[1] < today:
            continue
        valid_from, valid_to = validity

        name = clean_name(f"{title} {subtitle}")
        img = tile.select_one("img.k-product-tile__main-image")
        image_url = img.get("src") if img else None
        code_match = re.search(r"[/_](\d{6,})_P", image_url or "")
        code = code_match.group(1) if code_match else hashlib.sha1(name.lower().encode()).hexdigest()[:16]
        key = f"{code}:{valid_from}"
        if key in seen:
            continue
        seen.add(key)

        regular, promo = (old_price, price) if old_price and old_price > price else (price, None)
        paid = promo if promo is not None else regular
        loyalty_price = card_price if card_price is not None and 0 < card_price < paid else None
        offers.append(
            RawOffer(
                chain="kaufland",
                source="scraper",
                product_code=code,
                name=name,
                price_eur=regular,
                promo_price_eur=promo,
                valid_from=valid_from,
                valid_to=valid_to,
                unit_hint=unit or None,
                image_url=image_url,
                loyalty_price_eur=loyalty_price,
            )
        )
    if not offers:
        raise LayoutChanged("no priced offers with a known, unexpired validity window")
    return offers


def _eur(value: str | None) -> Decimal | None:
    if not isinstance(value, str) or not re.fullmatch(r"\s*\d+[,.]\d{2}\s*€\s*", value):
        return None
    return parse_price(value)


def _structured_offer(item: dict, today: date, store_id: str, store: StoreRow | None) -> RawOffer | None:
    sku = item.get("klNr", "")
    identity = str(item.get("offerId", "")).split(".")
    if (not isinstance(sku, str) or not re.fullmatch(r"[0-9]+", sku)
            or len(identity) != 5 or identity[1:4] != [sku, "BG", store_id[2:]]):
        return None
    try:
        start = date.fromisoformat(item["dateFrom"])
        end = date.fromisoformat(item["dateTo"])
    except (ValueError, TypeError, KeyError):
        return None
    if start > end or end < today:
        return None
    title = clean_name(item.get("title") or "")
    name = clean_name(f"{title} {item.get('subtitle') or ''}")
    conditions = f"{item.get('detailTitle') or ''} {item.get('detailDescription') or ''}"
    if not title or _MULTIBUY.search(conditions):
        return None
    shelf = _eur(item.get("formattedPrice"))
    former = _eur(item.get("formattedOldPrice"))
    card = _eur(item.get("loyaltyFormattedPrice"))
    regular = max(shelf, former) if shelf and former else shelf
    if regular is None and card:
        regular = _eur(item.get("loyaltyFormattedOldPrice"))
    if regular is None:
        return None
    return RawOffer(
        chain="kaufland", source="scraper", product_code=f"flyer:{sku}", name=name, price_eur=regular,
        promo_price_eur=shelf if shelf and shelf < regular else None,
        loyalty_price_eur=card if card and card < (shelf or regular) else None,
        valid_from=start, valid_to=end, unit_hint=clean_name(item.get("unit") or "") or None,
        image_url=item.get("listImage"), store_external_id=store_id,
        store_name=store.name if store else None, store_address=store.address if store else None,
    )


def parse_offers(html: str, today: date, *, store: StoreRow | None = None) -> list[RawOffer]:
    # Images identify assets, not products. Only verified retailer SKUs from the
    # structured store page may enter the database, in their own identity namespace.
    match = _PAGE_DATA.search(html)
    if not match:
        if store is not None:
            raise LayoutChanged("missing structured store flyer")
        return _parse_archived_tiles(html, today)
    try:
        data, _ = json.JSONDecoder().raw_decode(html, match.end())
        categories = [category for cycle in data["props"]["offerData"]["cycles"] for category in cycle["categories"]]
        ids = {c["offerCategoryId"].split("_", 1)[0] for c in categories if c["offers"]}
        if len(ids) != 1 or (store is not None and ids != {store.external_id}):
            raise LayoutChanged(f"offers page did not identify requested store {store.external_id if store else ids}")
        store_id = ids.pop()
        if not re.fullmatch(r"BG\d+", store_id) or sum(len(c["offers"]) for c in categories) < MIN_EXPECTED_TILES:
            raise LayoutChanged("incomplete structured store flyer")
        quotes = {}
        conflicting = set()
        capped_products = set()
        for category in categories:
            if _MULTIBUY.search(category.get("displayName") or ""):
                continue
            for item in category["offers"]:
                offer = _structured_offer(item, today, store_id, store)
                if offer is None:
                    continue
                # A SKU can recur in other sections without the complete conditions.
                # The planner cannot represent a checkout limit. Withhold all quotes
                # for this SKU within this store flyer while that limit is present.
                terms = " ".join(str(item.get(field) or "") for field in
                                 ("title", "subtitle", "unit", "detailTitle", "detailDescription"))
                if _PURCHASE_CAP.search(terms) or _PURCHASE_CAP.search(category.get("displayName") or ""):
                    capped_products.add(offer.product_code)
                key = (offer.product_code, offer.valid_from)
                if key in quotes and quotes[key] != offer:
                    conflicting.add(key)
                quotes[key] = offer
        retained = [offer for key, offer in quotes.items()
                    if key not in conflicting and offer.product_code not in capped_products]
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise LayoutChanged("invalid structured store flyer") from exc
    if not retained:
        raise LayoutChanged("no unambiguous dated Kaufland price quotes")
    return retained


def fetch(client: PoliteClient, today: date | None = None, *, stores: list[StoreRow] | None = None) -> Iterator[RawOffer]:
    today = today or sofia_today()
    store_by_id = {s.external_id: s for s in (fetch_stores(client) if stores is None else stores)}
    if not set(FLYER_STORES).issubset(store_by_id):
        raise LayoutChanged("Kaufland store finder is missing a requested flyer store")
    scoped: list[RawOffer] = []
    for store_id in FLYER_STORES:
        store = store_by_id[store_id]
        url = f"{OFFERS_URL}?storeName={store_id}"
        html = client.get(url, headers={"Cookie": f"x-aem-variant={store_id}"}).text
        try:
            offers = parse_offers(html, today, store=store)
        except LayoutChanged as exc:
            log.warning("Kaufland %s static HTML unusable (%s); retrying rendered page", store_id, exc)
            html = fetch_rendered(url, TILE_SELECTOR, cookies={"x-aem-variant": store_id})
            offers = parse_offers(html, today, store=store)
        log.info("Kaufland %s: %d offers", store_id, len(offers))
        scoped.extend(offers)
    # Products share one catalogue identity across stores. Withhold an ambiguous
    # SKU rather than associating one store's pack size with another store's price.
    identities: dict[str, set[tuple[str, str | None]]] = {}
    for offer in scoped:
        identities.setdefault(offer.product_code, set()).add((offer.name.casefold(), offer.unit_hint))
    for offer in scoped:
        if len(identities[offer.product_code]) == 1:
            yield offer


def parse_stores(payload: list[dict]) -> list[StoreRow]:
    """Kaufland's store finder JSON: n = store number, cn = name, sn = street, t = town, lat/lng."""
    stores: list[StoreRow] = []
    for item in payload:
        try:
            lat, lng = float(item["lat"]), float(item["lng"])
        except (KeyError, TypeError, ValueError):
            lat = lng = None
        if not item.get("n"):
            continue
        stores.append(StoreRow(chain="kaufland", external_id=str(item["n"]),
                               name=clean_name(item.get("cn") or f"Kaufland {item.get('t', '')}"),
                               address=clean_name(item.get("sn") or "") or None, city=item.get("t") or None,
                               ekatte=None, lat=lat, lng=lng))
    return stores


def fetch_stores(client: PoliteClient) -> list[StoreRow]:
    stores = parse_stores(client.get(STORES_URL).json())
    if len(stores) < 20:
        raise LayoutChanged(f"only {len(stores)} Kaufland stores in the store finder")
    return stores
