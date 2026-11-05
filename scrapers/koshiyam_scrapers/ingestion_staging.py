"""PR-001: stage completed TinyFish runs without publishing prices to the customer catalog.

The sender has no service-role key. The Edge Function authenticates the request and
the database atomically records immutable evidence plus human-review decisions.
"""
from __future__ import annotations

import hashlib
import os
import re
from dataclasses import dataclass
from datetime import date
from typing import Any

import httpx

from .ingestion_guardrails import verified_money
from .tinyfish import RunResult


def verified_date(value: object) -> str | None:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        return None
    return value


@dataclass(frozen=True)
class Intake:
    run_id: str
    chain: str
    source_url: str
    items: list[dict[str, Any]]
    dropped: int


def envelope(chain: str, url: str, run: RunResult) -> Intake:
    """Build a deterministic, provider-run-keyed evidence envelope.

    Values from the model remain untrusted. Unknown validity is left null (review
    quarantine), never fabricated. Card-only prices without a shelf price are dropped.
    """
    if run.status != "COMPLETED" or not isinstance(run.result, dict):
        raise ValueError("TinyFish run is not complete with structured output")
    items = run.result.get("offers")
    if not isinstance(items, list) or len(items) > 1000:
        raise ValueError("TinyFish offers must be a bounded array")
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    dropped = 0
    for item in items:
        if not isinstance(item, dict):
            dropped += 1
            continue
        name = item.get("name")
        pack = item.get("pack_size")
        if not isinstance(name, str) or not name.strip() or len(name.strip()) > 300:
            dropped += 1
            continue
        pack_text = pack.strip() if isinstance(pack, str) else ""
        offer = verified_money(item.get("promo_price_eur"))
        regular = verified_money(item.get("regular_price_eur"))
        if offer is None or (item.get("loyalty_card_only") is True and
                             (regular is None or regular <= offer)):
            dropped += 1
            continue
        # The shelf price must be used for loyalty-only promotions; never
        # advertise the card price as universally purchasable.
        shelf = regular if item.get("loyalty_card_only") is True else offer
        if shelf is None:
            dropped += 1
            continue
        normalized_key = " ".join((name + " " + pack_text).lower().split())
        # Match the existing deal-product codes so price history and tripwires align.
        code = "deal-" + hashlib.sha1((chain + "|" + normalized_key).encode()).hexdigest()[:16]
        if code in seen:
            dropped += 1
            continue
        seen.add(code)
        # Keep original extraction unchanged as immutable provenance.
        out.append({
            "external_code": code,
            "name": name.strip(),
            "price_eur": float(shelf),
            "valid_from": verified_date(item.get("valid_from")),
            "valid_to": verified_date(item.get("valid_to")),
            "raw_item": item,
        })
    return Intake(run_id=run.run_id, chain=chain, source_url=url, items=out, dropped=dropped)


def configured() -> bool:
    return bool(os.getenv("TINYFISH_INGEST_URL", "").strip() and
                os.getenv("TINYFISH_INGEST_SECRET", "").strip())


def send(intake: Intake, *, transport: httpx.BaseTransport | None = None) -> dict[str, Any]:
    """POST once; retrying is safe because run_id and canonical payload are idempotent.

    Never put the secret in the URL, exception or log.
    """
    url = os.getenv("TINYFISH_INGEST_URL", "").strip()
    secret = os.getenv("TINYFISH_INGEST_SECRET", "").strip()
    if len(secret) < 32:
        raise RuntimeError("TinyFish ingestion endpoint secret missing or too short")
    try:
        parsed = httpx.URL(url)
    except Exception as exc:
        raise RuntimeError("Invalid TinyFish ingestion endpoint URL") from exc
    if (parsed.scheme != "https" or not (parsed.host or "").endswith(".supabase.co") or
            parsed.path != "/functions/v1/tinyfish-ingest" or parsed.userinfo):
        raise RuntimeError("TinyFish ingestion endpoint must be the project's HTTPS Supabase Edge Function")
    payload = {
        "run_id": intake.run_id,
        "chain_code": intake.chain,
        "source_url": intake.source_url,
        "status": "COMPLETED",
        "items": intake.items,
    }
    try:
        with httpx.Client(timeout=30, transport=transport, follow_redirects=False) as client:
            response = client.post(url, json=payload, headers={"x-ingest-secret": secret})
    except httpx.HTTPError as exc:
        raise RuntimeError("TinyFish staging endpoint connection failed") from exc
    if response.status_code not in (200, 202):
        raise RuntimeError(f"TinyFish staging endpoint rejected run (HTTP {response.status_code})")
    try:
        result: Any = response.json()
    except ValueError as exc:
        raise RuntimeError("TinyFish staging endpoint returned invalid JSON") from exc
    if (not isinstance(result, dict) or result.get("run_id") != intake.run_id or
            not isinstance(result.get("accepted"), int) or result["accepted"] != len(intake.items)):
        raise RuntimeError("TinyFish staging endpoint returned invalid acceptance receipt")
    return result
