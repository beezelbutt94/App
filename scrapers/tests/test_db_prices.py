"""Database writes against a real Postgres with the migrations applied (CI "database" job).

Skipped unless KOSHIYAM_TEST_DATABASE_URL points at such a database.
"""

import os
from datetime import date
from decimal import Decimal

import pytest

from koshiyam_scrapers.db import Database, PriceRow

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
