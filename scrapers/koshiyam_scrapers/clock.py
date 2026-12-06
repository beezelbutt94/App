"""The scrapers' calendar: retailers publish offers and validity dates in Bulgarian local time.

A runner's own clock is usually UTC, so ``date.today()`` there is yesterday between 00:00 and 02:59/03:59 Sofia time
and would download the wrong KZP archive or mark a flyer that starts today as not yet valid.
"""
from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

SOFIA = ZoneInfo("Europe/Sofia")


def sofia_today(now: datetime | None = None) -> date:
    """Today's date in Bulgaria. ``now`` must be timezone-aware when given (tests pin the instant)."""
    if now is not None and now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    return (now or datetime.now(SOFIA)).astimezone(SOFIA).date()
