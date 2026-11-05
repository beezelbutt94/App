"""Least-privilege PostgreSQL adapter for promotion_parse_cache.

This is ONLY for a separate deterministic-card parsing worker, never imported
by the stage-only TinyFish process. The connection role must be koshiyam_scraper;
it cannot access users, payments or publish AI prices from this module.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .promotion_hash import FlyerItem, PARSER_VERSION, canonical_text


class PromotionParseCache:
    def __init__(self, conn: Any) -> None:
        self.conn = conn

    def lookup(self, keys: list[str]) -> dict[str, dict]:
        if not keys:
            return {}
        if len(keys) > 200:
            raise ValueError("cache lookup cannot exceed 200 digests")
        with self.conn.cursor() as cur:
            cur.execute(
                "select digest, parsed_shape from public.promotion_parse_cache where digest = any(%s)",
                (keys,),
            )
            return {str(key): shape for key, shape in cur.fetchall()}

    def save(self, entries: Mapping[str, tuple[FlyerItem, dict]]) -> None:
        if not entries:
            return
        if len(entries) > 200:
            raise ValueError("cache insert cannot exceed 200 entries")
        from psycopg.types.json import Jsonb

        batch = [
            {
                "digest": digest,
                "retailer": source.retailer,
                "source_url": source.url,
                "parser_version": PARSER_VERSION,
                "language": source.language,
                "raw_text": canonical_text(source.text),
                "parsed_shape": shape,
            }
            for digest, (source, shape) in entries.items()
        ]
        # One JSONB-to-recordset insertion for ≤200 cards, instead of a SQL
        # statement and database round-trip for every product.
        with self.conn.cursor() as cur:
            cur.execute(
                """
                insert into public.promotion_parse_cache
                  (digest, retailer, source_url, parser_version, language, raw_text, parsed_shape)
                select digest, retailer, source_url, parser_version, language, raw_text, parsed_shape
                from jsonb_to_recordset(%s::jsonb) as src(
                  digest text, retailer text, source_url text, parser_version text,
                  language text, raw_text text, parsed_shape jsonb
                )
                on conflict (digest) do nothing
                """,
                (Jsonb(batch),),
            )
        self.conn.commit()

    def mark_reused(self, keys: list[str]) -> None:
        """One batched touch: telemetry only; no mutation of parsed evidence."""
        if not keys:
            return
        if len(keys) > 500:
            raise ValueError("too many reused hashes")
        with self.conn.cursor() as cur:
            cur.execute(
                """update public.promotion_parse_cache
                   set last_seen_at = now(), reuse_count = reuse_count + 1
                   where digest = any(%s)""",
                (keys,),
            )
        self.conn.commit()
