#!/usr/bin/env python3
"""Read-only migration history checker. Never connects to or changes a database."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

PATTERN = re.compile(r"^(\d{14})_.+\.sql$")


def check(history: Path, migration_dir: Path) -> tuple[list[str], list[str]]:
    entries = json.loads(history.read_text(encoding="utf-8"))["migrations"]
    remote = {entry["remote_version"] for entry in entries}
    local = set()
    for path in migration_dir.glob("*.sql"):
        match = PATTERN.fullmatch(path.name)
        if match:
            local.add(match.group(1))
    return sorted(remote - local), sorted(local - remote)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--history", type=Path, default=Path("docs/release/SUPABASE_MIGRATION_HISTORY_20261114.json"))
    parser.add_argument("--migration-dir", type=Path, default=Path("supabase/migrations"))
    parser.add_argument("--strict", action="store_true", help="Exit nonzero for version drift")
    args = parser.parse_args()
    missing, extra = check(args.history, args.migration_dir)
    print(f"Remote-only versions: {len(missing)}")
    for version in missing:
        print(f"  remote-only: {version}")
    print(f"Local-only versions: {len(extra)}")
    for version in extra:
        print(f"  local-only: {version}")
    if missing or extra:
        print("Migration history is not aligned. Do not use migration repair automatically.")
    return int(args.strict and bool(missing or extra))


if __name__ == "__main__":
    raise SystemExit(main())
