"""Entry point: `python -m koshiyam_scrapers.run [--sources kzp,kaufland,billa] [--dry-run]`.

Each source runs in isolation and records a `scraper_runs` row. A failing source never
blocks the others; the backend treats a chain without a successful run in the last 48 h
as stale and falls back to `baseline_prices`, flagging the plan as "estimated prices".
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
from collections.abc import Callable, Iterable
from datetime import UTC, datetime

from . import broshura, geo, osm, tinyfish
from .db import Database
from .http import PoliteClient
from .matcher import IngredientMatcher
from .models import RawOffer
from .pipeline import build_batch
from .sources import billa, deals, kaufland, kzp

log = logging.getLogger("koshiyam_scrapers")

# Sanity floor per chain: a run producing fewer mapped prices is "degraded".
MIN_MAPPED_PRICES = {
    "lidl": 1000, "metro": 300, "kaufland": 20, "billa": 10,
    "fantastico": 300, "tmarket": 300, "cba": 200, "minimart": 300, "patsoni": 100, "kome": 100,
}


def _ingest(db: Database | None, source: str, chain: str, produce: Callable[[], Iterable[RawOffer]],
            matcher: IngredientMatcher, client: PoliteClient, prefetched_bytes: int = 0,
            min_mapped: int | None = None) -> str:
    """Loads one source's offers for one chain and records the run; returns its status (ok or degraded)."""
    run_id = db.start_run(source, chain) if db else None
    before = client.bytes_downloaded

    def traffic() -> int:
        return prefetched_bytes + client.bytes_downloaded - before

    try:
        known = db.known_mappings(chain) if db else {}
        batch = build_batch(produce(), matcher, known)
        if db:
            db.upsert_stores(batch.stores.values())
            db.upsert_products(batch.products.values())
            written, unchanged = db.insert_prices(batch.prices)
        else:
            written, unchanged = len(batch.prices), 0
        floor = min_mapped if min_mapped is not None else MIN_MAPPED_PRICES.get(chain, 1)
        status = "ok" if batch.mapped >= floor else "degraded"
        log.info("%s/%s: %d offers, %d products, %d stores, %d prices written, %d unchanged, %.1f MB (%s)", source,
                 chain, batch.offers_seen, len(batch.products), len(batch.stores), written, unchanged,
                 traffic() / 1e6, status)
        if batch.dropped_invalid_price:
            log.warning("%s/%s: dropped %d offers with a missing or invalid price", source, chain,
                        batch.dropped_invalid_price)
        if db and run_id is not None:
            db.finish_run(run_id, status, written, unchanged=unchanged, bytes_downloaded=traffic(),
                          via_proxy=client.via_proxy)
        return status
    except Exception as exc:
        log.exception("%s/%s failed", source, chain)
        if db and run_id is not None:
            db.finish_run(run_id, "failed", 0, f"{type(exc).__name__}: {exc}", bytes_downloaded=traffic(),
                          via_proxy=client.via_proxy)
        raise


# Columns this version writes, with the migration that adds each one.
REQUIRED_COLUMNS = {
    "prices.quarantined": "20261027001600_glitch_prices.sql",
    "prices.loyalty_price_eur": "20261028000100_loyalty_prices.sql",
    "products.sold_by_weight": "20261101000200_sold_by_weight.sql",
}
# Needed to list towns whose stores have no map pin yet.
CITY_CENTRE_COLUMNS = {"city_centroids.city": "20261103000100_city_centroids.sql"}
# Needed only to keep Google Places points (their age is tracked for Google's 30-day cache limit).
PLACES_COLUMNS = {
    "stores.google_place_id": "20261028000500_store_places.sql",
    "stores.location_source": "20261028000500_store_places.sql",
    "stores.located_at": "20261028000500_store_places.sql",
}


def check_configuration() -> int:
    """Read-only identity/schema preflight; never scrape, fetch provider credentials or write rows."""
    dsn = os.getenv("DATABASE_URL")
    if not dsn:
        log.error("DATABASE_URL is required for the read-only configuration check")
        return 2
    database = None
    try:
        database = Database(dsn, host=os.getenv("DATABASE_HOST_OVERRIDE", "").strip() or None)
        database.assert_ingestion_scope()
        if database.missing_columns(REQUIRED_COLUMNS):
            log.error("Ingestion database schema is incomplete; apply the required migrations")
            return 2
        log.info("Verified restricted koshiyam_scraper identity and schema; no writes or provider calls")
        return 0
    except Exception as exc:  # noqa: BLE001 — report failure without leaking a DSN/provider credential
        log.error("Ingestion database configuration check failed (%s)", type(exc).__name__)
        return 2
    finally:
        if database is not None:
            database.close()


