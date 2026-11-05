from __future__ import annotations

import pytest

from koshiyam_scrapers.promotion_cache_db import PromotionParseCache
from koshiyam_scrapers.promotion_hash import FlyerItem, text_digest

URL = "https://www.lidl.bg/"


class Cursor:
    def __init__(self, owner):
        self.owner = owner

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None

    def execute(self, sql, args):
        self.owner.commands.append((sql, args))

    def fetchall(self):
        return [("a" * 64, {"product_name": "Example"})]


class Connection:
    def __init__(self):
        self.commands = []
        self.commits = 0

    def cursor(self):
        return Cursor(self)

    def commit(self):
        self.commits += 1


def test_read_200_digests_in_one_query_and_no_empty_call():
    conn = Connection()
    store = PromotionParseCache(conn)
    assert store.lookup([]) == {}
    rows = store.lookup(["a" * 64])
    assert rows == {"a" * 64: {"product_name": "Example"}}
    assert len(conn.commands) == 1
    assert "where digest = any" in conn.commands[0][0]
    with pytest.raises(ValueError):
        store.lookup(["a" * 64] * 201)


def test_bulk_upsert_is_single_sql_statement_and_never_touches_canonical_prices():
    conn = Connection()
    store = PromotionParseCache(conn)
    raw = FlyerItem("lidl", URL, "  бисквити 1.99 евро ")
    key = text_digest(retailer=raw.retailer, source_url=raw.url, language=raw.language, raw=raw.text)
    store.save({key: (raw, {"product_name": "бисквити"})})
    assert len(conn.commands) == 1
    sql, params = conn.commands[0]
    assert "jsonb_to_recordset" in sql
    assert "on conflict (digest) do nothing" in sql
    assert "public.products" not in sql
    assert "public.prices" not in sql
    assert conn.commits == 1
    assert len(params) == 1


def test_read_cache_hit_is_a_single_telemetry_update():
    conn = Connection()
    cache = PromotionParseCache(conn)
    cache.mark_reused(["a" * 64, "b" * 64])
    assert len(conn.commands) == 1
    assert "reuse_count = reuse_count + 1" in conn.commands[0][0]
    assert conn.commits == 1
