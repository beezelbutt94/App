#!/usr/bin/env python3
"""Fail-closed, offline evidence verifier for KoShiYam recipe-catalog recovery.

This tool NEVER connects to production or applies SQL. A PASS is a paperwork and
local-file consistency gate, NOT proof that a real backup/restore succeeded.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
import sys

EXPECTED_PROJECT = "vrmcostsvticqtyqycky"
MIGRATIONS = (
    "20261105090000_recipe_catalog_v1.sql",
    "20261105091000_recipe_catalog_publisher.sql",
)
# Applied right after the catalog files, every time: catalog v1 creates recipes_published_read comparing the wrong
# column, and this file replaces it. It does nothing while the catalog is absent, so production records it before the
# catalog exists; unlike the catalog files it may therefore already be in the migration history.
FOLLOW_UP_MIGRATIONS = (
    "20261206101000_recipes_published_read.sql",
)
REQUIRED_TABLES = (
    "recipes", "recipe_versions", "recipe_ingredients", "recipe_steps",
    "recipe_nutrition", "ingredient_measure_conversions",
    "product_ingredient_match_candidates", "product_label_evidence",
    "recipe_catalog_control", "recipe_catalog_changes",
    "recipe_version_approvals", "recipe_catalog_retirements",
)
HASH = re.compile(r"^[0-9a-f]{64}$")

def file_sha256(path: Path) -> str:
    digest = sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()



def parse_utc(value: object) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        result = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if result.tzinfo is None:
            return None
        return result.astimezone(timezone.utc)
    except ValueError:
        return None


def verify(evidence: dict, root: Path, now: datetime) -> list[str]:
    errors: list[str] = []
    if evidence.get("project_id") != EXPECTED_PROJECT:
        errors.append("Wrong or missing production project identity.")
    if evidence.get("production_writes_allowed") is not False:
        errors.append("Evidence must explicitly keep production writes disabled.")
    if evidence.get("schema_tables_missing") != list(REQUIRED_TABLES):
        errors.append("Expected 12 missing catalog tables must be acknowledged in order.")

    versions = evidence.get("production_migration_versions")
    if not isinstance(versions, list) or not all(isinstance(x, str) and x.isdigit() for x in versions):
        errors.append("Production migration history must be an explicit read-only snapshot.")
    else:
        for migration in MIGRATIONS:
            if migration[:14] in versions:
                errors.append("Catalog migration already recorded; stop and investigate actual schema.")

    src = evidence.get("migration_sha256")
    if not isinstance(src, dict):
        src = {}
    for filename in MIGRATIONS + FOLLOW_UP_MIGRATIONS:
        target = root / "supabase" / "migrations" / filename
        if not target.is_file():
            errors.append("Source migration is absent: " + filename)
            continue
        actual = file_sha256(target)
        pinned = src.get(filename)
        if not isinstance(pinned, str) or not HASH.fullmatch(pinned) or pinned != actual:
            errors.append("Migration SHA-256 not independently pinned or differs: " + filename)

    backup = evidence.get("backup")
    if not isinstance(backup, dict):
        backup = {}
    backup_path = backup.get("path")
    backup_time = parse_utc(backup.get("captured_at"))
    if not isinstance(backup_path, str) or not backup_path:
        errors.append("Private backup path missing.")
    else:
        path = Path(backup_path)
        # Do not accept a repository-relative path or uploaded CI artifact.
        if not path.is_absolute() or not path.is_file():
            errors.append("Backup must exist at an absolute private operator path.")
        elif path.resolve().is_relative_to(root.resolve()):
            errors.append("Backup may not be stored inside the repository.")
        elif path.stat().st_size < 1024:
            errors.append("Backup too small to be considered a usable database dump.")
        else:
            expected = backup.get("sha256")
            if not isinstance(expected, str) or not HASH.fullmatch(expected):
                errors.append("Backup SHA-256 evidence missing.")
            elif file_sha256(path) != expected:
                errors.append("Backup checksum mismatch.")
            if backup.get("bytes") != path.stat().st_size:
                errors.append("Backup size mismatch.")
    if backup.get("encrypted_storage_verified") is not True:
        errors.append("Operator must verify encrypted, access-controlled backup storage.")
    if backup_time is None or backup_time > now or now - backup_time > timedelta(hours=24):
        errors.append("Backup must be fresh (within 24 hours), timestamped in UTC.")

    restore = evidence.get("restore")
    if not isinstance(restore, dict):
        restore = {}
    if restore.get("isolated") is not True or restore.get("successful") is not True:
        errors.append("Successful isolated real-backup restore evidence is missing.")
    if restore.get("source_backup_sha256") != backup.get("sha256"):
        errors.append("Restored backup hash is not the same as the checked archive.")
    if restore.get("production_target") is not False:
        errors.append("Restore target must not be production.")
    if not restore.get("operator") or not restore.get("log_reference"):
        errors.append("Restore operator and private log reference are required.")

    tests = evidence.get("verified_tests")
    if not isinstance(tests, dict):
        tests = {}
    for key in ("catalog_migration_replay", "catalog_security", "publisher",
                "actual_baseline_upgrade", "api_rls", "published_recipe_read", "android_v5_to_v6",
                "concurrent_publisher", "rollback_rehearsal"):
        if tests.get(key) is not True:
            errors.append("Missing verified recovery test: " + key)

    approval = evidence.get("owner_approval")
    if not isinstance(approval, dict):
        approval = {}
    if approval.get("approved") is not True or approval.get("scope") != "catalog_ddl_only":
        errors.append("Explicit owner approval limited to catalog DDL is missing.")
    approved_at = parse_utc(approval.get("approved_at"))
    if approved_at is None or approved_at > now or not approval.get("owner"):
        errors.append("Owner identity and valid approval timestamp required.")
    start = parse_utc(approval.get("maintenance_start"))
    end = parse_utc(approval.get("maintenance_end"))
    if start is None or end is None or start >= end or end < now:
        errors.append("Valid future or current maintenance window is missing.")
    if not approval.get("rollback_operator") or not approval.get("evidence_reference"):
        errors.append("Approval reference and rollback operator required.")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", required=True, type=Path,
                        help="Private JSON evidence file. Never commit real evidence or credentials.")
    parser.add_argument("--repo-root", type=Path, default=Path("."))
    args = parser.parse_args()
    try:
        document = json.loads(args.evidence.read_text(encoding="utf-8"))
        if not isinstance(document, dict):
            raise ValueError("Evidence root must be an object")
    except (OSError, ValueError) as exc:
        print("NO-GO: cannot read evidence: " + str(exc), file=sys.stderr)
        return 2
    errors = verify(document, args.repo_root, datetime.now(timezone.utc))
    if errors:
        for error in errors:
            print("NO-GO: " + error, file=sys.stderr)
        return 1
    print("EVIDENCE GATE PASSED: operator review still required. No SQL was executed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
