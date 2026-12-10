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
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from . import broshura, geo, osm, staged_ingestion
from .db import Database
from .http import PoliteClient
from .matcher import IngredientMatcher
from .models import RawOffer
from .pipeline import build_batch
from .sources import billa, kaufland, kzp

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
            written, unchanged, current = db.write_prices(batch.prices)
        else:
            written, unchanged = len(batch.prices), 0
            today = datetime.now(ZoneInfo("Europe/Sofia")).date()
            oldest = today - timedelta(days=14)  # same lookback as public.current_offers
            current = len({
                (p.chain, p.product_code, p.store_external_id, p.valid_from, p.source)
                for p in batch.prices
                if p.valid_from <= today and (p.valid_to is None or today <= p.valid_to)
                and (p.valid_from >= oldest or (p.chain == "kaufland" and p.source == "scraper" and p.valid_to is not None))
            })
        floor = min_mapped if min_mapped is not None else MIN_MAPPED_PRICES.get(chain, 1)
        status = "ok" if current >= floor else "degraded"
        log.info("%s/%s: %d offers, %d products, %d stores, %d prices written, %d unchanged, %d current, %.1f MB (%s)",
                 source, chain, batch.offers_seen, len(batch.products), len(batch.stores), written, unchanged, current,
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


def run(sources: list[str], dry_run: bool = False, *, kaufland_only: bool = False, kzp_only: bool = False) -> int:
    if kaufland_only:
        sources = ["kzp", "kaufland"]
    elif kzp_only:
        sources = ["kzp"]
    scoped = kaufland_only or kzp_only
    if "tinyfish" in sources:
        if sources != ["tinyfish"]:
            log.error("Never mix AI staging with a canonical price writer in one ingestion process")
            return 2
        # No DATABASE_URL or owner credential; only the isolated Edge staging boundary.
        return staged_ingestion.run_staged(dry_run=dry_run)
    dsn = os.getenv("DATABASE_URL")
    if not dry_run and not dsn:
        log.error("DATABASE_URL is not set")
        return 2
    db = None if dry_run else Database(dsn, host=os.getenv("DATABASE_HOST_OVERRIDE", "").strip() or None)
    if db:
        if scoped:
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
        finder_stores = []
        if "kzp" in sources or "kaufland" in sources:
            # Both feeds use these branch IDs. A failed finder must never create a chain-wide price.
            try:
                finder_stores = kaufland.fetch_stores(client)
                if db:
                    db.upsert_stores(finder_stores)
                log.info("Kaufland: %d stores", len(finder_stores))
            except Exception:
                log.exception("Kaufland store list failed")
                failures += 1
        if "kzp" in sources:
            # One download feeds every chain present in the archive; its size is split across them.
            requested_chains = {"kaufland"} if kaufland_only else set(kzp.CHAIN_FILE_PREFIXES)
            try:
                before = client.bytes_downloaded
                day, offers = kzp.fetch(client, chains=requested_chains)
                by_chain: dict[str, list[RawOffer]] = {}
                for offer in offers:
                    by_chain.setdefault(offer.chain, []).append(offer)
                unexpected = by_chain.keys() - requested_chains
                if unexpected:
                    raise ValueError(f"Unexpected chains in KZP archive {day}: {sorted(unexpected)}")
                for missing_chain in sorted(requested_chains - by_chain.keys()):
                    message = f"KZP archive {day} contains no offers for {missing_chain}"
                    log.error("%s", message)
                    failures += 1
                    if db:
                        db.finish_run(db.start_run("kzp", missing_chain), "failed", 0, message)
                log.info("KZP archive %s: chains %s", day, sorted(by_chain))
                share = (client.bytes_downloaded - before) // max(1, len(by_chain))
                for chain, chain_offers in by_chain.items():
                    if chain == "kaufland":
                        jobs.append(("kzp", chain, lambda o=chain_offers: kzp.kaufland_store_offers(o, finder_stores), share))
                    else:
                        jobs.append(("kzp", chain, lambda o=chain_offers: o, share))
            except Exception as exc:
                log.exception("KZP download failed")
                failures += 1
                if db:
                    for chain in sorted(requested_chains):
                        db.finish_run(db.start_run("kzp", chain), "failed", 0, str(exc))
        if "kaufland" in sources:
            jobs.append(("scraper", "kaufland", lambda: kaufland.fetch(client, stores=finder_stores), 0))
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
                if _ingest(db, source, chain, produce, matcher, client, prefetched) != "ok":
                    if scoped or source == "kzp":
                        failures += 1
                    if source == "scraper":
                        not_ok.add(chain)
            except Exception:  # noqa: BLE001 — already logged and recorded in scraper_runs
                failures += 1
                if source == "scraper":
                    not_ok.add(chain)

        failures += ingest_deals(db, sources, not_ok, matcher, client)

    if db and scoped:
        for chain in sorted(requested_chains):
            quarantined = db.quarantine_chain_glitches(chain)
            log.info("%s glitch prices quarantined: %d", chain, quarantined)
        db.close()
    elif db:
        try:
            # Price safety first: a glitch price must be quarantined even when the store mapping below runs long.
            quarantined = db.quarantine_glitch_prices()
            if quarantined:
                log.warning("quarantined %d glitch prices (>80%% below their 30-day average)", quarantined)
            refreshed, pruned = db.refresh_baselines_and_prune()
            log.info("baseline prices refreshed: %d, old prices pruned: %d", refreshed, pruned)
            # TinyFish-only mode does not silently fall back to other scraping platforms. Existing verified
            # store/place IDs remain intact; optional official Google Places maintenance is a separate job.
            if "tinyfish" not in sources:
                try:
                    locate_stores(db)
                except Exception:  # best effort: stores keep their last known location
                    log.exception("store mapping failed; prices are already stored and checked")
        finally:
            db.close()
    return 1 if failures else 0


def ingest_deals(db: Database | None, sources: list[str], not_ok: set[str], matcher: IngredientMatcher,
                 client: PoliteClient) -> int:
    """Never let TinyFish/AI results bypass PR-001 staging into canonical prices.

    Legacy KZP/Kaufland/BILLA imports still use their source-specific deterministic
    writers. AI-only deals and failed-scraper fallbacks are deliberately NOT trusted.
    """
    if "deals" in sources or "tinyfish" in sources:
        log.error("Direct TinyFish catalog ingestion prohibited. Use --sources tinyfish staging mode.")
        return 1
    if not_ok:
        log.warning("No AI fallback for %s; unavailable source needs a verified recovery", ",".join(sorted(not_ok)))
    return 0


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
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--sources", default=os.getenv("SCRAPER_SOURCES", "tinyfish"))
    selection.add_argument("--kaufland-only", action="store_true",
                           help="refresh only Kaufland store reports and official offers, without global maintenance")
    selection.add_argument("--kzp-only", action="store_true",
                           help="refresh official daily prices for all supported chains without store maintenance")
    parser.add_argument("--dry-run", action="store_true", help="parse and map, but do not write to the database")
    args = parser.parse_args(argv)
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if args.kzp_only:
        return run(["kzp"], dry_run=args.dry_run, kzp_only=True)
    if args.kaufland_only:
        return run(["kzp", "kaufland"], dry_run=args.dry_run, kaufland_only=True)
    return run([s.strip() for s in args.sources.split(",") if s.strip()], dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
