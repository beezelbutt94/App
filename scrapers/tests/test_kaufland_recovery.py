from datetime import date
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from koshiyam_scrapers import run


@pytest.mark.parametrize(("archive_present", "expected"), [(True, 0), (False, 1)])
def test_targeted_recovery_only_uses_kaufland_and_retains_price_safety(monkeypatch, archive_present, expected):
    database = MagicMock(spec=run.Database)
    database.missing_columns.return_value = []
    monkeypatch.setenv("DATABASE_URL", "postgresql://test.invalid/db")
    monkeypatch.setattr(run, "Database", lambda *args, **kwargs: database)
    monkeypatch.setattr(run, "PoliteClient", MagicMock)
    finder = [object()]
    monkeypatch.setattr(run.kaufland, "fetch_stores", lambda client: finder)
    rows = [SimpleNamespace(chain="kaufland")] if archive_present else []
    kzp_read = MagicMock(return_value=(date(2026, 12, 1), iter(rows)))
    flyer_read = MagicMock(return_value=[])
    store_join = MagicMock(return_value=rows)
    monkeypatch.setattr(run.kzp, "fetch", kzp_read)
    monkeypatch.setattr(run.kzp, "kaufland_store_offers", store_join)
    monkeypatch.setattr(run.kaufland, "fetch", flyer_read)
    jobs = []

    def ingest(db, source, chain, produce, *args):
        list(produce())
        jobs.append((source, chain))
        return "ok"

    monkeypatch.setattr(run, "_ingest", ingest)
    monkeypatch.setattr(run, "locate_stores", lambda db: pytest.fail("unscoped store maintenance ran"))
    assert run.main(["--kaufland-only"]) == expected
    assert kzp_read.call_args.kwargs == {"chains": {"kaufland"}}
    assert flyer_read.call_args.kwargs == {"stores": finder}
    assert jobs == ([("kzp", "kaufland")] if archive_present else []) + [("scraper", "kaufland")]
    assert store_join.call_count == int(archive_present)
    database.quarantine_chain_glitches.assert_called_once_with("kaufland")
    database.refresh_baselines_and_prune.assert_not_called()
    database.quarantine_glitch_prices.assert_not_called()
    database.close.assert_called_once_with()
