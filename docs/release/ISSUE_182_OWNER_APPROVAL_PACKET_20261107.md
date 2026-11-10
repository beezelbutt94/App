# KoShiYam — issue #182: Owner approval packet (NO-GO until proven)

**Prepared:** 2026-11-07 (Europe/Sofia)  
**Scope:** restore the recipe catalog schema absent from Supabase production, without yet enabling catalog flags, publishing recipes, deploying an APK, or changing billing.  
**Production project:** `vrmcostsvticqtyqycky` (region `eu-central-1`, PostgreSQL 17.11, org plan **Free**).  
**Issue:** https://github.com/beezelbutt94/App/issues/182  
**Verification PR:** https://github.com/beezelbutt94/App/pull/218  
**Owner decision:** **NOT APPROVED**. This packet records evidence; it does not authorize migration or maintenance.

## Executive decision

**Current decision: NO-GO for production DDL.** The catalog is missing in production. Free isolated CI replay proves the repo's migration sequence works on a *synthetic source-derived schema*, not on a sanitized clone of the actual production database. Production backup existence, age, completeness and restore success cannot be established from the available connected Supabase tools. The current Free organization plan does **not** include automatic daily database backups or paid PITR. No manual backup has been observed or verified.

## Evidence matrix

| Gate | Evidence as of 2026-11-07 | Status | Owner/next required action |
| --- | --- | --- | --- |
| Exact source migrations | `20261105090000_recipe_catalog_v1.sql` blob `fc8983737dc718a665a38677f8319ebeeb91a8ac`, `20261105091000_recipe_catalog_publisher.sql` blob `81bb0cd858f6d569f3bdd4a44b6e81a61f8bb33e` in GitHub `main` | Confirmed source | Pin commit and hashes for final approval; re-review if changed |
| Production schema drift | `to_regclass` NULL for `recipes`, `recipe_versions`, `recipe_catalog_changes`, `recipe_version_approvals`; versions `20261105090000` and `20261105091000` absent from production migration history | Confirmed P0 | Do **not** repair migration history by marking versions applied without executing/reconciling SQL |
| Production prerequisite keys | `ingredients.id` text PK and `base_unit` text, `products.id` uuid PK, `profiles.id` uuid PK, `app_admins.user_id` uuid PK: present | Confirmed read-only | Check all remaining referenced constraints at deployment |
| Production RLS baseline | 45/45 existing `public` ordinary tables have RLS enabled | Confirmed read-only; NOT full authorization verification | Authenticated REST/Data API smoke with real isolated accounts still required |
| Clean source migrations | `postgis/postgis:17-3.5` CI with minimal `auth_stub.sql`: all migrations and catalog tests successful | PASS | GitHub CI evidence |
| Missing-then-late catalog replay | Second disposable DB applies all other repository migrations first, then both catalog migrations, followed by catalog/publisher/security tests | PASS | GitHub CI evidence |
| Catalog RLS/GRANT/RPC assertions | 12 new tables, anon/authenticated/service_role privileges; publisher/retire `SECURITY INVOKER`; tested in both disposable DBs | PASS in CI | Verify full Supabase role semantics and API access separately |
| CI end-to-end | GitHub Actions run https://github.com/beezelbutt94/App/actions/runs/42399099959 passed all 10 executed jobs on head `b7429a4c123d53232a41933bd9c44b832894ce68`; signed publication job skipped | PASS on specified head | Newer commits require their own run |
| Latest source history | Production latest observed migration: `20261107090043 recipe_source_candidates_staging_20261107`; Supabase branch metadata reports `MIGRATIONS_FAILED` for default `main` despite project `ACTIVE_HEALTHY` | Drift / warning | Reconcile actual migration history vs repository **before** deployment |
| Version collision | Issue #174: open draft #146 has `20261105090000_promo_delta_queue.sql`, conflicting with merged catalog. Draft #178 proposes renumber to `20261106090000`; neither merged | Blocked | Rebase/review stacked PRs separately; never reuse catalog version |
| Automatic provider backup | Organization plan `free`; Supabase docs state Free plan has no automatic daily database backup; PITR requires eligible paid add-on | **NOT AVAILABLE by plan** | Owner must obtain a safe independent logical dump |
| Manual production backup | No confirmed backup file, byte size, checksum, capture time or retention location; access to Supabase backup listing was not provided by connector | **MISSING** | Authorized operator creates private encrypted export, away from GitHub/CI logs |
| Actual restore evidence | No documented restoration of a manual **production** backup to a disposable sanitized PostgreSQL 17 instance | **MISSING** | Test restore offline, verify schema, counts, critical auth and API paths |
| Synthetic CI backup/restore drill | A fixture-only \`pg_dump -Fc\` restored into a third disposable PostgreSQL 17 database, with recipe, publisher and RLS tests rerun successfully in [run 42415632593](https://github.com/beezelbutt94/App/actions/runs/42415632593), commit \`adf6f31e899984251ee62cac988a65f79a24d8cc\` | **PASS — synthetic only** | Do not confuse synthetic fixtures with a real production backup |
| Concurrent publisher race | No verified production-equivalent concurrency/epoch collision exercise | Pending | Run isolated concurrency regression |
| Web/Android account/offline upgrade E2E | No production-equivalent verified Android Room 5→6/user-data preservation + web API E2E in this scope | Pending | Run on test user accounts after staging reconstruction |
| Change control | No owner-approved maintenance window, operator assignment, backup RPO/RTO acceptance or rollback approval | **MISSING** | Obtain specific bounded authorization after all checks |
| Release acceptance | `docs/release/acceptance.json` remains `not_ready`, with 13 pending gates and approval null | Blocked | Separate owner signoff required; not part of migration approval |

### Security notices (do not silently change production)

Supabase security advisors currently report **9** authenticated-executable `SECURITY DEFINER` functions, **16** tables with RLS but no policies (INFO; may be intentionally service-only), and **1** auth leaked-password protection warning. These are unrelated to granting recipe-catalog permissions and require function-by-function review; never revoke legitimate access blindly. References:
- https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Backup and restore authorization: non-optional procedure

1. Authorized owner/operator checks https://supabase.com/dashboard/project/vrmcostsvticqtyqycky/database/backups/scheduled and PITR, but on the confirmed Free plan **do not assume dashboard backups exist**. Never switch on a paid add-on without separate price authorization.
2. Use an approved, direct, read-only PostgreSQL connection with secure credentials, on an owner-controlled trusted host, to create a **logical dump** of necessary schemas and data (`supabase db dump` or `pg_dump` after confirming the local CLI/version and target). Include migration history, policies, grants, functions/triggers and required roles/auth schema; be aware Supabase managed roles/extensions need special restore handling. Avoid copying secrets or personally identifiable data into chat, public storage, GitHub artifacts, tickets or build logs.
3. Encrypt the backup, save it to a controlled private location with restricted permissions; record *timestamp (UTC)*, file hash, byte size, PostgreSQL version, source project ref, operator, storage-retention/expiration and evidence location (NOT backup contents).
4. Restore into an **isolated, owner-approved non-production** Postgres 17/PostGIS instance; use a sanitized dump when collaborating with developers. Verify full restore errors/exit code, schema, data counts, roles/RLS, essential login and recipe workflows. Record measured restore duration and data-recovery point. A synthetic CI backup/restore test is **not** a substitute.
5. If backup or restoration fails, **NO-GO**. Never automatically roll back via destructive `DROP` of new catalog tables, and never issue a PITR restore over live production without separate informed authorization; such a restore can overwrite more recent data. Supabase Storage objects are separate from database backup metadata.

Supabase backup reference: https://supabase.com/docs/guides/platform/backups

## Minimal safe deployment sequence (planning only; NOT approval)

1. **Freeze** specific GitHub `main` SHA, immutable SHA-256 hashes of both SQL files, all currently applied Supabase migration versions and deployment lock. Resolve incompatible versions in #174/#146/#178 **on their own branches**, with no rewrite of previously applied versions.
2. **Staging:** deploy *exact* current production baseline into a disposable PostgreSQL 17/PostGIS environment, then replay catalog v1 → publisher. Capture diff, constraint check, roles, RLS/GRANT, migration-history behavior, publication concurrency/epochs, consumer API/Android tests and rollback/forward-fix outcome.
3. **Backup evidence:** create a verified production logical backup; restore it to separate test host; log hash, capture time and RPO/RTO. Re-check user-data privacy.
4. **Owner signoff:** explicit fixed maintenance start/end in Europe/Sofia, on-call operator + rollback lead, tested recovery action, go/no-go thresholds, permitted SQL hashes, and permission to make production DDL changes only (no APK or catalog activation).
5. **Execution if and only if approved:** final read-only drift check; ensure no competing deployments; execute precisely reviewed migration sequence in controlled session; confirm migration records reflect executed changes. If unexpected differences, abort before executing SQL.
6. **Verification:** `to_regclass` nonnull for all twelve catalog tables, RLS/GRANT/fn/trigger validation, authenticated E2E, delta epoch/tombstone, no user data loss or downtime over agreed limit. If failed, stop activation and execute separately authorized recovery plan.
7. **Leave disabled:** catalog flags, paid ingestion, promotion schema changes, production billing changes and signed APK release until their separate acceptance.

## Proposed owner decision (all fields blank: not a signoff)

- Decision: [ ] **NO-GO** / [ ] **GO only for catalog schema DDL**
- Approved source main commit SHA: `____________________`
- Approved catalog v1 SHA-256: `____________________`
- Approved publisher SHA-256: `____________________`
- Evidence of exact production-baseline staging replay: `____________________`
- Backup encrypted artifact locator (private, not public): `____________________`
- Backup timestamp (UTC), size, SHA-256: `____________________`
- Isolated **actual-backup** restore log, RPO/RTO: `____________________`
- Verified RLS/API/Android evidence: `____________________`
- Maintenance start/end (Europe/Sofia): `____________________`
- Operator / rollback lead: `____________________`
- Planned downtime ceiling / abort threshold: `____________________`
- Owner name, explicit approval timestamp and audit link: `____________________`
- Exclusions acknowledged: **NO APK publication / NO feature-flag activation / NO paid services without separate approval**
- Final status: **NO-GO; do not execute production changes.**

This report is an audit/approval *template*. It neither verifies that a backup exists nor constitutes approval to create one or to modify production.
