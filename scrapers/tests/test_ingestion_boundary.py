from unittest.mock import patch

import pytest

from koshiyam_scrapers import run
from koshiyam_scrapers.matcher import IngredientMatcher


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


@pytest.mark.parametrize("selection", ["", "oops", "kzp,", "deals", "kzp,kzp", "kzp,tinyfish"])
def test_reject_invalid_selection_before_io(selection, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "unused")
    with patch.object(run, "Database") as db, patch.object(run, "PoliteClient") as client:
        assert run.main(["--sources", selection]) == 2
        db.assert_not_called()
        client.assert_not_called()


def test_legacy_requires_restricted_role_before_maintenance(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "unused")
    with patch.object(run, "Database") as factory, patch.object(run, "PoliteClient") as client:
        db = factory.return_value
        db.assert_ingestion_scope.side_effect = PermissionError("restricted role required")
        assert run.run(["kzp", "kaufland", "billa"]) == 2
        db.assert_ingestion_scope.assert_called_once_with()
        db.refresh_baselines_and_prune.assert_not_called()
        db.close.assert_called_once_with()
        client.assert_not_called()


def test_staged_dry_run_never_starts_provider(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    with patch.object(run.staged_ingestion.tinyfish, "TinyFish") as provider, patch.object(run, "Database") as db:
        assert run.main(["--sources", "tinyfish", "--dry-run"]) == 0
        provider.assert_not_called()
        db.assert_not_called()
