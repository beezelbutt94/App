"""BILLA Bulgaria: store locations (enabled) and the weekly brochure price list (gated).

Store locations come from the public store finder at billa.bg/magazini; billa.bg's robots.txt
allows crawling, so this part always runs and puts every BILLA branch on the app's map.

BILLA publishes the text version of its weekly brochure (required by the Bulgarian
price-transparency rules) at ssbbilla.site, which billa.bg links to. That host's
robots.txt currently disallows all crawlers, so this source is DISABLED unless BILLA has
granted written permission and the operator sets BILLA_SCRAPE_PERMITTED=1. Until then the
planner uses baseline prices for BILLA stores and marks the plan as "estimated prices".
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import re
from collections.abc import Iterator
from datetime import date

from bs4 import BeautifulSoup

from ..db import StoreRow
from ..http import PoliteClient
from ..models import RawOffer
from ..normalize import clean_name, parse_price

log = logging.getLogger(__name__)

BROCHURE_URL = "https://ssbbilla.site/catalog/sedmichna-broshura"
STORES_URL = "https://www.billa.bg/magazini"
MIN_EXPECTED_STORES = 50
_NUXT_DATA = re.compile(r'<script[^>]*id="__NUXT_DATA__"[^>]*>(.*?)</script>', re.DOTALL)
MIN_EXPECTED_ROWS = 30

_VALIDITY = re.compile(
    r"от\s+\w+\s+(\d{1,2})[.,](\d{1,2})[.,]?\s*(?:(\d{4}))?.*?до\s+\w+\s+(\d{1,2})[.,](\d{1,2})[.,]?\s*(\d{4})",
    re.IGNORECASE | re.DOTALL,
)
_NOISE_PREFIXES = ("супер цена - ", "супер цена ", "само с billa card - ", "billa card - ")


class SourceNotPermitted(RuntimeError):
    pass


class LayoutChanged(RuntimeError):
    pass


def permitted() -> bool:
    return os.getenv("BILLA_SCRAPE_PERMITTED") == "1"


def parse_validity(text: str, today: date) -> tuple[date, date]:
    m = _VALIDITY.search(text)
    if not m:
        raise LayoutChanged("BILLA brochure validity could not be verified")
    year_end = int(m.group(6))
    start = date(int(m.group(3) or year_end), int(m.group(2)), int(m.group(1)))
    end = date(year_end, int(m.group(5)), int(m.group(4)))
    if end < start:
        raise LayoutChanged("BILLA validity ends before it starts")
    return start, end


def _euro_prices(cell) -> list:
    """Return the € amounts in a cell, ignoring the leftover 'лв.'/percentage spans."""
    prices = []
    for price in cell.select("span.price"):
        currency = price.find_next_sibling("span", class_="currency")
        if currency and "€" in currency.get_text():
            value = parse_price(price.get_text())
            if value is not None:
                prices.append(value)
    return prices


def parse_brochure(html: str, today: date) -> list[RawOffer]:
    soup = BeautifulSoup(html, "lxml")
    rows = soup.select("div.productSection div.product")
    valid_from, valid_to = parse_validity(soup.get_text(" "), today)
    offers: list[RawOffer] = []
    for row in rows:
        name_node = row.select_one(".actualProduct")
        if not name_node:
            continue
        name = clean_name(name_node.get_text(" "))
        cells = row.find_all("div", recursive=False)
        if len(cells) < 6:
            continue
        before, after = _euro_prices(cells[2]), _euro_prices(cells[5])
        if not after:
            continue
        card_only = bool(re.search(r"\bbilla\s+card\b", row.get_text(" "), re.IGNORECASE))
        lowered = name.lower()
        for prefix in _NOISE_PREFIXES:
            if lowered.startswith(prefix):
                name, lowered = name[len(prefix):], lowered[len(prefix):]
        promo = after[0]
        regular = before[0] if before and before[0] > promo else promo
        if card_only and regular <= promo:
            # There is no confirmed public price on this row.
            continue
        offers.append(
            RawOffer(
                chain="billa",
                source="scraper",
                product_code=hashlib.sha1(lowered.encode()).hexdigest()[:16],
                name=name,
                price_eur=regular,
                promo_price_eur=promo if not card_only and regular > promo else None,
                loyalty_price_eur=promo if card_only else None,
                valid_from=valid_from,
                valid_to=valid_to,
            )
        )
    if len(offers) < MIN_EXPECTED_ROWS:
        raise LayoutChanged(f"only {len(offers)} priced rows found")
    return offers


def fetch(client: PoliteClient, today: date | None = None) -> Iterator[RawOffer]:
    if not permitted():
        raise SourceNotPermitted("BILLA price list host disallows crawlers; set BILLA_SCRAPE_PERMITTED=1 "
                                 "only after BILLA has granted written permission")
    today = today or date.today()
    # Permission was granted out-of-band, so robots.txt is not consulted for this host.
    html = client.get(BROCHURE_URL, respect_robots=False).text
    offers = parse_brochure(html, today)
    log.info("BILLA: %d offers", len(offers))
    yield from offers


def _resolve(data: list, value, depth: int = 0):
    """Nuxt's payload stores every value once in a flat array and refers to it by index."""
    if depth > 4 or isinstance(value, bool) or not isinstance(value, int) or not 0 <= value < len(data):
        return value
    item = data[value]
    if isinstance(item, dict):
        return {k: _resolve(data, v, depth + 1) for k, v in item.items()}
    if isinstance(item, list) and len(item) == 2 and item[0] in ("Reactive", "ShallowReactive", "Ref", "ShallowRef"):
        return _resolve(data, item[1], depth + 1)
    return item


def parse_stores(html: str) -> list[StoreRow]:
    """Every store record (storeId + position) in the store finder page's Nuxt payload."""
    match = _NUXT_DATA.search(html)
    if not match:
        raise LayoutChanged("BILLA store finder: no __NUXT_DATA__ payload")
    data = json.loads(match.group(1))
    stores: dict[str, StoreRow] = {}
    for item in data:
        if not (isinstance(item, dict) and "storeId" in item and "position" in item):
            continue
        rec = {k: _resolve(data, item.get(k)) for k in ("storeId", "city", "street", "position")}
        position = rec["position"] if isinstance(rec["position"], dict) else {}
        try:
            lat, lng = float(position["lat"]), float(position["lng"])
        except (KeyError, TypeError, ValueError):
            lat = lng = None
        store_id, city = str(rec["storeId"] or ""), rec["city"] if isinstance(rec["city"], str) else None
        if not store_id:
            continue
        street = rec["street"] if isinstance(rec["street"], str) else None
        stores[store_id] = StoreRow(
            chain="billa", external_id=store_id,
            name=clean_name(f"BILLA {city or ''} {street or ''}") or f"BILLA {store_id}",
            address=clean_name(street) if street else None, city=city, ekatte=None, lat=lat, lng=lng,
        )
    return list(stores.values())


def fetch_stores(client: PoliteClient) -> list[StoreRow]:
    stores = parse_stores(client.get(STORES_URL).text)
    if len(stores) < MIN_EXPECTED_STORES:
        raise LayoutChanged(f"only {len(stores)} BILLA stores in the store finder")
    return stores
