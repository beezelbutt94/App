#!/usr/bin/env python3
"""Read-only freshness gate for KoShiYam scraper run snapshots.

Input is a JSON array of {chain_code,status,finished_at} records exported from
scraper_runs. This tool never connects to production or reads credentials.
"""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

CHAINS = ("lidl", "metro", "kaufland", "billa", "fantastico", "tmarket", "cba", "minimart", "patsoni", "kome")


def evaluate(rows, now, max_age_hours=48, chains=CHAINS):
    cutoff = now - timedelta(hours=max_age_hours)
    latest = {}
    for row in rows:
        chain = row.get("chain_code")
        if chain not in chains or row.get("status") != "ok":
            continue
        try:
            timestamp = datetime.fromisoformat(row["finished_at"].replace("Z", "+00:00"))
        except (KeyError, ValueError, AttributeError, TypeError):
            continue
        if timestamp.tzinfo is None:
            continue
        timestamp = timestamp.astimezone(timezone.utc)
        if chain not in latest or timestamp > latest[chain]:
            latest[chain] = timestamp
    stale = sorted(chain for chain in chains if chain not in latest or not cutoff <= latest[chain] <= now)
    return {"ok": not stale, "stale_chains": stale, "fresh_chains": sorted(set(chains) - set(stale)),
            "threshold_hours": max_age_hours, "checked_at": now.isoformat()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path, help="JSON array of scraper_runs (no credentials)")
    parser.add_argument("--max-age-hours", type=int, default=48)
    args = parser.parse_args()
    if args.max_age_hours <= 0:
        parser.error("--max-age-hours must be positive")
    rows = json.loads(args.snapshot.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        parser.error("snapshot must contain a JSON array")
    result = evaluate(rows, datetime.now(timezone.utc), args.max_age_hours)
    print(json.dumps(result, indent=2))
    raise SystemExit(0 if result["ok"] else 1)


if __name__ == "__main__":
    main()
