from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock, call
from zoneinfo import ZoneInfo

import pytest

from koshiyam_scrapers import run
from koshiyam_scrapers.sources import kzp


def test_published_archive_selection_uses_the_most_recent_official_date():
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    yesterday = today - timedelta(days=1)
    future = today + timedelta(days=1)
    listing = f"""
    <a href="/opendata_files/{yesterday}.zip">older</a>
    <a href="/opendata_files/{future}.zip">future</a>
    <a href="/opendata_files/2026-99-99.zip">invalid day</a>
    <a href="https://example.test/opendata_files/{today}.zip">unrelated</a>
    <a href="/opendata_files/{today}.zip">published</a>"""
    client = MagicMock()
    client.get.side_effect = [SimpleNamespace(text=listing), SimpleNamespace(content=b"archive")]
    day, _ = kzp.fetch(client, {"lidl"})
    assert day == today
    assert client.get.call_args_list == [call(kzp.INDEX_URL), call(kzp.BASE_URL.format(day=today))]


def test_an_unavailable_published_archive_is_not_silently_substituted():
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    client = MagicMock()
    client.get.side_effect = [SimpleNamespace(text=f'<a href="/opendata_files/{today}.zip">data</a>'),
                              ConnectionError("outage")]
    with pytest.raises(ConnectionError, match="outage"):
        kzp.fetch(client, {"lidl"})
    assert client.get.call_count == 2


def test_unlisted_and_expired_archives_fail_without_fetching():
    today = datetime.now(ZoneInfo("Europe/Sofia")).date()
    client = MagicMock()
    client.get.return_value.text = (f'<a href="/opendata_files/{today - timedelta(days=8)}.zip">old</a>'
                                    f'<a href="https://elsewhere.test/opendata_files/{today}.zip">other</a>')
    with pytest.raises(RuntimeError, match="no recent dated archive"):
        kzp.fetch(client, {"lidl"})
    client.get.assert_called_once_with(kzp.INDEX_URL)


@pytest.mark.parametrize(("missing", "degraded", "expected"), [(False, False, 0), (False, True, 1), (True, False, 1)])
def test_official_refresh_is_bounded_and_reports_each_missing_or_degraded_chain(monkeypatch, missing, degraded, expected):
    database = MagicMock(spec=run.Database)
    database.missing_columns.return_value = []
    monkeypatch.setenv("DATABASE_URL", "postgresql://test.invalid/db")
    monkeypatch.setattr(run, "Database", lambda *args, **kwargs: database)
    monkeypatch.setattr(run, "PoliteClient", MagicMock)
    monkeypatch.setattr(kzp, "CHAIN_FILE_PREFIXES", {"lidl": ("lidl",), "metro": ("metro",)})
    monkeypatch.setattr(run.kaufland, "fetch_stores", lambda client: [])
    monkeypatch.setattr(run.kaufland, "fetch", lambda *a, **k: pytest.fail("unrequested flyer"))
    monkeypatch.setattr(run.billa, "fetch_stores", lambda *a, **k: pytest.fail("unrequested store maintenance"))
    monkeypatch.setattr(run, "locate_stores", lambda *a: pytest.fail("unrequested geocoding"))
    seen = ["lidl"] if missing else ["lidl", "metro"]
    day = datetime.now(ZoneInfo("Europe/Sofia")).date()
    fetch = MagicMock(return_value=(day, [SimpleNamespace(chain=chain) for chain in seen]))
    monkeypatch.setattr(kzp, "fetch", fetch)
    jobs = []

    def ingest(db, source, chain, produce, *args):
        jobs.append((source, chain))
        return "degraded" if degraded and chain == "lidl" else "ok"

    monkeypatch.setattr(run, "_ingest", ingest)
    assert run.main(["--kzp-only"]) == expected
    database.assert_ingestion_scope.assert_called_once_with()
    assert fetch.call_args.kwargs == {"chains": {"lidl", "metro"}}
    assert jobs == [("kzp", chain) for chain in seen]
    if missing:
        database.start_run.assert_called_once_with("kzp", "metro")
    assert database.quarantine_chain_glitches.call_args_list == [call("lidl"), call("metro")]
    database.quarantine_glitch_prices.assert_not_called()
    database.refresh_baselines_and_prune.assert_not_called()
    database.close.assert_called_once_with()
