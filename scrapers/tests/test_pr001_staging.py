"""PR-001 unit contracts: completed TinyFish runs stage evidence, never publish prices."""
from __future__ import annotations

import json
from datetime import date
from decimal import Decimal
from unittest.mock import MagicMock, patch

import httpx

from koshiyam_scrapers import ingestion_staging, run
from koshiyam_scrapers.http import PoliteClient
from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer
from koshiyam_scrapers.tinyfish import RunResult


def _run(result: dict, run_id: str = "pr001-fixture-run-001") -> RunResult:
    return RunResult(run_id, "COMPLETED", result, None, 12)


def test_provenance_dates_and_loyalty_prices_are_not_invented():
    raw = {
        "offers": [
            {"name": "Масло", "pack_size": "250 g", "promo_price_eur": 1.45,
             "regular_price_eur": 2.20, "valid_from": "2026-11-05", "valid_to": "2026-11-10",
             "loyalty_card_only": False},
            {"name": "Мляко", "promo_price_eur": 0.45, "regular_price_eur": 1.25,
             "loyalty_card_only": True},
            {"name": "Unknown shelf", "promo_price_eur": 0.02, "loyalty_card_only": True},
            {"name": "Invalid", "promo_price_eur": "NaN"},
        ],
    }
    intake = ingestion_staging.envelope("lidl", "https://www.lidl.bg/", _run(raw))
    assert len(intake.items) == 2 and intake.dropped == 2
    assert intake.items[0]["price_eur"] == 1.45
    assert intake.items[0]["valid_to"] == "2026-11-10"
    assert intake.items[0]["raw_item"] == raw["offers"][0]
    assert intake.items[1]["price_eur"] == 1.25  # Loyalty price is NOT the shelf price.
    assert intake.items[1]["valid_to"] is None
    assert intake.items[0]["external_code"].startswith("deal-")
    assert ingestion_staging.envelope("lidl", "https://www.lidl.bg/", _run(raw)).items == intake.items


def test_bad_dates_stay_unverified_not_guessed():
    raw = {"offers": [{"name": "Оферта", "promo_price_eur": 2.50,
                       "valid_from": "2026-02-31", "valid_to": "2025-10-01"}]}
    item = ingestion_staging.envelope("lidl", "https://www.lidl.bg/", _run(raw)).items[0]
    assert item["valid_from"] is None
    assert item["valid_to"] == "2025-10-01"


def test_staged_replays_use_run_id_and_never_expose_secret(monkeypatch):
    monkeypatch.setenv("TINYFISH_INGEST_URL",
                       "https://test-project.supabase.co/functions/v1/tinyfish-ingest")
    monkeypatch.setenv("TINYFISH_INGEST_SECRET", "s" * 48)
    intake = ingestion_staging.envelope("lidl", "https://www.lidl.bg/", _run({"offers": [
        {"name": "Кисело мляко", "promo_price_eur": 1.50}]}))
    seen = []
    def accept(request: httpx.Request) -> httpx.Response:
        assert request.headers["x-ingest-secret"] == "s" * 48
        payload = json.loads(request.content)
        assert payload["run_id"] == intake.run_id
        assert payload["items"][0]["raw_item"]["name"] == "Кисело мляко"
        seen.append(payload)
        return httpx.Response(202 if len(seen) == 1 else 200,
                              json={"run_id": intake.run_id, "accepted": 1,
                                    "quarantined": 1, "duplicate": len(seen) > 1,
                                    "state": "pending_review"})
    transport = httpx.MockTransport(accept)
    assert ingestion_staging.send(intake, transport=transport)["accepted"] == 1
    assert ingestion_staging.send(intake, transport=transport)["duplicate"] is True
    assert seen[0] == seen[1]


def test_untrusted_endpoint_and_failure_do_not_leak_credentials(monkeypatch):
    monkeypatch.setenv("TINYFISH_INGEST_SECRET", "secret" * 8)
    intake = ingestion_staging.envelope("lidl", "https://www.lidl.bg/", _run({"offers": []}))
    monkeypatch.setenv("TINYFISH_INGEST_URL", "https://evil.test/steal")
    import pytest
    with pytest.raises(RuntimeError, match="HTTPS Supabase"):
        ingestion_staging.send(intake)
    monkeypatch.setenv("TINYFISH_INGEST_URL",
                       "https://test-project.supabase.co/functions/v1/tinyfish-ingest")
    transport = httpx.MockTransport(lambda request: httpx.Response(503, text="secret" * 8))
    with pytest.raises(RuntimeError, match="HTTP 503") as failure:
        ingestion_staging.send(intake, transport=transport)
    assert "secretsecret" not in str(failure.value)


def test_tinyfish_only_must_have_staging_secret_before_any_database_access(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    monkeypatch.setenv("TINYFISH_API_KEY", "fake-key")
    monkeypatch.delenv("TINYFISH_INGEST_URL", raising=False)
    monkeypatch.delenv("TINYFISH_INGEST_SECRET", raising=False)
    with patch.object(run, "Database") as database:
        assert run.run(["tinyfish"]) == 2
        database.assert_not_called()


def test_successful_agent_does_not_call_direct_price_ingestion(monkeypatch):
    monkeypatch.setenv("TINYFISH_API_KEY", "fake-key")
    monkeypatch.setenv("TINYFISH_INGEST_URL",
                       "https://test-project.supabase.co/functions/v1/tinyfish-ingest")
    monkeypatch.setenv("TINYFISH_INGEST_SECRET", "s" * 40)
    db = MagicMock()
    db.start_run.return_value = 17
    offers = [RawOffer(chain="lidl", source="scraper", product_code=f"pr001-{n}",
                       name="Продукт", price_eur=Decimal("1.50"),
                       promo_price_eur=None, valid_from=date(2026, 11, 5),
                       valid_to=date(2026, 11, 11)) for n in range(5)]
    with patch.object(run.tinyfish, "TinyFish") as agent, \
         patch.object(run.deals, "fetch", return_value={"lidl": offers}) as source, \
         patch.object(run, "_ingest") as direct:
        with PoliteClient() as client:
            assert run.ingest_deals(db, ["tinyfish"], set(), IngredientMatcher(), client) == 0
        direct.assert_not_called()
        source.assert_called_once()
        assert source.call_args.kwargs["on_complete"] is not None
        assert db.finish_run.call_args.args[1:4] == ("degraded", 0,
                         "Evidence staged for human review; trusted prices unchanged")
        agent.assert_called_once()


def test_staging_only_run_never_changes_price_history_or_baselines(monkeypatch):
    monkeypatch.setenv("TINYFISH_API_KEY", "fixture-provider-key")
    monkeypatch.setenv("TINYFISH_INGEST_URL",
                       "https://test-project.supabase.co/functions/v1/tinyfish-ingest")
    monkeypatch.setenv("TINYFISH_INGEST_SECRET", "s" * 40)
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    with patch.object(run, "Database") as database, \
         patch.object(run, "ingest_deals", return_value=0):
        db = database.return_value
        db.missing_columns.return_value = []
        assert run.run(["tinyfish"]) == 0
        db.quarantine_glitch_prices.assert_not_called()
        db.refresh_baselines_and_prune.assert_not_called()
        db.upsert_products.assert_not_called()
        db.insert_prices.assert_not_called()
        db.close.assert_called_once()
