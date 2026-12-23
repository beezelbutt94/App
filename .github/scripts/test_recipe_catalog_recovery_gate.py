"""Offline proof that incomplete or unsafe recovery evidence is rejected."""
from __future__ import annotations
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "recipe_catalog_recovery_gate", Path(__file__).with_name("recipe_catalog_recovery_gate.py")
)
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)


class RecoveryGateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        path = self.root / "supabase" / "migrations"
        path.mkdir(parents=True)
        checksums = {}
        for filename in gate.MIGRATIONS + gate.FOLLOW_UP_MIGRATIONS:
            p = path / filename
            p.write_text("create table test_fixture(id int);\n", encoding="utf-8")
            checksums[filename] = sha256(p.read_bytes()).hexdigest()
        private_tmp = tempfile.TemporaryDirectory()
        self.addCleanup(private_tmp.cleanup)
        self.backup = Path(private_tmp.name) / "archive.dump"
        self.backup.write_bytes(b"postgres-backup-synthetic-only" * 100)
        self.now = datetime(2026, 11, 11, 10, 0, tzinfo=timezone.utc)
        self.base = {
            "project_id": gate.EXPECTED_PROJECT,
            "production_writes_allowed": False,
            "schema_tables_missing": list(gate.REQUIRED_TABLES),
            "production_migration_versions": ["20261110212530"],
            "migration_sha256": checksums,
            "backup": {
                "path": str(self.backup),
                "sha256": sha256(self.backup.read_bytes()).hexdigest(),
                "bytes": self.backup.stat().st_size,
                "captured_at": (self.now - timedelta(hours=1)).isoformat(),
                "encrypted_storage_verified": True,
            },
            "restore": {
                "isolated": True, "successful": True,
                "production_target": False,
                "source_backup_sha256": sha256(self.backup.read_bytes()).hexdigest(),
                "operator": "test-operator",
                "log_reference": "private-restore-log",
            },
            "verified_tests": {key: True for key in (
                "catalog_migration_replay", "catalog_security", "publisher",
                "actual_baseline_upgrade", "api_rls", "published_recipe_read", "android_v5_to_v6",
                "concurrent_publisher", "rollback_rehearsal")},
            "owner_approval": {
                "approved": True, "scope": "catalog_ddl_only",
                "owner": "test-owner",
                "approved_at": (self.now - timedelta(minutes=10)).isoformat(),
                "maintenance_start": (self.now + timedelta(minutes=10)).isoformat(),
                "maintenance_end": (self.now + timedelta(minutes=40)).isoformat(),
                "rollback_operator": "test-operator",
                "evidence_reference": "private-approval-record",
            },
        }

    def check(self, data):
        return gate.verify(data, self.root, self.now)

    def test_complete_fixture_passes_non_authoritative_evidence_gate(self):
        self.assertEqual(self.check(self.base), [])

    def test_missing_backup_fails(self):
        data = deepcopy(self.base)
        data["backup"]["path"] = str(self.root / "missing.dump")
        self.assertTrue(any("Backup" in error for error in self.check(data)))

    def test_repository_backup_is_rejected(self):
        data = deepcopy(self.base)
        target = self.root / "sensitive.dump"
        target.write_bytes(self.backup.read_bytes())
        data["backup"]["path"] = str(target)
        self.assertTrue(any("repository" in error for error in self.check(data)))

    def test_modified_backup_fails_hash(self):
        self.backup.write_bytes(b"changed" * 600)
        self.assertTrue(any("checksum" in error for error in self.check(self.base)))

    def test_migration_tampering_fails(self):
        p = self.root / "supabase" / "migrations" / gate.MIGRATIONS[0]
        p.write_text("changed migration", encoding="utf-8")
        self.assertTrue(any("Migration SHA-256" in error for error in self.check(self.base)))

    def test_expired_backup_fails(self):
        data = deepcopy(self.base)
        data["backup"]["captured_at"] = (self.now - timedelta(days=4)).isoformat()
        self.assertTrue(any("fresh" in error for error in self.check(data)))

    def test_applied_migration_history_is_not_marked_safe(self):
        data = deepcopy(self.base)
        data["production_migration_versions"].append("20261105090000")
        self.assertTrue(any("already recorded" in error for error in self.check(data)))

    def test_read_policy_follow_up_must_be_pinned_and_tested_but_may_already_be_recorded(self):
        follow_up = gate.FOLLOW_UP_MIGRATIONS[0]
        recorded = deepcopy(self.base)
        recorded["production_migration_versions"].append(follow_up[:14])
        self.assertEqual(self.check(recorded), [])
        unpinned = deepcopy(self.base)
        del unpinned["migration_sha256"][follow_up]
        self.assertTrue(any(follow_up in error for error in self.check(unpinned)))
        untested = deepcopy(self.base)
        untested["verified_tests"]["published_recipe_read"] = False
        self.assertTrue(any("published_recipe_read" in error for error in self.check(untested)))
        (self.root / "supabase" / "migrations" / follow_up).unlink()
        self.assertTrue(any("absent: " + follow_up in error for error in self.check(self.base)))

    def test_missing_restore_and_unapproved_owner_fail(self):
        data = deepcopy(self.base)
        data["restore"]["successful"] = False
        data["owner_approval"]["approved"] = False
        errors = self.check(data)
        self.assertTrue(any("restore" in error for error in errors))
        self.assertTrue(any("approval" in error for error in errors))

    def test_wrong_target_and_missing_rls_test_fail(self):
        data = deepcopy(self.base)
        data["project_id"] = "another-project"
        data["restore"]["production_target"] = True
        data["verified_tests"]["api_rls"] = False
        errors = self.check(data)
        self.assertTrue(any("identity" in error for error in errors))
        self.assertTrue(any("not be production" in error for error in errors))
        self.assertTrue(any("api_rls" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
