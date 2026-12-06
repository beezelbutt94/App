"""PR-001: TinyFish ingestion is staged, provenance-backed, and NEVER writes canonical prices.

All AI/browser output is treated as untrusted data. The Edge function validates it a second
time, and the Postgres transaction independently applies price, source, and quarantine rules.
The legacy provider remains separately available for official retailer/open feeds only.
"""
from __future__ import annotations

import logging
import os
import re
from datetime import date

import httpx

from . import tinyfish
from .clock import sofia_today
from .http import PoliteClient
from .sources import deals

log = logging.getLogger(__name__)
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _endpoint() -> str | None:
    """Pin the receiver to this project's Supabase host, not a request-controlled URL."""
    url = (os.getenv("SUPABASE_URL") or "https://vrmcostsvticqtyqycky.supabase.co").strip().rstrip("/")
    return url + "/functions/v1/tinyfish-ingest" if url == "https://vrmcostsvticqtyqycky.supabase.co" else None


def _iso(value: object) -> str | None:
    # Never infer publication dates not actually present in a source result, and never forward a day that does not
    # exist ("2026-11-31"): the intake would refuse the chain's whole run for it.
    if not isinstance(value, str) or not ISO_DATE.fullmatch(value):
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        return None
    return value


def candidate_items(chain: str, raw: object, today: date) -> list[dict]:
    """Deterministic, lossless-to-source candidate IDs; no AI-derived allergen safety claims."""
    rows = raw.get("offers") if isinstance(raw, dict) else None
    if not isinstance(rows, list):
        return []
    by_code = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        name = str(row.get("name") or "").strip()
        pack = str(row.get("pack_size") or "").strip()
        if name:
            by_code[deals._code(chain, name, pack)] = row
    result = []
    for offer in deals.parse_offers(chain, raw, today):
        source = by_code.get(offer.product_code, {})
        result.append({
            "external_code": offer.product_code,
            "name": offer.name,
            "price_eur": float(offer.price_eur),
            "promo_price_eur": float(offer.promo_price_eur) if offer.promo_price_eur is not None else None,
            "valid_from": _iso(source.get("valid_from")),
            "valid_to": _iso(source.get("valid_to")),
        })
    return result


def run_staged(*, dry_run: bool = False, today: date | None = None) -> int:
    """Start allowlisted provider runs; stage results via the independent authenticated Edge API.

    Never create a Database connection here. A missing secret, provider error or failed
    Edge confirmation is a nonzero result, not a quiet fallback to legacy direct writes.
    """
    key = tinyfish.api_key()
    if not key:
        log.error("TINYFISH_API_KEY missing; PR-001 staging not started")
        return 2
    destination = _endpoint()
    secret = (os.getenv("TINYFISH_INGEST_SECRET") or "").strip()
    if not dry_run and (not destination or len(secret) < 32):
        log.error("PR-001 requires pinned Supabase receiver and TINYFISH_INGEST_SECRET before scraping")
        return 2
    today = today or sofia_today()
    started: dict[str, str] = {}
    failed = 0
    with PoliteClient() as browser, tinyfish.TinyFish(key) as agent:
        for chain in deals.SITES:
            site = deals.SITES[chain]
            if not browser.allowed(site.url):
                log.error("robots permission denied for %s", chain)
                failed += 1
                continue
            try:
                started[chain] = agent.start(site.url, deals.goal_for(site), deals.OUTPUT_SCHEMA)
            except (tinyfish.TinyFishError, httpx.HTTPError, ValueError) as exc:
                log.error("TinyFish %s start failed: %s", chain, type(exc).__name__)
                failed += 1
        completed = agent.wait_all(list(started.values())) if started else {}
        for chain, run_id in started.items():
            outcome = completed.get(run_id)
            if outcome is None or outcome.status != "COMPLETED":
                log.error("TinyFish %s run did not complete successfully", chain)
                failed += 1
                continue
            site = deals.SITES[chain]
            items = candidate_items(chain, outcome.result, today)
            payload = {
                "run_id": run_id,
                "chain_code": chain,
                "status": "COMPLETED",
                "source_url": site.url,
                "provider_raw": outcome.result,
                "items": items,
            }
            if dry_run:
                log.info("DRY RUN %s: %d candidates; no database writes", chain, len(items))
                failed += int(not items)
                continue
            try:
                response = httpx.post(destination, json=payload,
                    headers={"x-ingest-secret": secret}, timeout=45)
                if response.status_code not in (200, 202):
                    log.error("Staging rejected run %s: HTTP %d", run_id, response.status_code)
                    failed += 1
                    continue
                ack = response.json()
                if ack.get("run_id") != run_id or ack.get("published_to_catalog") is not False and ack.get("state") != "duplicate":
                    log.error("Staging acknowledgement invalid for %s", run_id)
                    failed += 1
                    continue
                log.info("Staged %s: %s candidates=%d; quarantined=%s",
                    chain, ack.get("state"), len(items), ack.get("quarantined", "unknown"))
                if not items:
                    failed += 1  # empty provider results never count as healthy ingestion
            except (httpx.HTTPError, ValueError, TypeError, AttributeError):
                log.error("Staging unavailable for %s", chain)
                failed += 1
    return 1 if failed else 0
