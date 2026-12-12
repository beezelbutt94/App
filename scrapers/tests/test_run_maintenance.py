"""Price safety (glitch quarantine, baselines) runs right after the price jobs, before best-effort store mapping."""

from datetime import date
from types import SimpleNamespace
from unittest.mock import MagicMock

from koshiyam_scrapers import run


def _run_with_failing_store_mapping(monkeypatch):
    database = MagicMock(spec=run.Database)
    database.missing_columns.return_value = []
    database.quarantine_glitch_prices.return_value = 0
    database.refresh_baselines_and_prune.return_value = (0, 0)
    order = []
    database.quarantine_glitch_prices.side_effect = lambda: order.append("quarantine") or 0
    database.refresh_baselines_and_prune.side_effect = lambda: order.append("baselines") or (0, 0)
    monkeypatch.setenv("DATABASE_URL", "postgresql://test.invalid/db")
    monkeypatch.setattr(run, "Database", lambda *args, **kwargs: database)
    monkeypatch.setattr(run, "PoliteClient", MagicMock)
    monkeypatch.setattr(run, "_ingest", lambda *args, **kwargs: "ok")
    monkeypatch.setattr(run, "ingest_deals", lambda *args, **kwargs: 0)
    monkeypatch.setattr(run.kaufland, "fetch_stores", lambda client: [])
    # A complete archive: every requested chain is in it, so the price run itself has nothing to report.
    monkeypatch.setattr(run.kzp, "CHAIN_FILE_PREFIXES", {"lidl": ("lidl",)})
    monkeypatch.setattr(run.kzp, "fetch", lambda *args, **kwargs: (date(2026, 12, 1), iter([SimpleNamespace(chain="lidl")])))

    def locate(db):
        order.append("locate")
        raise TimeoutError("geocoder hung")

    monkeypatch.setattr(run, "locate_stores", locate)
    code = run.run(["kzp"])
    return code, order, database


def test_glitch_quarantine_and_baselines_run_before_store_mapping(monkeypatch):
    _, order, _ = _run_with_failing_store_mapping(monkeypatch)
    assert order == ["quarantine", "baselines", "locate"]


def test_failed_store_mapping_does_not_fail_the_price_run(monkeypatch):
    code, _, database = _run_with_failing_store_mapping(monkeypatch)
    assert code == 0
    database.close.assert_called_once_with()
