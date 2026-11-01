"""Store locations from Broshura.bg's store pages (schema.org `Store` markup: address, postcode, coordinates).

Broshura.bg (ShopFully Bulgaria) lists each chain's stores with their map point. Its robots.txt allows these pages
(only /xhr/ is closed); the store list comes from its own sitemap. Only chains with stores still missing a point
are read, one page every SCRAPER_MIN_INTERVAL_S seconds. Each page becomes an `osm.Shop` and goes through the same
matching rules as OpenStreetMap shops (street and number, street only, last one in town), so a store is placed only
when the match is beyond doubt; pages never create stores.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Iterable

from .http import FetchError, PoliteClient
from .osm import Shop, StoreRef, parse_address

log = logging.getLogger(__name__)

SITEMAP_URL = "https://www.broshura.bg/f-store-detail-sitemap-1.xml"

# Slug at the start of a store page's path -> our chain code (Kome has no pages there).
CHAIN_SLUGS: tuple[tuple[str, str], ...] = (
    ("t-market", "tmarket"),
    ("fantastiko", "fantastico"),
    ("minimart", "minimart"),
    ("kaufland", "kaufland"),
    ("billa", "billa"),
    ("lidl", "lidl"),
    ("metro", "metro"),
    ("cba", "cba"),
)

_STORE_URL = re.compile(r"<loc>\s*(https://www\.broshura\.bg/f/(\d+)-([^<\s]+))\s*</loc>")
_LD_JSON = re.compile(r"<script[^>]*application/ld\+json[^>]*>(.*?)</script>", re.DOTALL)


def chain_of_slug(slug: str) -> str | None:
    for prefix, chain in CHAIN_SLUGS:
        if slug == prefix or slug.startswith(prefix + "-"):
            return chain
    return None


def store_urls(sitemap_xml: str, chains: Iterable[str]) -> list[tuple[str, str, str]]:
    """(url, page id, chain) of every store page of the given chains in the sitemap."""
    wanted = set(chains)
    out = []
    for url, page_id, slug in _STORE_URL.findall(sitemap_xml):
        chain = chain_of_slug(slug)
        if chain in wanted:
            out.append((url, page_id, chain))
    return out


def parse_store(html: str, page_id: str, chain: str) -> Shop | None:
    """The page's schema.org Store as a Shop, or None when it has no usable point."""
    for block in _LD_JSON.findall(html):
        try:
            data = json.loads(block)
        except json.JSONDecodeError:
            continue
        if not isinstance(data, dict) or data.get("@type") != "Store":
            continue
        geo = data.get("geo") or {}
        address = data.get("address") or {}
        try:
            lat, lng = float(geo["latitude"]), float(geo["longitude"])
        except (KeyError, TypeError, ValueError):
            return None
        if not (41.2 <= lat <= 44.3 and 22.3 <= lng <= 28.7):  # outside Bulgaria: a bad point
            return None
        street_address = address.get("streetAddress") or ""
        # Broshura writes "Ул. Димитър Икономов 36"; parse_address expects the street type, which it keeps.
        street, number = parse_address(street_address)
        return Shop(
            osm_id=f"broshura:{page_id}",
            chain=chain,
            city=(address.get("addressLocality") or "").strip() or None,
            street=street,
            number=number,
            lat=lat,
            lng=lng,
        )
    return None


def fetch_shops(stores: list[StoreRef], client: PoliteClient, max_pages: int) -> list[Shop]:
    """Store pages of the chains that still have stores without a point, at most `max_pages` of them."""
    waiting = {s.chain for s in stores if s.lat is None or s.lng is None}
    if not waiting:
        return []
    try:
        sitemap = client.get(SITEMAP_URL).text
    except FetchError:
        log.exception("Broshura.bg store sitemap unavailable")
        return []
    pages = store_urls(sitemap, waiting)
    if len(pages) > max_pages:
        log.info("Broshura.bg: %d store pages, reading the first %d this run", len(pages), max_pages)
        pages = pages[:max_pages]
    shops = []
    for url, page_id, chain in pages:
        try:
            shop = parse_store(client.get(url).text, page_id, chain)
        except FetchError as exc:
            log.warning("Broshura.bg store page %s skipped: %s", url, exc)
            continue
        if shop:
            shops.append(shop)
    log.info("Broshura.bg: %d store pages read, %d with a point", len(pages), len(shops))
    return shops