def run(sources: list[str], dry_run: bool = False) -> int:
    if "tinyfish" in sources and not tinyfish.api_key():
        log.error("TinyFish-only ingestion requires TINYFISH_API_KEY before any database work")
        return 2
    dsn = os.getenv("DATABASE_URL")
    if not dry_run and not dsn:
        log.error("DATABASE_URL is not set")
        return 2
    db = None if dry_run else Database(dsn, host=os.getenv("DATABASE_HOST_OVERRIDE", "").strip() or None)
    if db:
        if "tinyfish" in sources:
            try:
                db.assert_ingestion_scope()
            except PermissionError as exc:
                log.error("%s", exc)
                db.close()
                return 2
        missing = db.missing_columns(REQUIRED_COLUMNS)
        if missing:
            log.error("the database is missing %s; apply the migrations in supabase/migrations first", ", ".join(missing))
            db.close()
            return 2
        db.tracks_locations = not db.missing_columns(PLACES_COLUMNS)
    matcher = IngredientMatcher()
    failures = 0
    with PoliteClient() as client:
        # (source, chain, produce, bytes already downloaded for it)
        jobs: list[tuple[str, str, Callable[[], Iterable[RawOffer]], int]] = []
        if "kzp" in sources:
            # One download feeds every chain present in the archive; its size is split across them.
            try:
                before = client.bytes_downloaded
                day, offers = kzp.fetch(client, chains=set(kzp.CHAIN_FILE_PREFIXES))
                by_chain: dict[str, list[RawOffer]] = {}
                for offer in offers:
                    by_chain.setdefault(offer.chain, []).append(offer)
                log.info("KZP archive %s: chains %s", day, sorted(by_chain))
                share = (client.bytes_downloaded - before) // max(1, len(by_chain))
                for chain, chain_offers in by_chain.items():
                    jobs.append(("kzp", chain, lambda o=chain_offers: o, share))
            except Exception as exc:
                log.exception("KZP download failed")
                failures += 1
                if db:
                    for chain in kzp.KZP_ONLY_CHAINS:
                        db.finish_run(db.start_run("kzp", chain), "failed", 0, str(exc))
        if "kaufland" in sources:
            # Offers are chain-wide, so the store list must come from Kaufland's store finder.
            try:
                stores = kaufland.fetch_stores(client)
                if db:
                    db.upsert_stores(stores)
                log.info("Kaufland: %d stores", len(stores))
            except Exception:
                log.exception("Kaufland store list failed")
            jobs.append(("scraper", "kaufland", lambda: list(kaufland.fetch(client)), 0))
        if "billa" in sources:
            # Store locations are public (billa.bg allows crawling); prices stay gated below.
            try:
                stores = billa.fetch_stores(client)
                if db:
                    db.upsert_stores(stores)
                log.info("BILLA: %d stores", len(stores))
            except Exception:
                log.exception("BILLA store list failed")
            if billa.permitted():
                jobs.append(("scraper", "billa", lambda: list(billa.fetch(client)), 0))
            else:
                log.warning("BILLA source skipped: no permission (see sources/billa.py)")

        not_ok: set[str] = set()  # chains whose own scraper failed or came back degraded
        for source, chain, produce, prefetched in jobs:
            try:
                if _ingest(db, source, chain, produce, matcher, client, prefetched) != "ok" and source == "scraper":
                    not_ok.add(chain)
            except Exception:  # noqa: BLE001 — already logged and recorded in scraper_runs
                failures += 1
                if source == "scraper":
                    not_ok.add(chain)

        failures += ingest_deals(db, sources, not_ok, matcher, client)

    if db:
        # TinyFish-only mode does not silently fall back to other scraping platforms. Existing verified
        # store/place IDs remain intact; optional official Google Places maintenance is a separate job.
        if "tinyfish" not in sources:
            locate_stores(db)
        quarantined = db.quarantine_glitch_prices()
        if quarantined:
            log.warning("quarantined %d glitch prices (>80%% below their 30-day average)", quarantined)
        refreshed, pruned = db.refresh_baselines_and_prune()
        log.info("baseline prices refreshed: %d, old prices pruned: %d", refreshed, pruned)
        db.close()
    return 1 if failures else 0


