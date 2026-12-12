# Supabase Preview: migration history drift — 2026-11-14

## Verified root cause

The Supabase Preview check fails with `Remote migration versions not found in local migrations directory` because the production migration history and repository `main` do not share the same version identifiers.

- Project: `vrmcostsvticqtyqycky`
- Repository: `beezelbutt94/App`
- Git tree: `3483c6083b0fcb492daff2a9900707640dbe879e`
- Remote applied-history rows: **54**
- Local migration SQL files: **51**
- Remote versions without a matching local filename: **49**
- Local versions not recorded remotely: **46**
- Versions appearing in both sets: **5**

The machine-readable matrix `SUPABASE_MIGRATION_HISTORY_20261114.json` lists each remote version, whether an exact filename exists, possible similarly named source files, and metadata about the remote recorded SQL. **A matching name is not proof of SQL equivalence.**

Examples:
- Remote `20261027072625_core_schema` differs in timestamp from local `20261027000100_core_schema.sql`.
- Remote `20261103193426_shield_hardening_rpc` and `20261103193435_shield_hardening_grants` correspond only approximately to a combined local hardening file.
- Some remote applied-history rows have no stored SQL statements even though their similarly named local migration files contain SQL.
- Repository contains recipe catalog migration files not recorded in production history. The missing recipe tables from issue #182 remain a separate schema dependency.

## Why auto-repair is unsafe

`supabase migration repair --status reverted` for the 49 remote versions would falsify the existing production history. Re-running the local 46 migrations could duplicate objects, reorder dependencies, change grants/RLS, or fail midway. Renaming files based only on their names could similarly mark different SQL as equivalent.

No production backup with a verified isolated restore has been established. **Do not run either operation on production.**

## Safe reconciliation steps

1. **Backup gate:** Create an encrypted full PostgreSQL 17 production logical backup, including `supabase_migrations.schema_migrations`, and verify a restore to a disposable local PostgreSQL 17 instance.
2. **Statement comparison:** Compare each remote recorded migration statement against its candidate local SQL (byte-for-byte and semantic comparison). Investigate empty-statement history rows; for these, compare actual database schema against the migration's intended effects.
3. **Canonical history branch:** Prepare a separate PR containing a clean, deterministic migration sequence that preserves all historically applied SQL and carries unapplied migrations in dependency order. Never silently overwrite or discard existing SQL; preserve old files outside the active `supabase/migrations` directory as an audit archive.
4. **Isolated Supabase Preview:** Test on a fresh disposable branch/database. Verify schema, RLS, functions, table counts and migrations; ensure recipe catalog compatibility.
5. **Only after evidence:** Obtain explicit owner approval for any production migration history changes or DDL, then rerun the affected Supabase Preview check.

This PR records evidence and blocks unsafe assumptions. It **does not** claim to resolve the failing Supabase Preview check.

Documentation: https://supabase.com/docs/guides/deployment/database-migrations

## Follow-up, 12 December 2026

Step 2 above (compare the actual schema with the migrations' intended effects) was done read-only on 12 December:
`SUPABASE_SCHEMA_PARITY_2026-12-12.md`. Four production records had no repository file and changed the schema; they
are now files with production's versions and recorded SQL. A clean replay of the repository matches production in
every object class except three recorded differences. Steps 1, 3, 4 and 5 are untouched: no backup was taken, the
ledger was not changed, and the Supabase Preview check still fails for the reason given at the top.
