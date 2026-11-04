from datetime import date
from decimal import Decimal

from koshiyam_scrapers.ingestion_guardrails import (
    allergy_decision,
    valid_promotion_window,
    verified_money,
)


def test_price_boundaries():
    assert verified_money("1,25") == Decimal("1.25")
    for invalid in (None, True, "NaN", "Infinity", "-1", "0", "1.234", "501", "abc"):
        assert verified_money(invalid) is None


def test_promotion_window():
    today = date(2026, 11, 4)
    assert valid_promotion_window(today, date(2026, 11, 10), today)
    assert not valid_promotion_window(today, date(2026, 11, 3), today)
    assert not valid_promotion_window(date(2026, 10, 1), date(2026, 10, 7), today)
    assert not valid_promotion_window(today, date(2027, 1, 1), today)


def test_allergy_unknown_fails_closed():
    assert allergy_decision(None, None, {"milk"}, evidence_verified=False) == "unverified"
    assert allergy_decision({"milk"}, set(), {"milk"}, evidence_verified=True) == "contains"
    assert allergy_decision(set(), {"milk"}, {"milk"}, evidence_verified=True) == "cross_contact"
    assert allergy_decision(set(), set(), {"milk"}, evidence_verified=True) == "no_match_found"
