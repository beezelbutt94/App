from datetime import UTC, date, datetime

import pytest

from koshiyam_scrapers.clock import sofia_today


def test_sofia_day_starts_before_utc_midnight():
    # 22:30 UTC on 1 Dec is already 00:30 on 2 Dec in Sofia (EET, UTC+2): flyers starting on the 2nd are valid.
    assert sofia_today(datetime(2026, 12, 1, 22, 30, tzinfo=UTC)) == date(2026, 12, 2)
    # Summer time (EEST, UTC+3).
    assert sofia_today(datetime(2026, 7, 1, 21, 15, tzinfo=UTC)) == date(2026, 7, 2)
    assert sofia_today(datetime(2026, 7, 1, 20, 59, tzinfo=UTC)) == date(2026, 7, 1)


def test_naive_instants_are_rejected():
    with pytest.raises(ValueError):
        # A naive instant (no tzinfo) is the case under test.
        sofia_today(datetime(2026, 12, 1, 12, 0, tzinfo=UTC).replace(tzinfo=None))
