#!/usr/bin/env python3
"""Fail closed on duplicate migration IDs and missing catalog migration contracts.

Static repository check only. It neither accesses nor certifies a deployed database.
"""
from __future__ import annotations
import argparse
from collections import defaultdict
from pathlib import Path
import re
import sys

RECIPE_FILES = (
    "20261105090000_recipe_catalog_v1.sql",
    "20261105091000_recipe_catalog_publisher.sql",
)
# Catalog v1 creates recipes_published_read comparing the wrong column; this later file replaces it and is applied
# again after the catalog wherever the catalog is installed late.
READ_POLICY_FIX = "20261206101000_recipes_published_read.sql"
MIGRATION_RE = re.compile(r"^(\d{14})_[a-zA-Z0-9_-]+\.sql$")
REQUIRED_TABLES = {
    RECIPE_FILES[0]: ("recipes", "recipe_versions", "recipe_ingredients", "recipe_steps", "recipe_nutrition", "ingredient_measure_conversions", "product_ingredient_match_candidates", "product_label_evidence", "recipe_catalog_control", "recipe_catalog_changes"),
    RECIPE_FILES[1]: ("recipe_version_approvals", "recipe_catalog_retirements"),
}
REQUIRED_FIXTURES = ("recipe_catalog.sql", "recipe_catalog_publisher.sql")


def inspect(migrations: Path, fixtures: Path) -> list[str]:
    errors: list[str] = []
    by_version: dict[str, list[str]] = defaultdict(list)
    for f in migrations.glob("*.sql"):
        match = MIGRATION_RE.fullmatch(f.name)
        if not match:
            errors.append(f"invalid migration filename: {f.name}")
        else:
            by_version[match.group(1)].append(f.name)
    for version, names in sorted(by_version.items()):
        if len(names) != 1:
            errors.append(f"duplicate migration version {version}: {', '.join(sorted(names))}")
    for filename in RECIPE_FILES:
        f = migrations / filename
        if not f.is_file():
            errors.append(f"required catalog migration missing: {filename}")
            continue
        sql = f.read_text(encoding="utf-8")
        for table in REQUIRED_TABLES[filename]:
            if not re.search(r"\bcreate\s+table\s+public\." + table + r"\b", sql, re.I):
                errors.append(f"{filename}: missing creation of public.{table}")
            if not re.search(r"\balter\s+table\s+public\." + table + r"\s+enable\s+row\s+level\s+security\b", sql, re.I):
                errors.append(f"{filename}: missing RLS enablement for public.{table}")
    fix = migrations / READ_POLICY_FIX
    if not fix.is_file():
        errors.append(f"required catalog follow-up migration missing: {READ_POLICY_FIX}")
    else:
        sql = fix.read_text(encoding="utf-8")
        if not re.search(r"\brv\.recipe_id\s*=\s*recipes\.id\b", sql):
            errors.append(f"{READ_POLICY_FIX}: recipes_published_read must compare rv.recipe_id with recipes.id")
        if not re.search(r"to_regclass\('public\.recipes'\)\s+is\s+not\s+null", sql, re.I) or \
                not re.search(r"\bdrop\s+policy\s+if\s+exists\s+recipes_published_read\b", sql, re.I):
            errors.append(f"{READ_POLICY_FIX}: must be re-runnable and skip a database without the catalog")
        if any(READ_POLICY_FIX[:14] <= filename[:14] for filename in RECIPE_FILES):
            errors.append(f"{READ_POLICY_FIX}: must sort after the catalog migrations")
    for filename in REQUIRED_FIXTURES:
        if not (fixtures / filename).is_file():
            errors.append(f"missing catalog test fixture: {filename}")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--migrations", type=Path, default=Path("supabase/migrations"))
    parser.add_argument("--tests", type=Path, default=Path("supabase/tests"))
    args = parser.parse_args()
    errors = inspect(args.migrations, args.tests)
    if errors:
        print("\n".join(f"ERROR: {error}" for error in errors), file=sys.stderr)
        return 1
    print("Static catalog migration checks: OK (NOT production or staging verification)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
