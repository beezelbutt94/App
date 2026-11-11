"""When each chain's brochure is due for a refresh.

The rule is the same one the web Brochures page shows (web/lib/brochureSchedule.ts), so what users read and what
the scheduler does cannot drift apart:

* a brochure that has not started yet is looked at on its first day;
* a running brochure is looked at the day after its last day, when the chain's new one is expected;
* a brochure with no end date, or a chain with nothing running, is looked at every day.

This module only decides *when*. It fetches nothing. A chain is refreshed only if its source is enabled in
``SOURCES``; every source ships disabled until the owner has confirmed the chain's terms allow automated reading
(docs/PLAN_CONTENT_AUTOMATION_2026-11-11.md). Dates are calendar days in Europe/Sofia.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

SOFIA = ZoneInfo("Europe/Sofia")


@dataclass(frozen=True)
class BrochureSource:
    chain: str
    entry_url: str  # first-party page where the chain publishes its dated brochures
    enabled: bool = False  # flipped only after the owner approves the source


# Entry pages from the owner's source discovery (11 November 2026). Discovery is a starting point, not permission.
SOURCES: tuple[BrochureSource, ...] = (
    BrochureSource("kaufland", "https://www.kaufland.bg/broshuri.html"),
    BrochureSource("lidl", "https://www.lidl.bg/c/broshura/s10020060"),
    BrochureSource("billa", "https://www.billa.bg/promocii/sedmichna-broshura"),
    BrochureSource("metro", "https://www.metro.bg/oferti/broshuri"),
    BrochureSource("tmarket", "https://tmarket.bg/page/broshuri"),
    BrochureSource("fantastico", "https://www.fantastico.bg/"),
)


@dataclass(frozen=True)
class Brochure:
    chain: str
    valid_from: date | None
    valid_to: date | None


@dataclass(frozen=True)
class Due:
    chain: str
    entry_url: str
    reason: str  # "no_running_brochure" | "brochure_ended" | "brochure_starts" | "open_ended"
    next_check: date


def today_in_sofia(now: datetime | None = None) -> date:
    return (now or datetime.now(tz=SOFIA)).astimezone(SOFIA).date()


def state(brochure: Brochure, today: date) -> str:
    if brochure.valid_from and brochure.valid_from > today:
        return "upcoming"
    if brochure.valid_to and brochure.valid_to < today:
        return "expired"
    return "active"


def next_check(brochure: Brochure, today: date) -> date:
    """The next day this brochure needs attention; never earlier than today."""
    current = state(brochure, today)
    if current == "upcoming":
        return brochure.valid_from  # type: ignore[return-value]
    if current == "expired" or brochure.valid_to is None:
        return today
    return brochure.valid_to + timedelta(days=1)


def plan(brochures: list[Brochure], today: date, sources: tuple[BrochureSource, ...] = SOURCES) -> list[Due]:
    """Every enabled chain with the day it is next due and why, soonest first."""
    out: list[Due] = []
    for source in sources:
        if not source.enabled:
            continue
        mine = [b for b in brochures if b.chain == source.chain and state(b, today) != "expired"]
        running = [b for b in mine if state(b, today) == "active"]
        if not running:
            out.append(Due(source.chain, source.entry_url, "no_running_brochure", today))
            continue
        soonest = min(mine, key=lambda b: next_check(b, today))
        when = next_check(soonest, today)
        reason = ("brochure_starts" if state(soonest, today) == "upcoming"
                  else "open_ended" if soonest.valid_to is None else "brochure_ended")
        out.append(Due(source.chain, source.entry_url, reason, when))
    return sorted(out, key=lambda d: (d.next_check, d.chain))


def due_today(brochures: list[Brochure], today: date, sources: tuple[BrochureSource, ...] = SOURCES) -> list[Due]:
    """What a daily run should refresh. An empty list is the normal answer on most days."""
    return [d for d in plan(brochures, today, sources) if d.next_check <= today]
