from datetime import datetime, timedelta
from decimal import Decimal
from unittest.mock import Mock
from zoneinfo import ZoneInfo

from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.run import _ingest


def test_scraper_status_uses_current_database_rows():
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    offer = RawOffer("kaufland", "scraper", "fresh-fixture", "Картофи 1 кг", Decimal("2.50"), None, today, today)
    db = Mock()
    db.known_mappings.return_value = {}
    client = Mock(bytes_downloaded=0, via_proxy=False)
    for stats, status in [((0, 0, 0), "degraded"), ((1, 0, 0), "degraded"), ((0, 1, 1), "ok")]:
        db.write_prices.return_value = stats
        assert _ingest(db, "scraper", "kaufland", lambda: [offer], IngredientMatcher(), client, min_mapped=1) == status
        assert db.finish_run.call_args.args[1] == status


def test_dry_run_future_only_offer_is_degraded():
    tomorrow = datetime.now(ZoneInfo("Europe/Sofia")).date() + timedelta(days=1)
    offer = RawOffer("kaufland", "scraper", "next-fixture", "Картофи 1 кг", Decimal("2.50"), None, tomorrow, tomorrow)
    client = Mock(bytes_downloaded=0, via_proxy=False)
    assert _ingest(None, "scraper", "kaufland", lambda: [offer], IngredientMatcher(), client, min_mapped=1) == "degraded"
