"""KZP "Колко струва" open data (https://kolkostruva.bg/opendata).

Since 2025 large Bulgarian retailers must report the shelf and promotional price of
every product in the consumer basket, per store, every day. The Consumer Protection
Commission (КЗП) publishes the reports as a daily ZIP of one CSV per retailer:

    "Населено място","Търговски обект","Наименование на продукта","Код на продукта",
    "Категория","Цена на дребно","Цена в промоция"

This is the primary, most precise source: it gives exact per-branch prices (e.g. a
specific Lidl in Varna) and it is official open data, so no scraping is involved.
"""

from __future__ import annotations

import csv
import io
import logging
import re
import zipfile
from collections.abc import Iterable, Iterator
from dataclasses import replace
from datetime import date, datetime, timedelta
from functools import lru_cache
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from ..db import StoreRow
from ..geo import EKATTE_CITIES
from ..http import PoliteClient
from ..models import RawOffer
from ..normalize import clean_name, parse_price

log = logging.getLogger(__name__)

INDEX_URL = "https://kolkostruva.bg/opendata"
BASE_URL = "https://kolkostruva.bg/opendata_files/{day}.zip"

# File-name prefixes inside the archive (case-insensitive) -> chain code. Only grocery retailers:
# the archive also holds drugstores, pharmacies and travel retail, which a meal plan has no use for.
CHAIN_FILE_PREFIXES: dict[str, tuple[str, ...]] = {
    "lidl": ("лидл", "lidl"),
    "metro": ("метро", "metro"),
    "kaufland": ("кауфланд", "kaufland"),
    "billa": ("билла", "billa"),
    "fantastico": ("фантастико", "fantastico"),  # two legal entities, one chain
    "tmarket": ("t market", "т маркет"),
    "cba": ("бурлекс (цба", "цба", "cba"),
    "minimart": ("минимарт", "minimart"),
    "patsoni": ("пацони",),
    "kome": ("коме сва",),
}

# A daily snapshot stays the effective price until a newer snapshot supersedes it.
SNAPSHOT_VALIDITY_DAYS = 2

_STORE_RE = re.compile(r"^\s*(\d+)\s*[-–]?\s*(.*)$")
# "1001 гр. София ул. ..." -> "гр. София ул. ...": a store number in front confuses the geocoder.
_LEADING_NUMBER_RE = re.compile(r"^\d+\s+(?=(град|гр|с|ул|бул|ж\.к|кв)\b)", re.IGNORECASE)


def chain_for_file(filename: str) -> str | None:
    base = filename.rsplit("/", 1)[-1].lower()
    for chain, prefixes in CHAIN_FILE_PREFIXES.items():
        if base.startswith(prefixes):
            return chain
    return None


def split_store(raw: str) -> tuple[str, str, str | None]:
    """'107 - София/бул. Райко Даскалов 2' -> ('107', 'София/бул. Райко Даскалов 2', 'бул. Райко Даскалов 2')."""
    raw = clean_name(raw)
    m = _STORE_RE.match(raw)
    external_id, rest = (m.group(1), m.group(2).strip()) if m else (raw, raw)
    address = None
    if "/" in rest:
        address = rest.split("/", 1)[1].strip()
    elif "," in rest:
        address = rest.split(",", 1)[1].strip()
    elif " - " in rest:  # "Ф13 - УЛ. ШИПЧЕНСКИ ПРОХОД №46", "БУРЛЕКС БАЛЧИК - УЛ. ХР.БОТЕВ 24"
        address = rest.split(" - ", 1)[1].strip()
    if address:
        address = _LEADING_NUMBER_RE.sub("", address) or None
    return external_id, rest or raw, address


_KAUFLAND_LOCATION = re.compile(r"(?:^|\s+-\s+)(?:rp\.|гр\.|град\s+)\s*([^,]+),\s*(.+)$", re.IGNORECASE)


def _address_key(text: str) -> str:
    # Keep street type, number, suffix, and order. Only punctuation/casing is cosmetic.
    return " ".join(re.findall(r"[^\W_]+", text.casefold(), flags=re.UNICODE))


