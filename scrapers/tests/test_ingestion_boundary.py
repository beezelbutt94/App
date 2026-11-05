from datetime import date
from decimal import Decimal
from unittest.mock import patch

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
def test_ai_deals_cannot_write_canonical_catalog_even_on_success(monkeypatch, source, outcome):
    # The old canonical AI path is intentionally disabled. All AI runs must go
    # through the immutable Edge capture; this legacy helper must fail closed.
    with patch.object(run, "_ingest") as writer, patch.object(run, "Database") as database:
        assert run.ingest_deals(None, [source], set(), IngredientMatcher(), object()) == 1
        writer.assert_not_called()
        database.assert_not_called()
