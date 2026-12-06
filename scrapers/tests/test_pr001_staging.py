"""PR-001 stage-only integration tests: provider results never touch canonical Postgres."""
from __future__ import annotations

from datetime import date
from typing import ClassVar
from unittest.mock import patch

import httpx
import pytest

from koshiyam_scrapers import staged_ingestion
from koshiyam_scrapers.sources import deals
from koshiyam_scrapers.tinyfish import RunResult

RUN_ID = "tinyfish-fixture-run-001"


class Browser:
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def allowed(self, _url): return True


class Agent:
    status = "COMPLETED"
    result: ClassVar[dict] = {
        "offers": [{
            "name": "Кисело мляко", "pack_size": "400 g", "promo_price_eur": 1.50,
            "regular_price_eur": 2.00, "loyalty_card_only": False,
            "valid_from": "2026-11-05", "valid_to": "2026-11-11",
        }]
    }

    def __init__(self, _key): pass
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def start(self, _url, _goal, _schema): return RUN_ID
    def wait_all(self, ids):
        return {rid: RunResult(rid, self.status, self.result, None, 2) for rid in ids}


@pytest.fixture
def stage_setup(monkeypatch):
    monkeypatch.setenv("TINYFISH_API_KEY", "test-agent-key")
    monkeypatch.setenv("TINYFISH_INGEST_SECRET", "test-ingest-secret-32-characters-long")
    monkeypatch.setenv("SUPABASE_URL", "https://vrmcostsvticqtyqycky.supabase.co")
    monkeypatch.setattr(staged_ingestion, "PoliteClient", Browser)
    monkeypatch.setattr(staged_ingestion.tinyfish, "TinyFish", Agent)
    monkeypatch.setattr(staged_ingestion.deals, "SITES", {"lidl": deals.SITES["lidl"]})


def test_provider_result_staged_with_source_raw_evidence_and_no_canonical_database(stage_setup, monkeypatch):
    received = []
    def receiver(url, json, headers, timeout):
        received.append((url, json, headers))
        return httpx.Response(202, json={
            "run_id": RUN_ID, "state": "pending_review", "accepted": 1,
            "quarantined": 1, "published_to_catalog": False,
        })
    monkeypatch.setattr(staged_ingestion.httpx, "post", receiver)
    with patch("koshiyam_scrapers.db.psycopg.connect") as db:
        result = staged_ingestion.run_staged(today=date(2026, 11, 5))
        db.assert_not_called()
    assert result == 0
    assert len(received) == 1
    endpoint, payload, headers = received[0]
    assert endpoint == "https://vrmcostsvticqtyqycky.supabase.co/functions/v1/tinyfish-ingest"
    assert payload["run_id"] == RUN_ID
    assert payload["source_url"] == "https://www.lidl.bg/"
    assert payload["provider_raw"] == Agent.result
    assert payload["items"][0]["price_eur"] == 2.0
    assert payload["items"][0]["promo_price_eur"] == 1.5
    assert payload["items"][0]["valid_to"] == "2026-11-11"
    assert headers["x-ingest-secret"].startswith("test-")


def test_unknown_dates_not_invented():
    input_result = {"offers": [{
        "name": "Мляко", "pack_size": "1 l", "promo_price_eur": 1.4,
        "regular_price_eur": 2.1, "loyalty_card_only": False,
    }]}
    items = staged_ingestion.candidate_items("lidl", input_result, date(2026, 11, 5))
    assert len(items) == 1
    assert items[0]["valid_from"] is None
    assert items[0]["valid_to"] is None


def test_missing_ingest_secret_fails_before_provider_start(stage_setup, monkeypatch):
    monkeypatch.delenv("TINYFISH_INGEST_SECRET")
    with patch.object(staged_ingestion.tinyfish, "TinyFish") as provider:
        assert staged_ingestion.run_staged() == 2
        provider.assert_not_called()


def test_unexpected_receiver_cannot_be_used(stage_setup, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://untrusted.example")
    with patch.object(staged_ingestion.tinyfish, "TinyFish") as provider:
        assert staged_ingestion.run_staged() == 2
        provider.assert_not_called()


@pytest.mark.parametrize("status", ["FAILED", "TIMEOUT", "CANCELLED"])
def test_incomplete_provider_run_is_a_failure(stage_setup, monkeypatch, status):
    class FailingAgent(Agent): pass
    FailingAgent.status = status
    monkeypatch.setattr(staged_ingestion.tinyfish, "TinyFish", FailingAgent)
    with patch.object(staged_ingestion.httpx, "post") as post:
        assert staged_ingestion.run_staged(today=date(2026, 11, 5)) == 1
        post.assert_not_called()


def test_empty_completed_run_does_not_count_as_healthy(stage_setup, monkeypatch):
    class EmptyAgent(Agent): pass
    EmptyAgent.result = {"offers": []}
    monkeypatch.setattr(staged_ingestion.tinyfish, "TinyFish", EmptyAgent)
    monkeypatch.setattr(staged_ingestion.httpx, "post", lambda **_: None)  # expected to be overridden
    def receiver(*_args, **_kwargs):
        return httpx.Response(202, json={"run_id": RUN_ID, "state": "empty",
                                         "accepted": 0, "quarantined": 0, "published_to_catalog": False})
    monkeypatch.setattr(staged_ingestion.httpx, "post", receiver)
    assert staged_ingestion.run_staged(today=date(2026, 11, 5)) == 1


def test_dry_run_does_not_need_database_or_send_capture(stage_setup, monkeypatch):
    monkeypatch.delenv("TINYFISH_INGEST_SECRET")
    with patch.object(staged_ingestion.httpx, "post") as post:
        assert staged_ingestion.run_staged(dry_run=True, today=date(2026, 11, 5)) == 0
        post.assert_not_called()


def test_impossible_dates_are_dropped_not_forwarded():
    input_result = {"offers": [{
        "name": "Мляко", "pack_size": "1 l", "promo_price_eur": 1.4, "regular_price_eur": 2.1,
        "loyalty_card_only": False, "valid_from": "2026-11-05", "valid_to": "2026-11-31",
    }]}
    items = staged_ingestion.candidate_items("lidl", input_result, date(2026, 11, 5))
    assert [(i["valid_from"], i["valid_to"]) for i in items] == [("2026-11-05", None)]
