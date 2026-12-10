import os
from dataclasses import replace
from datetime import datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from koshiyam_scrapers.db import Database
from koshiyam_scrapers.kaufland_items import HELD, SHELF
from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.normalize import parse_pack_size
from koshiyam_scrapers.pipeline import build_batch

DAY = datetime.now(ZoneInfo("Europe/Sofia")).date()
MATCHER = IngredientMatcher()


def offer(code):
    return RawOffer("kaufland", "kzp_open_data", code, SHELF[code].name,
                    Decimal("1.50"), None, DAY, DAY, store_external_id="BG999990")


@pytest.mark.parametrize("code", SHELF)
def test_reused_code_gets_separate_identity_without_inheriting_manual_reviews(code):
    item = SHELF[code]
    o = offer(code)
    batch = build_batch([o], MATCHER, {code: ("eggs", 10, "pc", "manual")})
    scoped = "kzp:" + code
    product = batch.products[("kaufland", scoped)]
    assert product.normalized_by_rules and not product.is_low_quality
    assert (product.ingredient_id, product.pack_size, product.pack_unit, product.sold_by_weight) == (
        item.ingredient, item.size, item.unit, item.loose)
    assert len(batch.prices) == 1
    assert batch.prices[0].product_code == scoped and batch.prices[0].observed_name == item.name
    assert batch.prices[0].valid_from == o.valid_from and batch.prices[0].store_external_id == o.store_external_id
    assert not build_batch([o], MATCHER, {scoped: ("eggs", 10, "pc", "ai")}).prices
    changed = replace(o, name=item.name + " нов")
    for rows in ([changed], [o, changed], [replace(o, store_external_id=None)],
                 [replace(o, product_code=scoped)], [replace(o, product_code=scoped, source="scraper")]):
        assert not build_batch(rows, MATCHER).prices


def test_uncertain_bulk_sizes_and_held_codes_are_unpriced():
    assert parse_pack_size("Маслини Каламата Джъмбо 181/260,13кг") is None
    assert parse_pack_size("Черни Маслини Колосал 121/140, 2,5кг") is None
    for code in HELD:
        assert not build_batch([replace(offer("09700011"), product_code=code)], MATCHER).prices


DSN = os.getenv("KOSHIYAM_TEST_DATABASE_URL")


@pytest.mark.skipif(not DSN, reason="requires a disposable database")
def test_scoped_price_is_idempotent_and_rechecks_persisted_pack_and_source():
    raw = offer("00101214")
    batch = build_batch([raw], MATCHER)
    price = batch.prices[0]
    product = batch.products[("kaufland", price.product_code)]
    db = Database(DSN)
    try:
        # Exercise the real merge in one rollback-only transaction. No sample
        # prices or products should survive, even if an assertion fails.
        with db.conn.transaction(force_rollback=True):
            real = db.conn

            class TransactionConnection:
                def cursor(self):
                    return real.cursor()

                def commit(self):
                    # Writer calls commit between stages, dropping temp tables.
                    real.execute("drop table if exists pg_temp.stage_stores, pg_temp.stage_products, pg_temp.stage_prices")

            db.conn = TransactionConnection()
            try:
                assert db.upsert_stores(batch.stores.values()) == 1
                assert db.upsert_products([product]) == 1
                assert db.upsert_products([product]) == 0
                assert db.upsert_products([replace(product, pack_size=2)]) == 0
                assert db.write_prices([price]) == (1, 0, 1)
                assert db.write_prices([price]) == (0, 1, 1)
                assert db.write_prices([replace(price, observed_name=None),
                                        replace(price, store_external_id=None),
                                        replace(price, source="scraper")]) == (0, 0, 0)
                for change in ("pack_size=2", "pack_size=1,is_low_quality=true",
                               "is_low_quality=false,ingredient_id='eggs'"):
                    real.execute("update public.products set " + change
                                 + " where chain_code='kaufland' and external_code=%s", (product.code,))
                    assert db.write_prices([price]) == (0, 0, 0)
            finally:
                db.conn = real
    finally:
        db.close()
