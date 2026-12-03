"""Database writes against a real Postgres with the migrations applied (CI "database" job).

Skipped unless KOSHIYAM_TEST_DATABASE_URL points at such a database.
"""

import os
from dataclasses import replace
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from koshiyam_scrapers.db import Database, PriceRow, ProductRow

DSN = os.getenv("KOSHIYAM_TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="needs KOSHIYAM_TEST_DATABASE_URL")


@pytest.fixture
def db():
    database = Database(DSN)
    with database.conn.cursor() as cur:
        cur.execute("insert into public.stores (chain_code, external_id, name) values ('kaufland', 'test-k1', 'Kaufland Test')"
                    " on conflict (chain_code, external_id) do nothing")
        cur.execute("insert into public.products (chain_code, external_code, raw_name, ingredient_id, pack_size, pack_unit)"
                    " values ('kaufland', 'test-p1', 'Картофи на кг', 'potatoes', 1, 'kg')"
                    " on conflict (chain_code, external_code) do nothing")
        cur.execute("delete from public.prices where product_id = (select id from public.products where external_code = 'test-p1')")
    database.conn.commit()
    yield database
    database.close()


def _row(price: str, promo: str | None) -> PriceRow:
    return PriceRow("kaufland", "test-p1", "test-k1", Decimal(price), Decimal(promo) if promo else None,
                    date(2026, 11, 2), date(2026, 11, 3), "kzp_open_data")


@pytest.mark.parametrize("method", ["ai", "manual", "rules", None])
def test_reused_kaufland_code_cannot_change_identity_or_append_prices(db, method):
    code = "9999901202602"
    original = ProductRow("kaufland", code, "Test Картофи 1кг", "potatoes", 1, "kg", 90, False, None, None)
    # write_prices counts current observations using the database's Sofia date.
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    price = replace(_row("2.10", None), product_code=code, valid_from=today, valid_to=today,
                    observed_name=original.name)
    try:
        assert db.upsert_products([original]) == 1
        assert db.write_prices([price]) == (1, 0, 1)
        with db.conn.cursor() as cur:
            cur.execute("update public.products set normalized_by=%s where chain_code='kaufland' and external_code=%s",
                        (method, code))
        db.conn.commit()
        other = replace(original, name="Test Яйца 6 бр.", ingredient_id="eggs", pack_unit="pc", pack_size=6)
        assert db.upsert_products([other]) == 0
        assert db.write_prices([replace(price, observed_name=other.name, price_eur=Decimal("3.10"))]) == (0, 0, 0)
        assert db.write_prices([replace(price, observed_name="TEST   Картофи 1кг")]) == (0, 1, 1)
        with db.conn.cursor() as cur:
            cur.execute("select p.raw_name, p.ingredient_id, r.price_eur, p.normalized_by from public.products p"
                        " join public.prices r on r.product_id=p.id where chain_code='kaufland' and external_code=%s",
                        (code,))
            assert cur.fetchall() == [(original.name, "potatoes", Decimal("2.10"), method)]
    finally:
        db.conn.rollback()
        with db.conn.cursor() as cur:
            cur.execute("delete from public.products where chain_code='kaufland' and external_code=%s", (code,))
        db.conn.commit()


def test_duplicate_rows_in_one_feed_are_written_once(db):
    # Production, 2 Nov: Kaufland's KZP file listed a product twice for the same store and day, and the whole chain
    # failed with "ON CONFLICT DO UPDATE command cannot affect row a second time".
    written, _ = db.insert_prices([_row("2.10", None), _row("2.10", "1.80")])
    assert written == 1
    with db.conn.cursor() as cur:
        cur.execute("select price_eur, promo_price_eur from public.prices pr join public.products p on p.id = pr.product_id"
                    " where p.external_code = 'test-p1'")
        assert cur.fetchall() == [(Decimal("2.10"), Decimal("1.80"))]  # the offer, not the shelf price


def test_run_counts_current_persisted_prices_once(db):
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    current = replace(_row("2.10", None), valid_from=today, valid_to=today)
    future = replace(current, valid_from=today + timedelta(days=1), valid_to=today + timedelta(days=3))
    expired = replace(current, valid_from=today - timedelta(days=2), valid_to=today - timedelta(days=1))
    long_flyer = replace(current, source="scraper", valid_from=today - timedelta(days=16))
    old_snapshot = replace(long_flyer, source="kzp_open_data")
    open_ended = replace(long_flyer, valid_from=today - timedelta(days=17), valid_to=None)
    rows = [current, current, future, expired, long_flyer, old_snapshot, open_ended,
            replace(current, store_external_id="__missing_store__")]
    assert db.write_prices(rows) == (6, 0, 2)
    assert db.write_prices(rows) == (0, 6, 2)
    with db.conn.cursor() as cur:
        cur.execute("update public.prices set quarantined=true where product_id = "
                    "(select id from public.products where chain_code='kaufland' and external_code='test-p1')")
    db.conn.commit()
    assert db.write_prices(rows) == (0, 6, 0)


def test_current_offers_keeps_only_explicit_long_kaufland_promotions(db):
    with db.conn.cursor() as cur:
        cur.execute("select id from public.products where chain_code='kaufland' and external_code='test-p1'")
        pid = cur.fetchone()[0]
        cur.execute("select id from public.stores where chain_code='kaufland' and external_id='test-k1'")
        sid = cur.fetchone()[0]
        for source, end_offset, quarantined, visible in [
            ("scraper", 0, False, True), ("kzp_open_data", 3, False, False),
            ("scraper", None, False, False), ("scraper", -1, False, False), ("scraper", 3, True, False),
        ]:
            cur.execute("delete from public.prices where product_id=%s", (pid,))
            cur.execute("insert into public.prices(product_id,valid_from,valid_to,price_eur,source,quarantined)"
                        " values (%s,current_date-16,current_date+%s::int,2.50,%s,%s)",
                        (pid, end_offset, source, quarantined))
            cur.execute("select exists(select from public.current_offers(array[%s]::uuid[],current_date)"
                        " where product_id=%s)", (sid, pid))
            assert cur.fetchone()[0] is visible
    db.conn.rollback()


def test_towns_without_pinned_stores_get_a_centre_and_join_the_city_list(db):
    with db.conn.cursor() as cur:
        cur.execute("delete from public.city_centroids where city = 'Тестово Поле'")
        cur.execute("insert into public.stores (chain_code, external_id, name, city) values"
                    " ('patsoni', 'test-town-1', 'ТЕСТОВО ПОЛЕ - център', 'Тестово Поле')"
                    " on conflict (chain_code, external_id) do nothing")
    db.conn.commit()
    missing = {city: (chains, near) for city, chains, near in db.cities_missing_centre(limit=500)}
    assert missing["Тестово Поле"][0] == ["patsoni"]
    db.set_city_centre("Тестово Поле", 43.9, 26.1)
    assert "Тестово Поле" not in {city for city, _, _ in db.cities_missing_centre(limit=500)}
    with db.conn.cursor() as cur:
        cur.execute("select lat, lng from public.store_cities() where city = 'Тестово Поле'")
        assert cur.fetchone() == (43.9, 26.1)
    db.conn.rollback()


def test_unseeded_ingredient_does_not_abort_other_product_prices(db):
    """A newer matcher must not violate an older production catalog's FK.

    The raw product is preserved as unmapped until its reviewed catalog
    migration lands. Genuine seeded mappings remain intact.
    """
    codes = ["test-fk-known-20261125", "test-fk-unmapped-20261125"]
    missing_id = "__koshiyam_unseeded_test_ingredient__"
    try:
        with db.conn.cursor() as cur:
            cur.execute("select 1 from public.ingredients where id = %s", (missing_id,))
            assert cur.fetchone() is None
        count = db.upsert_products([
            ProductRow("kaufland", codes[0], "Картофи 1 кг", "potatoes", 1.0, "kg", 95, False, None, None),
            ProductRow("kaufland", codes[1], "Непознат продукт", missing_id, 1.0, "kg", 95, False, None, None),
        ])
        assert count == 2
        with db.conn.cursor() as cur:
            cur.execute(
                "select external_code, ingredient_id, normalized_by from public.products"
                " where chain_code = 'kaufland' and external_code = any(%s) order by external_code",
                (codes,),
            )
            assert cur.fetchall() == [
                (codes[0], "potatoes", "rules"),
                (codes[1], None, None),
            ]

        prices = [
            PriceRow("kaufland", code, "test-k1", Decimal("2.10"), Decimal("1.80"),
                     date(2026, 11, 25), date(2026, 11, 26), "kzp_open_data")
            for code in codes
        ]
        # Exercise the next ingestion step, not just the products upsert. Unknown
        # mappings stay quarantined; they must neither abort nor count as prices.
        assert db.insert_prices(prices) == (1, 0)
        with db.conn.cursor() as cur:
            cur.execute(
                "select p.external_code, pr.price_eur, pr.promo_price_eur, pr.source::text"
                " from public.prices pr join public.products p on p.id = pr.product_id"
                " where p.chain_code = 'kaufland' and p.external_code = any(%s)",
                (codes,),
            )
            assert cur.fetchall() == [(codes[0], Decimal("2.10"), Decimal("1.80"), "kzp_open_data")]
            cur.execute(
                "select raw_name, normalized_at from public.products"
                " where chain_code = 'kaufland' and external_code = %s",
                (codes[1],),
            )
            assert cur.fetchone() == ("Непознат продукт", None)
        assert db.insert_prices(prices) == (0, 1)

        # Once a reviewed catalog/matcher supplies a real ID, the preserved raw
        # product can resume normal ingestion without recreating its identity.
        db.upsert_products([
            ProductRow("kaufland", codes[1], "Непознат продукт", "potatoes", 1.0, "kg", 95, False, None, None),
        ])
        assert db.insert_prices(prices) == (1, 1)
        with db.conn.cursor() as cur:
            cur.execute(
                "select count(*) from public.prices pr join public.products p on p.id = pr.product_id"
                " where p.chain_code = 'kaufland' and p.external_code = any(%s)",
                (codes,),
            )
            assert cur.fetchone()[0] == 2
    finally:
        db.conn.rollback()
        with db.conn.cursor() as cur:
            cur.execute(
                "delete from public.products where chain_code = 'kaufland' and external_code = any(%s)",
                (codes,),
            )
        db.conn.commit()
