"""Postgres writer (Supabase) using bulk COPY into staging tables, then set-based merges."""

from __future__ import annotations

import logging
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import date
from decimal import Decimal

import psycopg
from psycopg.types.json import Jsonb

from .kaufland_items import HELD, SCOPED, SHELF

log = logging.getLogger(__name__)


@dataclass
class ProductRow:
    chain: str
    code: str
    name: str
    ingredient_id: str | None
    pack_size: float | None
    pack_unit: str | None
    quality_score: int
    is_low_quality: bool
    low_quality_reason: str | None
    image_url: str | None
    normalized_by_rules: bool = True  # False when the mapping came from the AI structurer or a human
    sold_by_weight: bool = False  # priced per kg/l and weighed for the customer (counter, bulk, produce)


@dataclass
class StoreRow:
    chain: str
    external_id: str
    name: str
    address: str | None
    city: str | None
    ekatte: str | None
    lat: float | None = None
    lng: float | None = None


@dataclass
class PriceRow:
    chain: str
    product_code: str
    store_external_id: str | None
    price_eur: Decimal
    promo_price_eur: Decimal | None
    valid_from: date
    valid_to: date | None
    source: str
    loyalty_price_eur: Decimal | None = None
    observed_name: str | None = None


class Database:
    def __init__(self, dsn: str, *, host: str | None = None) -> None:
        # Keyword options override the DSN host without rewriting its credentials.
        options = {"host": host} if host else {}
        self.conn = psycopg.connect(dsn, autocommit=False, **options)
        # Set once the 20261028000500_store_places migration is in: points then record their source and age.
        self.tracks_locations = False

    def close(self) -> None:
        self.conn.close()

    def assert_ingestion_scope(self) -> None:
        """New ingestion may not run with an owner/bypass-RLS credential from a misconfigured secret."""
        with self.conn.cursor() as cur:
            cur.execute("select current_user, rolsuper, rolbypassrls from pg_roles where rolname = current_user")
            role = cur.fetchone()
        self.conn.rollback()
        if role != ("koshiyam_scraper", False, False):
            raise PermissionError("Ingestion requires the restricted koshiyam_scraper database role")

    def check_storage(self) -> None:
        """Early warning only. Never delete history or stop a run based on a quota estimate."""
        with self.conn.cursor() as cur:
            cur.execute("select pg_database_size(current_database()), pg_total_relation_size('public.prices')")
            total, prices = cur.fetchone()
        self.conn.rollback()
        log.info("Database size: %d bytes, prices including indexes: %d bytes", total, prices)
        if total >= 450_000_000:
            print("::warning::Database near or above the Free size allowance. Check billed usage and disk/WAL headroom.")

    # --- runs -----------------------------------------------------------------------------
    def start_run(self, source: str, chain: str | None) -> int:
        with self.conn.cursor() as cur:
            cur.execute("insert into public.scraper_runs (source, chain_code) values (%s, %s) returning id",
                        (source, chain))
            run_id = cur.fetchone()[0]
        self.conn.commit()
        return run_id

    def finish_run(self, run_id: int, status: str, rows: int, error: str | None = None, *,
                   unchanged: int = 0, bytes_downloaded: int = 0, via_proxy: bool = False) -> None:
        self.conn.rollback()  # discard any half-finished transaction from a failed source
        with self.conn.cursor() as cur:
            cur.execute(
                "update public.scraper_runs set finished_at = now(), status = %s, rows_ingested = %s, error = %s,"
                " rows_unchanged = %s, bytes_downloaded = %s, via_proxy = %s where id = %s",
                (status, rows, (error or "")[:2000] or None, unchanged, bytes_downloaded, via_proxy, run_id),
            )
        self.conn.commit()

    # --- reads ----------------------------------------------------------------------------
    def known_mappings(self, chain: str) -> dict[str, tuple[str | None, float | None, str | None, str | None]]:
        """(chain, code) -> (ingredient_id, pack_size, pack_unit, normalized_by) for already-normalised products."""
        with self.conn.cursor() as cur:
            cur.execute("select external_code, ingredient_id, pack_size, pack_unit, normalized_by"
                        " from public.products where chain_code = %s", (chain,))
            return {r[0]: (r[1], float(r[2]) if r[2] is not None else None, r[3], r[4]) for r in cur.fetchall()}

    def stores_missing_location(
        self, limit: int, focus_ekatte: str | None = None
    ) -> list[tuple[str, str, str | None, str | None, str, int]]:
        """Stores still without coordinates; those in the focus settlement (launch city) come first.
        The last column counts the chain's active stores in the same city."""
        with self.conn.cursor() as cur:
            cur.execute(
                "select s.id::text, c.name, s.address, s.city, s.chain_code,"
                " (select count(*) from public.stores o where o.chain_code = s.chain_code and o.is_active"
                "  and o.city is not distinct from s.city)::int"
                " from public.stores s"
                " join public.chains c on c.code = s.chain_code"
                " where s.lat is null and s.is_active"
                " order by (s.ekatte is not distinct from %s) desc, s.created_at limit %s",
                (focus_ekatte, limit),
            )
            return cur.fetchall()

    def missing_columns(self, required: dict[str, str]) -> list[str]:
        """Entries of {"table.column": migration} absent from the public schema, as "table.column (migration)"."""
        with self.conn.cursor() as cur:
            cur.execute(
                "select table_name || '.' || column_name from information_schema.columns where table_schema = 'public'"
                " and table_name || '.' || column_name = any(%s)",
                (list(required),),
            )
            present = {row[0] for row in cur.fetchall()}
        self.conn.rollback()
        return [f"{col} ({migration})" for col, migration in required.items() if col not in present]

    def cities_missing_centre(self, limit: int = 60) -> list[tuple[str, list[str], tuple[float, float] | None]]:
        """Towns with active stores but no pinned store and no known centre (missing from the app's city list):
        (normalised name, chains there, average point of those chains' pinned stores or None)."""
        with self.conn.cursor() as cur:
            cur.execute(
                r"""
                with norm as (
                  select s.chain_code, s.lat, s.lng,
                         initcap(btrim(regexp_replace(s.city, '^\s*(гр\.|с\.|град)\s*', '', 'i'))) as city
                  from public.stores s where s.is_active and s.city is not null
                ), missing as (
                  select city, array_agg(distinct chain_code order by chain_code) chains from norm where city <> ''
                  group by city having count(lat) = 0
                )
                select m.city, m.chains, avg(n.lat), avg(n.lng)
                from missing m
                left join public.city_centroids cc on cc.city = m.city
                left join norm n on n.chain_code = any(m.chains) and n.lat is not null
                where cc.city is null
                group by m.city, m.chains
                order by m.city
                limit %s
                """,
                (limit,),
            )
            rows = [(city, chains, (lat, lng) if lat is not None else None) for city, chains, lat, lng in cur.fetchall()]
        self.conn.rollback()
        return rows

    def set_city_centre(self, city: str, lat: float, lng: float) -> None:
        with self.conn.cursor() as cur:
            cur.execute(
                "insert into public.city_centroids (city, lat, lng) values (%s, %s, %s)"
                " on conflict (city) do update set lat = excluded.lat, lng = excluded.lng, updated_at = now()",
                (city, lat, lng),
            )
        self.conn.commit()

    def set_store_location(self, store_id: str, lat: float, lng: float, source: str = "nominatim",
                           place_id: str | None = None) -> bool:
        """Saves the point unless another store of the same chain already sits on it (a street or town centroid,
        not this store), or another store already has this Google place; returns whether it was saved."""
        with self.conn.cursor() as cur:
            if self.tracks_locations:
                cur.execute(
                    "update public.stores s set lat = %s, lng = %s, location_source = %s, located_at = now(),"
                    " google_place_id = coalesce(%s, s.google_place_id)"
                    " where s.id = %s and not exists ("
                    "  select 1 from public.stores o where o.id <> s.id and ((o.chain_code = s.chain_code"
                    "  and o.lat = %s and o.lng = %s) or (%s::text is not null and o.google_place_id = %s)))",
                    (lat, lng, source, place_id, store_id, lat, lng, place_id, place_id),
                )
            else:
                cur.execute(
                    "update public.stores s set lat = %s, lng = %s where s.id = %s and not exists ("
                    " select 1 from public.stores o where o.chain_code = s.chain_code and o.id <> s.id"
                    " and o.lat = %s and o.lng = %s)",
                    (lat, lng, store_id, lat, lng),
                )
            saved = cur.rowcount == 1
        self.conn.commit()
        return saved

    def stores_for_matching(self) -> list[tuple[str, str, str | None, str | None, float | None, float | None]]:
        """(id, chain, city, address, lat, lng) of every active store: placed ones claim their shop, the rest wait."""
        with self.conn.cursor() as cur:
            cur.execute("select id::text, chain_code, city, address, lat, lng from public.stores where is_active")
            return cur.fetchall()

    def vault_secret(self, name: str) -> str | None:
        """A secret kept in Supabase Vault (e.g. the TinyFish key), or None when it is missing or not readable."""
        # The price job's own role (koshiyam_scraper) may read only this one secret, through public.scraper_secret;
        # an owner connection reads Vault directly.
        for query in ("select public.scraper_secret(%s)", "select decrypted_secret from vault.decrypted_secrets where name = %s"):
            try:
                with self.conn.cursor() as cur:
                    cur.execute(query, (name,))
                    row = cur.fetchone()
                return row[0] if row and row[0] else None
            except Exception as exc:  # noqa: BLE001 — no Vault on this database, or no right to read it
                self.conn.rollback()
                last = exc
        log.warning("Vault secret %s not readable: %s", name, last)
        return None

    def allows_location_source(self, source: str) -> bool:
        """Whether stores.location_source accepts this value (20261028000600 adds 'osm')."""
        with self.conn.cursor() as cur:
            cur.execute("select pg_get_constraintdef(oid) from pg_constraint"
                        " where conrelid = 'public.stores'::regclass and conname = 'stores_location_source_check'")
            row = cur.fetchone()
        return bool(row) and f"'{source}'" in row[0]

    def google_points_due(self, limit: int, refresh_days: int) -> list[tuple[str, str]]:
        """(store id, place id) of Google points about to pass the cache limit, and of places whose point was
        cleared; a Place Details call is cheaper than searching again."""
        with self.conn.cursor() as cur:
            cur.execute(
                "select id::text, google_place_id from public.stores where is_active and google_place_id is not null"
                " and (lat is null or (location_source = 'google' and located_at < now() - make_interval(days => %s)))"
                " order by located_at nulls first limit %s",
                (refresh_days, limit),
            )
            return cur.fetchall()

    def forget_google_place(self, store_id: str) -> None:
        """The place is gone or closed: drop it and any point it gave."""
        with self.conn.cursor() as cur:
            cur.execute(
                "update public.stores set google_place_id = null,"
                " lat = case when location_source = 'google' then null else lat end,"
                " lng = case when location_source = 'google' then null else lng end,"
                " location_source = case when location_source = 'google' then null else location_source end"
                " where id = %s",
                (store_id,),
            )
        self.conn.commit()

    def clear_expired_google_points(self, max_days: int) -> int:
        """Google points older than the terms allow (30 days); the place ID stays so the next run can refresh it."""
        with self.conn.cursor() as cur:
            cur.execute(
                "update public.stores set lat = null, lng = null, location_source = null, located_at = null"
                " where location_source = 'google' and located_at < now() - make_interval(days => %s)",
                (max_days,),
            )
            cleared = cur.rowcount
        self.conn.commit()
        return cleared

    # --- writes ---------------------------------------------------------------------------
    def upsert_stores(self, stores: Iterable[StoreRow]) -> int:
        rows = list({(s.chain, s.external_id): s for s in stores}.values())
        if not rows:
            return 0
        with self.conn.cursor() as cur:
            cur.execute("create temp table stage_stores (chain text, external_id text, name text, address text,"
                        " city text, ekatte text, lat double precision, lng double precision) on commit drop")
            with cur.copy("copy stage_stores from stdin") as copy:
                for s in rows:
                    copy.write_row((s.chain, s.external_id, s.name, s.address, s.city, s.ekatte, s.lat, s.lng))
            cur.execute(
                """
                insert into public.stores (chain_code, external_id, name, address, city, ekatte, lat, lng)
                select chain, external_id, name, address, city, ekatte, lat, lng from stage_stores
                on conflict (chain_code, external_id) do update
                  set name = excluded.name,
                      address = coalesce(excluded.address, public.stores.address),
                      city = coalesce(excluded.city, public.stores.city),
                      ekatte = coalesce(excluded.ekatte, public.stores.ekatte),
                      lat = coalesce(excluded.lat, public.stores.lat),
                      lng = coalesce(excluded.lng, public.stores.lng),
                      is_active = true
                """
            )
            count = cur.rowcount
            if self.tracks_locations:
                # The retailer's own point wins over any looked-up one.
                cur.execute(
                    "update public.stores s set location_source = 'retailer', located_at = now()"
                    " from stage_stores st where s.chain_code = st.chain and s.external_id = st.external_id"
                    " and st.lat is not null and s.location_source is distinct from 'retailer'"
                )
        self.conn.commit()
        return count

    def upsert_products(self, products: Iterable[ProductRow]) -> int:
        rows = list({(p.chain, p.code): p for p in products}.values())
        if not rows:
            return 0
        with self.conn.cursor() as cur:
            cur.execute(
                "create temp table stage_products (chain text, code text, name text, ingredient_id text,"
                " pack_size numeric, pack_unit text, quality_score smallint, is_low_quality boolean,"
                " low_quality_reason text, image_url text, sold_by_weight boolean) on commit drop"
            )
            with cur.copy("copy stage_products from stdin") as copy:
                for p in rows:
                    if p.chain == "kaufland" and p.code.startswith("kzp:"):
                        item = SCOPED.get(p.code)
                        if not item or p.is_low_quality or (
                            p.name, p.ingredient_id, p.pack_size, p.pack_unit, p.sold_by_weight
                        ) != (item.name, item.ingredient, item.size, item.unit, item.loose):
                            continue
                    copy.write_row((p.chain, p.code, p.name, p.ingredient_id, p.pack_size, p.pack_unit,
                                    p.quality_score, p.is_low_quality, p.low_quality_reason, p.image_url,
                                    p.sold_by_weight))
            # Rule-based mapping never overwrites an AI or manual mapping.
            cur.execute(
                """
                insert into public.products (chain_code, external_code, raw_name, ingredient_id, pack_size, pack_unit,
                                             quality_score, is_low_quality, low_quality_reason, image_url,
                                             sold_by_weight, normalized_by, normalized_at)
                select st.chain, st.code, st.name, ing.id, st.pack_size, st.pack_unit,
                       st.quality_score, st.is_low_quality, st.low_quality_reason, st.image_url,
                       st.sold_by_weight,
                       case when ing.id is not null then 'rules' end,
                       case when ing.id is not null then now() end
                from stage_products st
                left join public.ingredients ing on ing.id = st.ingredient_id
                where st.chain <> 'kaufland' or st.code not like 'kzp:%' or ing.id is not null
                on conflict (chain_code, external_code) do update
                  set raw_name = excluded.raw_name,
                      image_url = coalesce(excluded.image_url, public.products.image_url),
                      ingredient_id = case when public.products.normalized_by in ('ai', 'manual')
                                           then public.products.ingredient_id else excluded.ingredient_id end,
                      pack_size = case when public.products.normalized_by in ('ai', 'manual')
                                       then public.products.pack_size else excluded.pack_size end,
                      pack_unit = case when public.products.normalized_by in ('ai', 'manual')
                                       then public.products.pack_unit else excluded.pack_unit end,
                      sold_by_weight = case when public.products.normalized_by in ('ai', 'manual')
                                            then public.products.sold_by_weight else excluded.sold_by_weight end,
                      quality_score = case when public.products.normalized_by in ('ai', 'manual')
                                           then public.products.quality_score else excluded.quality_score end,
                      is_low_quality = excluded.is_low_quality or public.products.is_low_quality,
                      low_quality_reason = coalesce(excluded.low_quality_reason, public.products.low_quality_reason),
                      normalized_by = case when public.products.normalized_by in ('ai', 'manual')
                                           then public.products.normalized_by else excluded.normalized_by end,
                      normalized_at = coalesce(public.products.normalized_at, excluded.normalized_at)
                -- A reused numeric Kaufland code must never rename an existing
                -- product (including one whose manual/AI match is protected).
                where (excluded.chain_code <> 'kaufland' or excluded.external_code !~ '^[0-9]+$'
                   or lower(btrim(regexp_replace(public.products.raw_name, '[[:space:]]+', ' ', 'g')))
                    = lower(btrim(regexp_replace(excluded.raw_name, '[[:space:]]+', ' ', 'g'))))
                  and (excluded.chain_code <> 'kaufland' or excluded.external_code not like 'kzp:%')
                  and (public.products.raw_name, public.products.image_url, public.products.ingredient_id,
                       public.products.pack_size, public.products.pack_unit, public.products.sold_by_weight,
                       public.products.quality_score, public.products.is_low_quality, public.products.low_quality_reason,
                       public.products.normalized_by)
                  is distinct from
                      (excluded.raw_name, coalesce(excluded.image_url, public.products.image_url),
                       excluded.ingredient_id, excluded.pack_size, excluded.pack_unit, excluded.sold_by_weight,
                       excluded.quality_score, excluded.is_low_quality or public.products.is_low_quality,
                       coalesce(excluded.low_quality_reason, public.products.low_quality_reason), excluded.normalized_by)
                """
            )
            count = cur.rowcount
        self.conn.commit()
        return count

    def insert_prices(self, prices: Iterable[PriceRow]) -> tuple[int, int]:
        """Upsert prices and return written and unchanged row counts."""
        written, unchanged, _ = self.write_prices(prices)
        return written, unchanged

    def write_prices(self, prices: Iterable[PriceRow]) -> tuple[int, int, int]:
        """Return written, unchanged and currently usable rows from this batch."""
        with self.conn.cursor() as cur:
            cur.execute(
                "create temp table stage_prices (chain text, product_code text, store_external_id text,"
                " price_eur numeric, promo_price_eur numeric, valid_from date, valid_to date, source text,"
                " loyalty_price_eur numeric, observed_name text)"
                " on commit drop"
            )
            n = 0
            scoped = False
            held = 0
            with cur.copy("copy stage_prices from stdin") as copy:
                for p in prices:
                    if p.chain == "kaufland":
                        if p.source == "kzp_open_data" and (p.product_code in HELD or p.product_code in SHELF):
                            held += 1
                            continue
                        scoped = scoped or p.product_code.startswith("kzp:")
                    copy.write_row((p.chain, p.product_code, p.store_external_id, p.price_eur, p.promo_price_eur,
                                    p.valid_from, p.valid_to, p.source, p.loyalty_price_eur, p.observed_name))
                    n += 1
            if held:
                log.warning("Kaufland KZP: %d prices withheld from legacy codes", held)
            if n == 0:
                self.conn.rollback()
                return 0, 0, 0
            if scoped:
                # Verify the complete stored mapping again and hold it until the
                # prices commit. A changed manual/AI mapping cannot inherit prices.
                cur.execute(
                    """
                    with eligible as materialized (
                        select p.external_code, p.raw_name
                        from jsonb_to_recordset(%s) as item(
                            code text, name text, ingredient text, size numeric, unit text, loose boolean)
                        join public.products p on p.chain_code = 'kaufland' and p.external_code = item.code
                        where p.raw_name = item.name and p.ingredient_id = item.ingredient
                          and p.pack_size = item.size and p.pack_unit = item.unit
                          and p.sold_by_weight = item.loose and p.is_low_quality = false
                        order by p.external_code for share of p
                    )
                    delete from stage_prices s
                    where s.chain = 'kaufland' and left(s.product_code, 4) = 'kzp:'
                      and (s.source is distinct from 'kzp_open_data' or s.store_external_id is null
                           or s.store_external_id !~ '^BG[0-9]+$'
                           or not exists (
                             select from eligible e where e.external_code = s.product_code
                               and e.raw_name = s.observed_name))
                    """,
                    (Jsonb([{"code": k, **asdict(v)} for k, v in SCOPED.items()]),),
                )
                if cur.rowcount:
                    log.warning("Kaufland KZP: %d prices failed the separate shelf identity check", cur.rowcount)
            # Price rows arrive in a separate transaction from product upserts.
            # Recheck persisted identity here, also excluding conflicts from freshness counts.
            cur.execute(
                """
                with rejected as (
                delete from stage_prices s
                where s.chain = 'kaufland' and s.source = 'kzp_open_data' and s.product_code ~ '^[0-9]+$'
                  and not exists (
                      select from public.products p where p.chain_code = s.chain and p.external_code = s.product_code
                      and lower(btrim(regexp_replace(s.observed_name, '[[:space:]]+', ' ', 'g')))
                        = lower(btrim(regexp_replace(p.raw_name, '[[:space:]]+', ' ', 'g'))))
                returning s.product_code
                )
                select count(*), count(distinct product_code),
                       array(select distinct left(product_code, 24) from rejected order by 1 limit 20)
                  from rejected
                """
            )
            skipped, unique, examples = cur.fetchone()
            if skipped:
                log.warning("Kaufland KZP: skipped %d prices with unverified product identities"
                            " (%d distinct codes, first 20: %s)", skipped, unique, examples)
            cur.execute(
                """
                insert into public.prices (product_id, store_id, price_eur, promo_price_eur, valid_from, valid_to, source,
                                           loyalty_price_eur)
                -- A feed can list the same product twice for one store and day (KZP did for Kaufland on 2 Nov):
                -- one row per conflict key, preferring the one with an offer price, then the cheapest.
                select distinct on (pr.id, coalesce(st.id, '00000000-0000-0000-0000-000000000000'::uuid), sp.valid_from,
                                    sp.source)
                       pr.id, st.id, sp.price_eur, sp.promo_price_eur, sp.valid_from, sp.valid_to,
                       sp.source::public.price_source, sp.loyalty_price_eur
                from stage_prices sp
                join public.products pr on pr.chain_code = sp.chain and pr.external_code = sp.product_code
                left join public.stores st on st.chain_code = sp.chain and st.external_id = sp.store_external_id
                where pr.ingredient_id is not null
                  and (sp.store_external_id is null or st.id is not null)
                order by pr.id, coalesce(st.id, '00000000-0000-0000-0000-000000000000'::uuid), sp.valid_from, sp.source,
                         sp.promo_price_eur nulls last, sp.price_eur
                on conflict (product_id, coalesce(store_id, '00000000-0000-0000-0000-000000000000'::uuid),
                             valid_from, source)
                do update set price_eur = excluded.price_eur, promo_price_eur = excluded.promo_price_eur,
                              valid_to = excluded.valid_to, loyalty_price_eur = excluded.loyalty_price_eur,
                              observed_at = now()
                -- Diff check: an offer that has not changed is not rewritten (saves writes and WAL).
                where (prices.price_eur, prices.promo_price_eur, prices.valid_to, prices.loyalty_price_eur)
                      is distinct from (excluded.price_eur, excluded.promo_price_eur, excluded.valid_to,
                                        excluded.loyalty_price_eur)
                """
            )
            written = cur.rowcount
            # Use stored rows, including unchanged observations. A candidate may have
            # been dropped for an unknown ingredient/store or collapsed as a duplicate.
            cur.execute(
                """
                select count(distinct p.id), count(distinct p.id) filter (
                    where not p.quarantined and not pr.is_low_quality and pr.pack_size > 0 and pr.pack_unit is not null
                      and p.valid_from <= today and (p.valid_to is null or p.valid_to >= today)
                      and (p.valid_from >= today - 14
                           or (pr.chain_code = 'kaufland' and p.source = 'scraper' and p.valid_to is not null))
                )
                from stage_prices sp
                cross join (select (now() at time zone 'Europe/Sofia')::date as today) d
                join public.products pr on pr.chain_code = sp.chain and pr.external_code = sp.product_code
                left join public.stores st on st.chain_code = sp.chain and st.external_id = sp.store_external_id
                join public.prices p on p.product_id = pr.id and p.valid_from = sp.valid_from
                  and p.source = sp.source::public.price_source
                  and coalesce(p.store_id, '00000000-0000-0000-0000-000000000000'::uuid)
                    = coalesce(st.id, '00000000-0000-0000-0000-000000000000'::uuid)
                where pr.ingredient_id is not null and (sp.store_external_id is null or st.id is not null)
                """
            )
            accepted, current = cur.fetchone()
        self.conn.commit()
        return written, accepted - written, current

    def quarantine_glitch_prices(self) -> int:
        """Quarantine this run's prices that fell more than 80 % below their 30-day average."""
        with self.conn.cursor() as cur:
            cur.execute("select public.quarantine_glitch_prices()")
            n = cur.fetchone()[0]
        self.conn.commit()
        return n

    def quarantine_chain_glitches(self, chain: str) -> int:
        """Apply the nightly 80% drop rule to one chain during a targeted recovery."""
        with self.conn.cursor() as cur:
            cur.execute(
                """
                with history as (
                    select pr.product_id, avg(coalesce(pr.promo_price_eur, pr.price_eur)) as avg_price
                    from public.prices pr join public.products p on p.id = pr.product_id
                    where p.chain_code = %s and not pr.quarantined
                      and pr.observed_at < now() - interval '36 hours'
                      and pr.observed_at >= now() - interval '30 days'
                    group by pr.product_id
                    having count(*) >= 3
                )
                update public.prices pr
                set quarantined = true, quarantine_reason = 'More than 80 percent below the 30-day average'
                from history h
                where pr.product_id = h.product_id and not pr.quarantined
                  and pr.observed_at >= now() - interval '36 hours'
                  and coalesce(pr.promo_price_eur, pr.price_eur) < 0.2 * h.avg_price
                """,
                (chain,),
            )
            count = cur.rowcount
        self.conn.commit()
        return count

    def refresh_baselines_and_prune(self, keep_days: int = 60) -> tuple[int, int]:
        with self.conn.cursor() as cur:
            cur.execute("select public.refresh_baseline_prices(30)")
            refreshed = cur.fetchone()[0]
            cur.execute("delete from public.prices where valid_from < current_date - %s", (keep_days,))
            pruned = cur.rowcount
        self.conn.commit()
        return refreshed, pruned
