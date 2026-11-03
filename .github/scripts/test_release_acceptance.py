import copy
from datetime import datetime, timedelta, timezone
import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("acceptance", Path(__file__).with_name("release-acceptance.py"))
acceptance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acceptance)


class ReleaseAcceptance(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 11, 3, 12, tzinfo=timezone.utc)
        self.metadata = dict(sourceCommit="a" * 40, sha256="b" * 64, versionCode=100125,
            versionName="1.3.9+125.aaaaaaa", certificateSha256="c" * 64,
            sourceRun="https://github.com/beezelbutt94/App/actions/runs/123")
        self.record = dict(schemaVersion=1, status="approved", candidate=copy.deepcopy(self.metadata),
            gates=[dict(id=g, status="passed", testedBy="QA tester", testedAt=self.now.isoformat(), evidence=["https://example.test/qa-evidence"]) for g in acceptance.GATES],
            approval=dict(approvedBy="Release owner", approvedAt=self.now.isoformat()))

    def check(self):
        return acceptance.check_acceptance(self.record, self.metadata, "b" * 64, self.now)

    def test_complete_matching_evidence_is_accepted(self):
        self.assertTrue(self.check()["accepted"])

    def test_pending_release_is_not_accepted(self):
        self.record["status"] = "not_ready"
        with self.assertRaises(ValueError): self.check()

    def test_every_gate_is_mandatory(self):
        for status in ["pending", "failed", "blocked", "skipped"]:
            self.record["gates"][0]["status"] = status
            with self.subTest(status=status), self.assertRaises(ValueError): self.check()

    def test_hash_and_source_are_bound_to_acceptance(self):
        for field in self.metadata:
            with self.subTest(field=field), self.assertRaises(ValueError):
                modified = copy.deepcopy(self.record)
                modified["candidate"][field] = "different"
                acceptance.check_acceptance(modified, self.metadata, "b" * 64, self.now)

    def test_file_hash_is_verified(self):
        with self.assertRaises(ValueError):
            acceptance.check_acceptance(self.record, self.metadata, "d" * 64, self.now)

    def test_missing_or_duplicate_gate_is_rejected(self):
        self.record["gates"][0] = copy.deepcopy(self.record["gates"][1])
        with self.assertRaises(ValueError): self.check()

    def test_evidence_and_named_tester_are_required(self):
        self.record["gates"][0]["evidence"] = []
        with self.assertRaises(ValueError): self.check()
        self.record["gates"][0]["evidence"] = ["https://example.test/evidence"]
        self.record["gates"][0]["testedBy"] = "pending"
        with self.assertRaises(ValueError): self.check()

    def test_stale_or_future_or_undated_evidence_is_rejected(self):
        for value in [(self.now - timedelta(hours=73)).isoformat(), (self.now + timedelta(hours=1)).isoformat(), "2026-11-03T12:00:00", None]:
            self.record["gates"][0]["testedAt"] = value
            with self.subTest(value=value), self.assertRaises(ValueError): self.check()

    def test_approval_cannot_precede_tests(self):
        self.record["approval"]["approvedAt"] = (self.now - timedelta(hours=1)).isoformat()
        with self.assertRaises(ValueError): self.check()

    def test_source_ci_requires_all_quality_jobs(self):
        with patch.object(acceptance, "github", side_effect=[dict(head_sha="a" * 40, event="push", head_branch="main"), {"jobs": []}]):
            with self.assertRaises(ValueError): acceptance.verify_ci(self.metadata)

    def test_code_changes_invalidate_acceptance(self):
        with patch.object(acceptance.subprocess, "check_output", return_value="backend/api/health.ts\n"):
            with self.assertRaises(ValueError): acceptance.verify_source("a" * 40)
        with patch.object(acceptance.subprocess, "check_output", return_value="web/public/download/koshiyam.apk\ndocs/release/acceptance.json\n"):
            acceptance.verify_source("a" * 40)


if __name__ == "__main__":
    unittest.main()