def ingest_deals(db: Database | None, sources: list[str], not_ok: set[str], matcher: IngredientMatcher,
                 client: PoliteClient) -> int:
    """Weekly deals through the TinyFish agent (sources/deals.py): the deal chains on TINYFISH_DEALS_DAYS (or every run
    with --sources deals), plus any chain whose own scraper failed this run.

    Returns failures of required sources: every chain in TinyFish-only mode, or a fallback for a failed scraper.
    Optional weekly deals remain warnings, but provider errors and degraded mapping cannot pass a TinyFish-only job.
    """
    # Provider credentials are job-scoped in every mode; database access is never a second key source.
    key = tinyfish.api_key()
    if not key:
        if "tinyfish" in sources:
            log.error("TinyFish-only ingestion requires its own TINYFISH_API_KEY; database Vault fallback is disabled")
            return 1
        if "deals" in sources or not_ok:
            log.warning("TinyFish deals skipped: TINYFISH_API_KEY is not configured in the job environment")
        return 0
    days = {int(d) for d in os.getenv("TINYFISH_DEALS_DAYS", "0,3").split(",") if d.strip().isdigit()}
    chains = set(not_ok) & set(deals.SITES)
    if "tinyfish" in sources:
        chains |= set(deals.SITES)
    if "deals" in sources or datetime.now(UTC).weekday() in days:
        chains |= set(deals.WEEKLY_CHAINS)
    if not chains:
        return 0
    if not_ok & chains:
        log.warning("TinyFish fallback for %s (own scraper failed or degraded)", ", ".join(sorted(not_ok & chains)))
    with tinyfish.TinyFish(key) as agent:
        results = deals.fetch(agent, client, sorted(chains))
    failed = 0
    for chain, outcome in sorted(results.items()):
        fallback = chain in not_ok
        required = fallback or "tinyfish" in sources
        if isinstance(outcome, Exception):
            (log.error if required else log.warning)("TinyFish deals %s: %s", chain, outcome)
            if db:
                db.finish_run(db.start_run(deals.RUN_SOURCE, chain), "failed", 0, str(outcome)[:500])
            failed += required
            continue
        try:
            status = _ingest(db, deals.RUN_SOURCE, chain, lambda o=outcome: o, matcher, client, min_mapped=5)
            if required and status != "ok":
                failed += 1
        except Exception:  # noqa: BLE001 — already logged and recorded in scraper_runs
            failed += required
    return failed


def place_from_openstreetmap(db: Database, geocoder: geo.Geocoder) -> None:
    """Stores without a point take the coordinates of their shop on OpenStreetMap (see osm.match)."""
    if os.getenv("OSM_STORES", "1") == "0":
        return
    try:
        shops = osm.fetch_shops()
    except RuntimeError:
        log.exception("OpenStreetMap shops unavailable; stores are placed by address only")
        return
    stores = [osm.StoreRef(*row) for row in db.stores_for_matching()]
    shops = osm.add_streets(stores, shops, geocoder.reverse, limit=int(os.getenv("OSM_REVERSE_PER_RUN", "300")))
    source = "osm" if db.allows_location_source("osm") else "nominatim"
    placed = 0
    for store_id, shop, _rule in osm.match(stores, shops):
        placed += db.set_store_location(store_id, shop.lat, shop.lng, source=source)
    log.info("OpenStreetMap: %d chain shops, %d stores placed", len(shops), placed)


def place_town_centres(db: Database, geocoder: geo.Geocoder) -> None:
    """Town centres for towns whose stores have no pin yet: without one the town is missing from the app's city list
    and its stores cannot be chosen. Cheap (one request per town, once)."""
    missing = db.missing_columns(CITY_CENTRE_COLUMNS)
    if missing:
        log.error("the database is missing %s; towns without pinned stores stay out of the city list", ", ".join(missing))
        return
    # Chains with no pinned store at all (a small regional chain) are steered by the towns already placed for them.
    placed: dict[str, list[tuple[float, float]]] = {}
    found = 0
    # Towns with a hint first, so a chain without pins gets one from them before its other towns are looked up.
    for city, chains, near in sorted(db.cities_missing_centre(), key=lambda row: row[2] is None):
        if near is None:
            points = [p for chain in chains for p in placed.get(chain, [])]
            near = (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)) if points else None
        point = geocoder.city_centroid(city, near)
        if not point:
            log.info("no town centre found for %s", city)
            continue
        db.set_city_centre(city, *point)
        for chain in chains:
            placed.setdefault(chain, []).append(point)
        found += 1
    if found:
        log.info("town centres: %d towns added to the city list", found)


