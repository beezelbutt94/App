# Issue #182 — free isolated PostgreSQL 17/PostGIS staging evidence

**Date:** 2026-11-07  
**Source:** draft PR #218, head `303c2f9af49fe50620104aed182a2006136aa0d5`  
**Evidence:** https://github.com/beezelbutt94/App/actions/runs/42360967930  
**Environment:** GitHub Actions service container `postgis/postgis:17-3.5` with disposable `koshiyam_test` database and `supabase/tests/auth_stub.sql`. Not production, not an exact production clone.

## Verified passing

- `database` job: **success** on the above exact PR head.
- Static migration version and catalog schema/RLS manifest guard: **success**, including regression test fixtures.
- Apply all `supabase/migrations/*.sql` to disposable DB: **success**.
- `supabase/tests/recipe_catalog.sql`: **success** (published-only reads, ingredient unit verification, immutable versions, no unauthorized writes).
- `supabase/tests/recipe_catalog_publisher.sql`: **success** (review prerequisite, publisher transactions, epoch changes, retirement tombstones, append-only events, public-client privilege checks).
- Household, shield, expert-board, personal-recipe quota, community, ingestion and scraper checks in the same DB job: **success**.
- Backend, web, scrapers, Android, secrets, ops-integrity, runner-smoke, apk-download jobs: **success** at initial evidence review.
- `release-quality`: still running at initial evidence review; verify before any PR acceptance.

## Separate production read-only verification (same day)

Project `vrmcostsvticqtyqycky`: `to_regclass` returns NULL for `public.recipes`, `public.recipe_versions`, `public.recipe_catalog_changes`, `public.recipe_version_approvals`. The distinct `public.personal_recipe_drafts` exists. Migration history still lacks `20261105090000` and `20261105091000`. No production SQL writes.

## Not proven — blockers before any production work

- Production-equivalent replay/upgrade from a **sanitized actual production migration baseline**, including subsequent applied migrations and potential version drift; clean-room replay alone does not prove this.
- Full Supabase auth, storage and Data API permissions (CI uses minimal auth stub).
- Production-equivalent RLS role checks (anon/authenticated/service_role), admin review identity and effective API grants; avoid incorrectly treating RLS INFO warnings on service-only tables as public exposure.
- Restore test from an owner-approved backup, forward-fix/rollback plan, deployment lock time, migration lock/timeout and precise maintenance window.
- Concurrent publisher race tests and authenticated API + Android v5→v6 offline E2E on a production-like environment.
- Supabase branching requires an owner-confirmed nonzero cost; **none was created**. Free disposable GitHub CI is used instead.
- Distinct promo migration version collision documented in #174: #146 uses `20261105090000_promo_delta_queue.sql`, whereas catalog uses `20261105090000_recipe_catalog_v1.sql`; #178 proposes `20261106090000` but is stacked and not merged.

## Owner approval gates

1. Confirm exact immutable migration file hashes and history reconciliation.
2. Approve backup/restore evidence and final staging test results.
3. Explicitly approve production maintenance window and responsible operator.
4. Only then, as a *separate action*, apply exact reviewed migrations to production.
5. Keep catalog flags, paid ingestion and signed APK distribution disabled until all separate release gates are accepted.

**Outcome:** clean isolated CI migration suite PASSED; production schema recovery **NOT EXECUTED**, issue #182 remains OPEN.
