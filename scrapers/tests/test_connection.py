from unittest.mock import patch

from psycopg.conninfo import conninfo_to_dict

from koshiyam_scrapers.db import Database


def test_session_pooler_override_preserves_credentials_and_database():
    dsn = "postgresql://postgres.project:test-only-password@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
    with patch("koshiyam_scrapers.db.psycopg.connect") as connect:
        Database(dsn, host="aws-1-eu-central-1.pooler.supabase.com")
    options = connect.call_args.kwargs
    actual = conninfo_to_dict(connect.call_args.args[0], host=options["host"])
    assert actual["host"] == "aws-1-eu-central-1.pooler.supabase.com"
    assert actual["user"] == "postgres.project"
    assert actual["password"] == "test-only-password"
    assert actual["dbname"] == "postgres"
    assert actual["port"] == "5432"
    assert options["autocommit"] is False


def test_no_override_keeps_the_original_connection_settings():
    dsn = "host=localhost dbname=testdb user=testuser"
    with patch("koshiyam_scrapers.db.psycopg.connect") as connect:
        Database(dsn)
    assert conninfo_to_dict(connect.call_args.args[0])["host"] == "localhost"
    assert "host" not in connect.call_args.kwargs
