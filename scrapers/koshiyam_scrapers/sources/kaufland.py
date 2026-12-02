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
from dataclasses import replace
from datetime import date
from functools import lru_cache

from bs4 import BeautifulSoup

from ..db import StoreRow
from ..http import PoliteClient, fetch_rendered
from ..models import RawOffer
from ..normalize import clean_name, parse_price

log = logging.getLogger(__name__)

OFFERS_URL = "https://www.kaufland.bg/aktualni-predlozheniya/oferti.html"
STORES_URL = "https://www.kaufland.bg/.klstorefinder.json"  # the store finder's public data file
# Representative flyers for Sofia-Mladost, Varna-Vladislav Varnenchik and Burgas-Slaveykov.
FLYER_STORES = ("BG1000", "BG3400", "BG4000")
TILE_SELECTOR = "a.k-product-tile"
MIN_EXPECTED_TILES = 50  # fewer means the layout changed or we were served a stub page

_DATE = r"(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?\.?(?![\d.])"
_DATE_RANGE = re.compile(r"(?<!\d)" + _DATE + r"\s*(?:г\.)?\s*(?:[-–—]|до)\s*" + _DATE, re.IGNORECASE)
_SINGLE_DATE = re.compile(r"валидн(?:и|о)\s+на\s+" + _DATE, re.IGNORECASE)
_MULTIBUY = re.compile(r"\b\d+\s*\+\s*\d+\b|\bвземи\s+\d+\s*,?\s*плати\s+\d+\b", re.IGNORECASE)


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


def parse_offers(html: str, today: date) -> list[RawOffer]:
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


def _check_published_store(html: str, expected_id: str) -> None:
    # Read the retailer's serialized page data, without executing the script.
    match = re.search(r"""window\.SSR\[['"][^'"]+['"]\]\s*=\s*(?=\{"component":"OfferTemplate")""", html)
    if match:
        try:
            data, _ = json.JSONDecoder().raw_decode(html, match.end())
            cycles = data["props"]["offerData"]["cycles"]
            ids = {category["offerCategoryId"].split("_", 1)[0]
                   for cycle in cycles for category in cycle["categories"] if category["offers"]}
            if ids == {expected_id}:
                return
        except (ValueError, KeyError, TypeError, AttributeError) as exc:
            raise LayoutChanged("invalid store identity in the offers page") from exc
    raise LayoutChanged(f"offers page did not identify requested store {expected_id}")


def fetch(client: PoliteClient, today: date | None = None, *, stores: list[StoreRow] | None = None) -> Iterator[RawOffer]:
    today = today or date.today()
    store_by_id = {s.external_id: s for s in (fetch_stores(client) if stores is None else stores)}
    if not set(FLYER_STORES).issubset(store_by_id):
        raise LayoutChanged("Kaufland store finder is missing a requested flyer store")
    scoped: list[RawOffer] = []
    for store_id in FLYER_STORES:
        store = store_by_id[store_id]
        url = f"{OFFERS_URL}?storeName={store_id}"
        html = client.get(url, headers={"Cookie": f"x-aem-variant={store_id}"}).text
        try:
            _check_published_store(html, store_id)
            offers = parse_offers(html, today)
        except LayoutChanged as exc:
            log.warning("Kaufland %s static HTML unusable (%s); retrying rendered page", store_id, exc)
            html = fetch_rendered(url, TILE_SELECTOR, cookies={"x-aem-variant": store_id})
            _check_published_store(html, store_id)
            offers = parse_offers(html, today)
        log.info("Kaufland %s: %d offers", store_id, len(offers))
        scoped.extend(replace(o, store_external_id=store_id, store_name=store.name, store_address=store.address)
                      for o in offers)
    # A partial regional run must not advance the chain freshness indicator.
    yield from scoped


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
