"""Database writes against a real Postgres with the migrations applied (CI "database" job).

Skipped unless KOSHIYAM_TEST_DATABASE_URL points at such a database.
"""

import os
from datetime import date
from decimal import Decimal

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


def test_duplicate_rows_in_one_feed_are_written_once(db):
    # Production, 2 Nov: Kaufland's KZP file listed a product twice for the same store and day, and the whole chain
    # failed with "ON CONFLICT DO UPDATE command cannot affect row a second time".
    written, _ = db.insert_prices([_row("2.10", None), _row("2.10", "1.80")])
    assert written == 1
    with db.conn.cursor() as cur:
        cur.execute("select price_eur, promo_price_eur from public.prices pr join public.products p on p.id = pr.product_id"
                    " where p.external_code = 'test-p1'")
        assert cur.fetchall() == [(Decimal("2.10"), Decimal("1.80"))]  # the offer, not the shelf price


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