def place_from_broshura(db: Database) -> None:
    """Stores still without a point take the one on their Broshura.bg store page (see broshura.py).

    Store lists change slowly and the pages are heavy (~150 KB each), so this runs once a week: on
    BROSHURA_WEEKDAY (0 = Monday, default 6 = Sunday), or on every run with BROSHURA_STORES=always."""
    mode = os.getenv("BROSHURA_STORES", "weekly")
    if mode == "0" or not db.allows_location_source("broshura"):
        return
    if mode != "always" and datetime.now(UTC).weekday() != int(os.getenv("BROSHURA_WEEKDAY", "6")):
        return
    stores = [osm.StoreRef(*row) for row in db.stores_for_matching()]
    with PoliteClient() as client:
        shops = broshura.fetch_shops(stores, client, max_pages=int(os.getenv("BROSHURA_MAX_PER_RUN", "600")))
    placed = 0
    for store_id, shop, _rule in osm.match(stores, shops):
        placed += db.set_store_location(store_id, shop.lat, shop.lng, source="broshura")
    log.info("Broshura.bg: %d store pages with a point, %d stores placed", len(shops), placed)


def locate_stores(db: Database) -> None:
    """Puts stores on the map: Google Places when GOOGLE_MAPS_API_KEY is set, OpenStreetMap otherwise."""
    places = None
    key = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
    if key and not db.tracks_locations:
        log.error("GOOGLE_MAPS_API_KEY is set but the database is missing %s; Google Places skipped",
                  ", ".join(db.missing_columns(PLACES_COLUMNS)))
    elif key:
        places = geo.PlacesLocator(key, max_requests=int(os.getenv("GOOGLE_PLACES_MAX_PER_RUN", "400")))
    geocoder = geo.Geocoder(max_requests=int(os.getenv("GEOCODE_MAX_PER_RUN", "250")))
    try:
        place_town_centres(db, geocoder)
        place_from_openstreetmap(db, geocoder)
        place_from_broshura(db)
        if places:
            refreshed = gone = 0
            for store_id, place_id in db.google_points_due(places.remaining, geo.PLACES_REFRESH_DAYS):
                result = places.refresh(place_id)
                if result is False:
                    db.forget_google_place(store_id)
                    gone += 1
                elif result and db.set_store_location(store_id, *result, source="google", place_id=place_id):
                    refreshed += 1
            log.info("Google Places: %d points refreshed, %d places gone", refreshed, gone)
        found = 0
        for store_id, chain_name, address, city, chain, same_city in db.stores_missing_location(
            limit=int(os.getenv("GEOCODE_STORES_PER_RUN", "120")), focus_ekatte=os.getenv("FOCUS_EKATTE", geo.VARNA_EKATTE)
        ):
            hit = places.locate(chain, chain_name, address, city) if places else None
            if hit:
                place_id, lat, lng = hit
                if db.set_store_location(store_id, lat, lng, source="google", place_id=place_id):
                    found += 1
                    continue
                log.info("Google place %s for %s, %s already belongs to another store", place_id, address, city)
            loc = geocoder.locate(chain_name, address, city, chain_stores_in_city=same_city)
            if loc and not db.set_store_location(store_id, *loc):
                log.info("geocoding %s, %s gave a point another %s store already has; left empty", address, city, chain_name)
        if places:
            log.info("Google Places: %d stores placed, %d requests left", found, places.remaining)
    finally:
        geocoder.close()
        if places:
            places.close()
    if db.tracks_locations:
        # Google's terms: no cached coordinates older than 30 days, whether or not a key is still configured.
        cleared = db.clear_expired_google_points(geo.PLACES_MAX_CACHE_DAYS)
        if cleared:
            log.warning("cleared %d Google points older than %d days (could not refresh them)", cleared,
                        geo.PLACES_MAX_CACHE_DAYS)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", default=os.getenv("SCRAPER_SOURCES", "tinyfish"))
    parser.add_argument("--dry-run", action="store_true", help="parse and map, but do not write to the database")
    parser.add_argument("--check-config", action="store_true", help="check restricted DB identity/schema without writes or scraping")
    args = parser.parse_args(argv)
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if args.check_config:
        return check_configuration()
    return run([s.strip() for s in args.sources.split(",") if s.strip()], dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
