import json
from datetime import date
from decimal import Decimal
from pathlib import Path

import httpx

from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.pipeline import build_batch
from koshiyam_scrapers.sources import deals
from koshiyam_scrapers.tinyfish import TinyFish

LIDL_RUN = json.loads((Path(__file__).parent / "fixtures" / "tinyfish_lidl_run.json").read_text())
TODAY = date(2026, 10, 28)


def test_real_lidl_run_becomes_offers():
    offers = deals.parse_offers("lidl", LIDL_RUN["result"], TODAY)
    assert len(offers) >= 15
    butter = next(o for o in offers if o.name == "Масло 250 g")
    assert (butter.price_eur, butter.promo_price_eur) == (Decimal("2.19"), None)
    pork = next(o for o in offers if o.name == "Свинска плешка без кост")
    assert pork.unit_hint == "кг"  # "за kg": priced per kilo
    # The agent wrote 2025 for a leaflet that shows only day and month: the year nearest today wins.
    assert (butter.valid_from, butter.valid_to) == (TODAY, date(2026, 11, 1))
    bread = next(o for o in offers if o.name == "Хляб с 3 вида семена 405 g")
    assert (bread.price_eur, bread.promo_price_eur) == (Decimal("1.45"), Decimal("0.72"))
    assert all(o.source == "scraper" and o.chain == "lidl" and o.store_external_id is None for o in offers)


def test_card_only_deals_keep_the_shelf_price():
    pumpkin = next(o for o in deals.parse_offers("lidl", LIDL_RUN["result"], TODAY) if o.name.startswith("Българска тиква"))
    assert (pumpkin.price_eur, pumpkin.promo_price_eur, pumpkin.loyalty_price_eur) == (Decimal("0.99"), None, Decimal("0.45"))
    card_without_shelf_price = {"offers": [{"name": "Сирене", "promo_price_eur": 3.2, "regular_price_eur": None,
                                            "loyalty_card_only": True}]}
    assert deals.parse_offers("lidl", card_without_shelf_price, TODAY) == []


def test_bad_rows_are_dropped():
    result = {"offers": [
        {"name": "", "promo_price_eur": 1.0},
        {"name": "Безплатно", "promo_price_eur": 0},
        {"name": "Изтекла оферта", "promo_price_eur": 1.0, "valid_from": "2026-10-01", "valid_to": "2026-10-07"},
        {"name": "Кисело мляко", "pack_size": "400 g", "promo_price_eur": 0.59, "regular_price_eur": 0.59},
        {"name": "Кисело мляко", "pack_size": "400 g", "promo_price_eur": 0.59},
    ]}
    offers = deals.parse_offers("cba", result, TODAY)
    assert [(o.name, o.price_eur, o.promo_price_eur) for o in offers] == [("Кисело мляко 400 g", Decimal("0.59"), None)]
    assert deals.parse_offers("cba", "not json", TODAY) == []


def test_offers_map_to_ingredients():
    batch = build_batch(deals.parse_offers("lidl", LIDL_RUN["result"], TODAY), IngredientMatcher(), {})
    # Rules map the plain groceries (chicken, pork shoulder, pumpkin); snacks and drinks stay unmapped, the rest is
    # left to the nightly AI normalizer.
    assert batch.mapped >= 3


class _Robots:
    def __init__(self, allowed: bool):
        self.ok = allowed

    def allowed(self, url: str) -> bool:
        return self.ok


def _agent(status: str = "COMPLETED") -> TinyFish:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/automation/run-async"):
            body = json.loads(request.content)
            assert body["output_schema"] == deals.OUTPUT_SCHEMA and "Lidl Plus" in body["goal"]
            return httpx.Response(200, json={"run_id": "r1", "error": None})
        return httpx.Response(200, json={"run_id": "r1", "status": status, "result": LIDL_RUN["result"],
                                         "num_of_steps": 48, "error": None if status == "COMPLETED" else "blocked"})
    return TinyFish("test-key", transport=httpx.MockTransport(handler))


def test_fetch_runs_allowed_chains_and_reports_failures():
    out = deals.fetch(_agent(), _Robots(True), ["lidl"], today=TODAY, timeout_s=5)
    assert len(out["lidl"]) >= 15
    failed = deals.fetch(_agent("FAILED"), _Robots(True), ["lidl"], today=TODAY, timeout_s=5)
    assert isinstance(failed["lidl"], RuntimeError)
    blocked = deals.fetch(_agent(), _Robots(False), ["lidl"], today=TODAY, timeout_s=5)
    assert isinstance(blocked["lidl"], PermissionError)


def test_output_schema_uses_nullable_not_type_arrays():
    # TinyFish rejects JSON-schema type arrays ("type": ["string", "null"]) with INVALID_INPUT.
    fields = deals.OUTPUT_SCHEMA["properties"]["offers"]["items"]["properties"]
    assert all(isinstance(f["type"], str) for f in fields.values())
    assert fields["regular_price_eur"] == {"type": "number", "nullable": True}


def test_one_malformed_poll_does_not_lose_the_finished_runs(monkeypatch):
    """A run whose status page answers HTML (or a non-object) is retried; the completed run is still returned."""
    monkeypatch.setattr("koshiyam_scrapers.tinyfish.time.sleep", lambda s: None)
    polls = {"run-b": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/runs/run-a"):
            return httpx.Response(200, json={"status": "COMPLETED", "result": {"offers": []}, "num_of_steps": 3})
        if request.url.path.endswith("/runs/run-b"):
            polls["run-b"] += 1
            if polls["run-b"] == 1:
                return httpx.Response(200, text="<html>gateway</html>")
            if polls["run-b"] == 2:
                return httpx.Response(200, json=["not", "an", "object"])
            return httpx.Response(200, json={"status": "COMPLETED", "result": None, "num_of_steps": "n/a"})
        return httpx.Response(200, json={})

    with TinyFish("test-key", transport=httpx.MockTransport(handler)) as agent:
        results = agent.wait_all(["run-a", "run-b"], timeout_s=60, poll_s=0)
    assert results["run-a"].status == "COMPLETED"
    assert results["run-b"].status == "COMPLETED"
    assert polls["run-b"] == 3
