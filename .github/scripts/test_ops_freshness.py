"""Regression tests for the read-only scraper freshness gate."""
import importlib.util
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location("ops_freshness", Path(__file__).with_name("ops_freshness.py"))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
NOW = datetime(2026, 11, 4, 0, 0, tzinfo=timezone.utc)


def run(chain, hours, status="ok"):
    return {"chain_code": chain, "status": status, "finished_at": (NOW - timedelta(hours=hours)).isoformat()}


class FreshnessTests(unittest.TestCase):
    def test_fresh_success(self):
        self.assertTrue(module.evaluate([run("lidl", 1)], NOW, chains=("lidl",))["ok"])

    def test_started_but_unfinished_does_not_count(self):
        row = {"chain_code": "lidl", "status": "ok",
               "started_at": NOW.isoformat(), "finished_at": None}
        self.assertFalse(module.evaluate([row], NOW, chains=("lidl",))["ok"])

    def test_old_completion_is_stale_even_if_recently_started(self):
        row = run("lidl", 50)
        row["started_at"] = NOW.isoformat()
        self.assertFalse(module.evaluate([row], NOW, chains=("lidl",))["ok"])

    def test_missing_chain_fails_closed(self):
        self.assertEqual(module.evaluate([], NOW, chains=("lidl",))["stale_chains"], ["lidl"])

    def test_failed_run_does_not_hide_old_success(self):
        rows = [run("lidl", 50), run("lidl", 1, "failed")]
        self.assertFalse(module.evaluate(rows, NOW, chains=("lidl",))["ok"])

    def test_exact_threshold_is_accepted(self):
        self.assertTrue(module.evaluate([run("lidl", 48)], NOW, chains=("lidl",))["ok"])

    def test_future_run_is_rejected(self):
        self.assertFalse(module.evaluate([run("lidl", -1)], NOW, chains=("lidl",))["ok"])

    def test_naive_timestamp_is_rejected(self):
        self.assertFalse(module.evaluate([{"chain_code": "lidl", "status": "ok",
                                            "finished_at": "2026-11-04T00:00:00"}],
                                         NOW, chains=("lidl",))["ok"])


if __name__ == "__main__":
    unittest.main()
