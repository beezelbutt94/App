from datetime import date
from decimal import Decimal
from unittest.mock import Mock, patch

import pytest

from koshiyam_scrapers import run
from koshiyam_scrapers.http import PoliteClient
from koshiyam_scrapers.matcher import IngredientMatcher
from koshiyam_scrapers.models import RawOffer


def test_tinyfish_only_fails_before_db_access_without_its_own_key(monkeypatch):
    monkeypatch.delenv("TINYFISH_API_KEY", raising=False)
    monkeypatch.setenv("DATABASE_URL", "postgresql://unused")
    with patch.object(run, "Database") as database:
        assert run.run(["tinyfish"]) == 2
        database.assert_not_called()


def test_default_ingestion_uses_tinyfish(monkeypatch):
    monkeypatch.delenv("SCRAPER_SOURCES", raising=False)
    with patch.object(run, "run", return_value=0) as ingestion:
        assert run.main(["--dry-run"]) == 0
        ingestion.assert_called_once_with(["tinyfish"], dry_run=True)


@pytest.mark.parametrize("role", [("postgres", True, True), ("koshiyam_scraper", False, True)])
def test_ingestion_rejects_owner_or_bypass_credentials(role):
    from koshiyam_scrapers.db import Database

    with patch("koshiyam_scrapers.db.psycopg.connect") as connect:
        connect.return_value.cursor.return_value.__enter__.return_value.fetchone.return_value = role
        database = Database("host=localhost dbname=testdb user=testuser")
        with pytest.raises(PermissionError, match="restricted koshiyam_scraper"):
            database.assert_ingestion_scope()


def test_ingestion_accepts_only_its_scoped_role():
    from koshiyam_scrapers.db import Database

    with patch("koshiyam_scrapers.db.psycopg.connect") as connect:
        connect.return_value.cursor.return_value.__enter__.return_value.fetchone.return_value = ("koshiyam_scraper", False, False)
        Database("host=localhost dbname=testdb user=testuser").assert_ingestion_scope()


@pytest.mark.parametrize("source", ["tinyfish", "deals"])
@pytest.mark.parametrize("outcome", ["failed", "empty", "valid"])
def test_required_provider_failures_cannot_report_a_successful_run(monkeypatch, source, outcome):
    monkeypatch.setenv("TINYFISH_API_KEY", "unit-test-only")
    monkeypatch.setattr(run.deals, "SITES", {"lidl": run.deals.SITES["lidl"]})
    monkeypatch.setattr(run.deals, "WEEKLY_CHAINS", {"lidl"})
    offers = [RawOffer(chain="lidl", source="scraper", product_code=f"yogurt-{i}", name="Кисело мляко 400 g",
                       price_eur=Decimal("1.20"), promo_price_eur=None,
                       valid_from=date(2026, 11, 4), valid_to=date(2026, 11, 10)) for i in range(5)]
    result = RuntimeError("Provider unavailable") if outcome == "failed" else [] if outcome == "empty" else offers
    with patch.object(run.deals, "fetch", return_value={"lidl": result}), PoliteClient() as client:
        failures = run.ingest_deals(None, [source], set(), IngredientMatcher(), client)
    if source == "tinyfish" and outcome != "valid":
        assert failures > 0
    else:
        assert failures == 0


def test_optional_deals_cannot_recover_provider_credentials_from_the_database(monkeypatch):
    monkeypatch.delenv("TINYFISH_API_KEY", raising=False)
    database = Mock()
    with patch.object(run.tinyfish, "TinyFish") as provider, PoliteClient() as client:
        assert run.ingest_deals(database, ["deals"], set(), IngredientMatcher(), client) == 0
    assert database.mock_calls == []
    provider.assert_not_called()


def test_configuration_check_without_a_dsn_cannot_open_a_connection(monkeypatch):
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with patch.object(run, "Database") as database:
        assert run.main(["--check-config"]) == 2
    database.assert_not_called()


@pytest.mark.parametrize("scenario,expected", [("scoped", 0), ("owner", 2), ("schema", 2), ("connection", 2)])
def test_configuration_preflight_is_read_only_and_never_fetches_provider_credentials(monkeypatch, caplog, scenario, expected):
    monkeypatch.setenv("DATABASE_URL", "host=db.example dbname=testdb user=koshiyam_scraper")
    with patch.object(run, "Database", autospec=True) as database, patch.object(run.tinyfish, "api_key") as provider_key:
        connection = database.return_value
        connection.missing_columns.return_value = []
        if scenario == "owner":
            connection.assert_ingestion_scope.side_effect = PermissionError("Wrong database role")
        elif scenario == "schema":
            connection.missing_columns.return_value = ["products.sold_by_weight"]
        elif scenario == "connection":
            database.side_effect = RuntimeError("password=CANARY_SHOULD_NOT_APPEAR")
        assert run.main(["--check-config"]) == expected
        provider_key.assert_not_called()
        if scenario != "connection":
            connection.close.assert_called_once()
    assert "CANARY_SHOULD_NOT_APPEAR" not in caplog.text