def kaufland_store_offers(offers: Iterable[RawOffer], stores: Iterable[StoreRow]) -> Iterator[RawOffer]:
    """Resolve the regulator's city/address labels to unique retailer branch IDs for this snapshot."""
    by_address: dict[tuple[str, str], list[StoreRow]] = {}
    for store in stores:
        if store.chain == "kaufland" and store.city and store.address and re.fullmatch(r"BG\d+", store.external_id):
            key = (_address_key(store.city), _address_key(store.address))
            by_address.setdefault(key, []).append(store)

    @lru_cache(maxsize=512)
    def resolve(label: str, ekatte: str | None) -> StoreRow | None:
        location = _KAUFLAND_LOCATION.search(label)
        if location:
            city, street = map(_address_key, location.groups())
            expected_city = EKATTE_CITIES.get(ekatte or "")
            matches = by_address.get((city, street), [])
            if len(matches) == 1 and (not expected_city or _address_key(expected_city) == city):
                return matches[0]
        log.warning("KZP Kaufland: no unique verified branch for %r (%s)", label, ekatte)
        return None

    matched = False
    for offer in offers:
        if offer.chain != "kaufland" or offer.source != "kzp_open_data":
            raise ValueError("expected only Kaufland KZP offers")
        store = resolve(offer.store_external_id or "", offer.ekatte)
        if store is not None:
            matched = True
            yield replace(offer, store_external_id=store.external_id, store_name=store.name, store_address=store.address)
    if not matched:
        raise ValueError("no KZP Kaufland offers matched an official branch")


def parse_csv(chain: str, payload: bytes, day: date) -> Iterator[RawOffer]:
    text = payload.decode("utf-8-sig", errors="replace")
    reader = csv.reader(io.StringIO(text))
    header = next(reader, None)
    if not header or len(header) < 7:
        raise ValueError(f"unexpected KZP header for {chain}: {header!r}")
    valid_to = day + timedelta(days=SNAPSHOT_VALIDITY_DAYS)
    for row in reader:
        if len(row) < 7:
            continue
        ekatte, store, name, code, _category, retail, promo = (c.strip() for c in row[:7])
        price = parse_price(retail)
        if price is None or not name:
            continue
        promo_price = parse_price(promo)
        if promo_price is not None and promo_price >= price:
            promo_price = None
        external_id, store_name, address = split_store(store)
        yield RawOffer(
            chain=chain,
            source="kzp_open_data",
            product_code=code or clean_name(name).lower(),
            name=clean_name(name),
            price_eur=price,
            promo_price_eur=promo_price,
            valid_from=day,
            valid_to=valid_to,
            store_external_id=external_id,
            store_name=store_name,
            store_address=address,
            ekatte=ekatte or None,
        )


def parse_archive(archive: bytes, day: date, chains: set[str]) -> Iterator[RawOffer]:
    with zipfile.ZipFile(io.BytesIO(archive)) as zf:
        for info in zf.infolist():
            chain = chain_for_file(info.filename)
            if chain is None or chain not in chains:
                continue
            log.info("KZP %s: parsing %s (%d bytes)", day, info.filename, info.file_size)
            yield from parse_csv(chain, zf.read(info), day)


def fetch(client: PoliteClient, chains: set[str], day: date | None = None,
          max_lookback_days: int = 3) -> tuple[date, Iterator[RawOffer]]:
    """Read the newest published snapshot. An explicit historical day may look back if absent."""
    if day is None:
        today = datetime.now(ZoneInfo("Europe/Sofia")).date()
        listing = BeautifulSoup(client.get(INDEX_URL).text, "html.parser")
        dates = set()
        for link in listing.select("a[href]"):
            url = urljoin(INDEX_URL, link["href"])
            match = re.fullmatch(r"https://kolkostruva\.bg/opendata_files/(\d{4}-\d{2}-\d{2})\.zip", url)
            if match:
                try:
                    archive_day = date.fromisoformat(match[1])
                except ValueError:
                    continue
                if today - timedelta(days=max_lookback_days + 1) <= archive_day <= today:
                    dates.add(archive_day)
        if not dates:
            raise RuntimeError("The official KZP index lists no recent dated archive")
        published = max(dates)
        response = client.get(BASE_URL.format(day=published.isoformat()))
        return published, parse_archive(response.content, published, chains)

    start = day
    last_error: Exception | None = None
    for back in range(max_lookback_days + 1):
        d = start - timedelta(days=back)
        try:
            resp = client.get(BASE_URL.format(day=d.isoformat()))
        except Exception as exc:  # noqa: BLE001 — try the previous day
            last_error = exc
            continue
        if resp.headers.get("content-type", "").startswith("text/html"):
            last_error = RuntimeError(f"no archive for {d}")
            continue
        return d, parse_archive(resp.content, d, chains)
    raise RuntimeError(f"no KZP archive in the last {max_lookback_days + 1} days: {last_error}")
