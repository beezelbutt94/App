from dataclasses import replace
from datetime import UTC, date, datetime

from koshiyam_scrapers.brochure_schedule import (
    SOURCES,
    Brochure,
    BrochureSource,
    due_today,
    next_check,
    plan,
    state,
    today_in_sofia,
)

TODAY = date(2026, 11, 11)
ON = tuple(replace(s, enabled=True) for s in SOURCES)


def b(chain: str, start: str | None, end: str | None) -> Brochure:
    return Brochure(chain, date.fromisoformat(start) if start else None, date.fromisoformat(end) if end else None)


def test_every_source_ships_disabled_and_nothing_is_due_until_one_is_enabled():
    assert all(not s.enabled for s in SOURCES)
    assert all(s.entry_url.startswith("https://") for s in SOURCES)
    assert plan([b("lidl", "2026-11-01", "2026-11-05")], TODAY) == []
    assert due_today([], TODAY) == []


def test_state_and_next_check_follow_the_published_rule():
    assert state(b("lidl", "2026-11-09", "2026-11-15"), TODAY) == "active"
    assert state(b("lidl", "2026-11-16", "2026-11-22"), TODAY) == "upcoming"
    assert state(b("lidl", "2026-11-02", "2026-11-10"), TODAY) == "expired"
    assert next_check(b("lidl", "2026-11-09", "2026-11-15"), TODAY) == date(2026, 11, 16)
    assert next_check(b("lidl", "2026-11-16", "2026-11-22"), TODAY) == date(2026, 11, 16)
    assert next_check(b("lidl", None, None), TODAY) == TODAY
    assert next_check(b("lidl", "2026-12-28", "2026-12-31"), date(2026, 12, 30)) == date(2027, 1, 1)


def test_plan_orders_chains_by_the_nearest_change_and_explains_why():
    brochures = [
        b("kaufland", "2026-11-09", "2026-11-15"), b("kaufland", "2026-11-16", "2026-11-22"),
        b("lidl", "2026-11-09", "2026-11-12"),
        b("billa", "2026-11-01", "2026-11-08"),
        b("metro", "2026-11-05", None),
    ]
    got = [(d.chain, d.reason, d.next_check.isoformat()) for d in plan(brochures, TODAY, ON)]
    assert got == [
        ("billa", "no_running_brochure", "2026-11-11"),
        ("fantastico", "no_running_brochure", "2026-11-11"),
        ("metro", "open_ended", "2026-11-11"),
        ("tmarket", "no_running_brochure", "2026-11-11"),
        ("lidl", "brochure_ended", "2026-11-13"),
        ("kaufland", "brochure_ended", "2026-11-16"),
    ]


def test_a_daily_run_refreshes_only_what_is_due():
    brochures = [b(s.chain, "2026-11-09", "2026-11-15") for s in ON]
    assert due_today(brochures, TODAY, ON) == []
    assert {d.chain for d in due_today(brochures, date(2026, 11, 16), ON)} == {s.chain for s in ON}
    only_lidl = (BrochureSource("lidl", "https://www.lidl.bg/", enabled=True),)
    assert [d.chain for d in due_today([], TODAY, only_lidl)] == ["lidl"]


def test_today_is_the_sofia_calendar_day():
    assert today_in_sofia(datetime(2026, 11, 10, 22, 30, tzinfo=UTC)) == date(2026, 11, 11)
    assert today_in_sofia(datetime(2026, 7, 10, 20, 59, tzinfo=UTC)) == date(2026, 7, 10)
