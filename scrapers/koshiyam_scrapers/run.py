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

from . import geo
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
            matcher: IngredientMatcher, client: PoliteClient, prefetched_bytes: int = 0) -> None:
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
        status = "ok" if batch.mapped >= MIN_MAPPED_PRICES.get(chain, 1) else "degraded"
        log.info("%s/%s: %d offers, %d products, %d stores, %d prices written, %d unchanged, %.1f MB (%s)", source,
                 chain, batch.offers_seen, len(batch.products), len(batch.stores), written, unchanged,
                 traffic() / 1e6, status)
        if db and run_id is not None:
            db.finish_run(run_id, status, written, unchanged=unchanged, bytes_downloaded=traffic(),
                          via_proxy=client.via_proxy)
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
}


def run(sources: list[str], dry_run: bool = False) -> int:
    dsn = os.getenv("DATABASE_URL")
    if not dry_run and not dsn:
        log.error("DATABASE_URL is not set")
        return 2
    db = None if dry_run else Database(dsn)
    if db:
        missing = db.missing_columns(REQUIRED_COLUMNS)
        if missing:
            log.error("the database is missing %s; apply the migrations in supabase/migrations first", ", ".join(missing))
            db.close()
            return 2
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

        for source, chain, produce, prefetched in jobs:
            try:
                _ingest(db, source, chain, produce, matcher, client, prefetched)
            except Exception:  # noqa: BLE001 — already logged and recorded in scraper_runs
                failures += 1

    if db:
        geocoder = geo.Geocoder(max_requests=int(os.getenv("GEOCODE_MAX_PER_RUN", "250")))
        try:
            for store_id, chain_name, address, city, _chain, same_city in db.stores_missing_location(
                limit=int(os.getenv("GEOCODE_STORES_PER_RUN", "120")), focus_ekatte=os.getenv("FOCUS_EKATTE", geo.VARNA_EKATTE)
            ):
                loc = geocoder.locate(chain_name, address, city, chain_stores_in_city=same_city)
                if loc and not db.set_store_location(store_id, *loc):
                    log.info("geocoding %s, %s gave a point another %s store already has; left empty", address, city, chain_name)
        finally:
            geocoder.close()
        quarantined = db.quarantine_glitch_prices()
        if quarantined:
            log.warning("quarantined %d glitch prices (>80%% below their 30-day average)", quarantined)
        refreshed, pruned = db.refresh_baselines_and_prune()
        log.info("baseline prices refreshed: %d, old prices pruned: %d", refreshed, pruned)
        db.close()
    return 1 if failures else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sources", default=os.getenv("SCRAPER_SOURCES", "kzp,kaufland,billa"))
    parser.add_argument("--dry-run", action="store_true", help="parse and map, but do not write to the database")
    args = parser.parse_args(argv)
    logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"), format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    return run([s.strip() for s in args.sources.split(",") if s.strip()], dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
