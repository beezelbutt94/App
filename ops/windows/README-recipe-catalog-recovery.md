# KoShiYam recipe catalog recovery — issue #182

**NO-GO for production migrations until a real backup has been restored and approved.**

## Included tools

- .github/scripts/recipe_catalog_recovery_gate.py: offline, fail-closed evidence validator. It does not execute SQL, attest evidence authenticity, or approve production.
- .github/scripts/test_recipe_catalog_recovery_gate.py: synthetic pass/fail tests in regular CI. No production credentials.
- ops/windows/Invoke-KoShiYamProductionBackup.ps1: explicit Windows 11 production pg_dump (PostgreSQL 17), private local destination, SHA-256 receipt.
- ops/windows/Invoke-KoShiYamRestoreDrill.ps1: checksum-checked restore to pre-created EMPTY localhost PostgreSQL 17 DB named koshiyam_restore_*.
- .gitignore prevents accidental commits of dump, receipt and private evidence files.

## Operator-only instructions

1. Install PostgreSQL 17 client tools on an owner-controlled Windows 11 workstation. Prepare a private ENCRYPTED volume, never a Git repository or public synced folder. Verify BitLocker or equivalent before beginning.
2. Provide connection settings privately: PGHOST=db.vrmcostsvticqtyqycky.supabase.co, PGPORT=5432, PGDATABASE=postgres, PGUSER and private password/pgpass; require PGSSLMODE=verify-full and trusted PGSSLROOTCERT. Do not share passwords in chat, logs or PRs.
3. Run: powershell -NoProfile -File .\ops\windows\Invoke-KoShiYamProductionBackup.ps1 -OutputDirectory 'X:\EncryptedPrivateBackups'. This action only backs up; it does not migrate.
4. Record archive hash and size. Inspect actual backup completeness and encrypted storage. The output receipt itself marks encryption and restore as NOT verified.
5. On an isolated LOCAL PostgreSQL 17/PostGIS instance, create a new empty DB named koshiyam_restore_182 and set PGHOST=localhost, PGPORT=5432. Run: powershell -NoProfile -File .\ops\windows\Invoke-KoShiYamRestoreDrill.ps1 -BackupFile '<private archive>' -BackupSha256 '<64 hex>' -TargetDatabase 'koshiyam_restore_182'.
6. If vanilla restore fails due to Supabase-managed roles/extensions/auth, STOP and prepare a safely sanitized compatible test baseline, not live SQL changes. Verify role mapping, RLS/grants, data counts, backup recovery time and migration history.
7. On a second disposable copy of the ACTUAL restored baseline, apply the unmodified catalog v1 SQL, then publisher SQL, then supabase/migrations/20261206101000_recipes_published_read.sql. That third file is required every time, including in production: catalog v1 creates the recipes_published_read policy comparing the wrong column (signed-in users see no recipe), and this file replaces it. It is safe to run again when the migration history already lists it (it did nothing while the catalog was absent). Then run catalog, publisher and security fixtures, supabase/tests/access_hardening.sql (a published recipe must be visible to a signed-in user), and real authenticated API, Android v5-to-v6, concurrent publisher and rollback tests.
8. Independently compute SHA-256 of each migration (the two catalog files and 20261206101000_recipes_published_read.sql). Write a PRIVATE recovery evidence JSON with keys project_id, production_writes_allowed=false, schema_tables_missing (12 catalog tables), production_migration_versions (full read-only list), migration_sha256, backup, restore, verified_tests and owner_approval.
9. Use the schema/field expectations in .github/scripts/recipe_catalog_recovery_gate.py and run: python .github/scripts/recipe_catalog_recovery_gate.py --repo-root . --evidence X:\EncryptedPrivateBackups\koshiyam.recovery-evidence.json. Never commit the evidence JSON.
10. Passing this gate is an internal consistency signal, NOT verified backup provenance, production authorization or permission to apply SQL. The owner must separately approve the exact immutable SQL hashes, private restore evidence, downtime window, operator and recovery plan.

## Required evidence details

- backup: absolute path outside repo, sha256, bytes, captured_at (ISO UTC under 24h), encrypted_storage_verified=true only after independent operator check.
- restore: isolated=true, successful=true, production_target=false, source_backup_sha256 matching local backup, operator, log_reference.
- verified_tests: catalog_migration_replay, catalog_security, publisher, actual_baseline_upgrade, api_rls, published_recipe_read, android_v5_to_v6, concurrent_publisher, rollback_rehearsal. Each must be independently verified true. published_recipe_read means: after the three files, a signed-in user reads a published recipe from public.recipes.
- owner_approval: approved=true, scope=catalog_ddl_only, owner, approved_at, maintenance_start, maintenance_end, rollback_operator, evidence_reference.

## Safety limitations

These tools do NOT automate production DDL, Supabase migration-history writes, catalog activation, billing, or APK publishing. They do not guarantee complete Supabase Auth/Storage recovery. Synthetic CI replay is not proof of actual production restoration. No encrypted archive is ever uploaded or made available to GitHub Actions.

See docs/release/ISSUE_182_OWNER_APPROVAL_PACKET_20261107.md and docs/release/ISSUE_182_RECIPE_CATALOG_STAGING_20261107.md.
