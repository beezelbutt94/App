# Recipe catalog PR 2 — draft import and reviewed publisher

This PR is stacked on [Recipe Catalog PR #120](https://github.com/beezelbutt94/App/pull/120), **not** on production. It intentionally does not enable the new generator, publish recipes, run SQL on hosted Supabase, or change the Android Room database.

## Source → draft identity

- `backend/src/library/catalogImport.ts` converts the existing `LIBRARY` recipes into bilingual versioned catalog records, using existing `ingredients` TEXT IDs.
- UUIDv5 identities are stable for recipe slug and version content. Changes to a legacy recipe yield a distinct version UUID, while the DB uniqueness of `(recipe_id,version_no)` forbids silent changes to the same version.
- Ingredient quantities use canonical gram/milliliter/piece dimensions and are checked against the existing ingredient dictionary.
- Nutrition is calculated from canonical ingredient energy and macros; missing values result in `complete=false` and NULLs, never invented zeros.
- Every imported recipe remains `published_at=NULL` and `verified=false`. An auto-calculated energy label is not independent nutrition review and is not permission to generate allergy-sensitive menus.
- The source hash and per-version source SHA are retained for audits and repeatable imports.

## Import CLI (defaults to read-only)

From `backend/`:

```bash
npx tsx scripts/stage-recipe-catalog.ts
```

The default is a **dry run** using the repository's canonical ingredient seed fixture. It outputs a count, rejected IDs, and content hash; it never connects to Supabase.

For a future explicitly reviewed staged import, using the same project database already migrated with PR 1 and PR 2 (not part of this change):

```bash
RECIPE_CATALOG_STAGE_DRAFTS=YES npx tsx scripts/stage-recipe-catalog.ts \
  --apply --confirm-project=<SUPABASE_PROJECT_REF>
```

This opt-in requires an exact match to the configured Supabase project host. The script reads live canonical ingredients and stages drafts only. It performs stable-id upserts so a network interruption can be retried; a partially staged draft is not publishable. It stops on any rejected recipe or version identity drift, rather than silently altering published content. Do not execute the live mode before owner review and the hosted database migration.

## Human review and publisher

`supabase/migrations/20261105091000_recipe_catalog_publisher.sql` adds:

- `recipe_version_approvals`: an immutable review record requiring an administrator, a non-empty evidence JSON object, and all four safety/editorial checks.
- Guards preventing edits to approved versions, ingredient rows, instructions and nutrition.
- `recipe_publish_reviewed_version(uuid)`: an **SECURITY INVOKER**, service-role-only RPC. Locks the global catalog-control row; confirms current administrator review; requires a monotonically increasing version; invokes the original publication gate (non-empty canonical ingredients and steps, complete verified nutrition, dimensional conversions); emits one upsert change and increments the catalog epoch atomically in the same transaction.
- `recipe_retire(uuid,reason)`: service-role-only, validated retirement that writes a tombstone and retains historical immutable recipe versions for cached offline menus.
- Explicit `REVOKE EXECUTE` from public/anon/authenticated. No client policy permits inserting approvals or triggering publication.

**Operational security:** The trusted backend/operator must independently check the reviewer identity and supporting manufacturer/canonical nutrition evidence. A `service_role` bearer is a privileged administrative tool and must never be sent to Android or Web; there is no public review endpoint in this PR.

**Replay/conflicts:** Replaying a publish fails and does not allocate another epoch. An older revision cannot replace a newer published version. The catalog epoch row provides a single serialization point and orders events for Room delta download; future client cursor logic must pin a snapshot epoch and commit pages atomically.

## Validation and release boundary

- `backend/test/catalogImport.test.ts`: all existing recipes, stable identities, bilingual steps, exact base units, macro aggregation, invalid ingredients, duplicate IDs and missing macros.
- `supabase/tests/recipe_catalog_publisher.sql`: unapproved publication denied, reviewed content frozen, one publication event, idempotency failure, monotonic tombstone and client grants/RLS.
- The CI database job runs migrations and both PR1 and PR2 tests on disposable Postgres; backend CI runs the new TypeScript tests.
- No live data migration or output from a staged script has been executed by this PR.

## Concurrent main-branch compatibility discovered 5 November 2026

The latest `main` branch added `supabase/migrations/20261105070000_aisle_and_measurement_registry.sql` with `public.measurement_conversions` for **product/SKU-specific** Bulgarian colloquial measurements (`с.л.`, `ч.л.`, `кофичка`, `връзка`, etc.). It also introduced Android Room **v4** for promotion metadata. This stacked PR was branched before those changes and must be reconciled with `main` prior to landing.

The earlier `ingredient_measure_conversions` in PR #120 describes a canonical **recipe-ingredient** spoon-to-base-unit conversion; the new registry describes retailer/packaging-specific local measurements and requires a source URL plus verified date. These are *different contexts*, but they overlap in the word "spoon". **Do not automatically copy, union, or treat values from one registry as verified for the other.** A retailer-specific `с.л.` or `ч.л.` must use SKU-specific evidence and its validity window; a recipe's `tbsp`/`tsp` may be used only with separately reviewed canonical ingredient density. If there is any ambiguity or disagreement, abstain and request editorial review. The new planner must prefer validated canonical base quantities and must not infer density from packaging.

The future Room catalog migration must target **v4→v5 or the actual latest version** and preserve promotion metadata, grocery pending sync, and pre-existing user caches. Do not copy the old planned v3→v4 schema blindly. Before changing either PR to ready, merge/reconcile current `main` and rerun the complete database/Android compatibility suite on the combined schema.

## Follow-up

After both PRs land and the hosted migration is separately approved: run read-only dry-run, inspect all rejected/uncertain ingredients and nutritional values, prepare human review evidence, then stage unpublished drafts. Next: paged read-only catalog API with checksum/cursor, non-destructive Room v4 migration, multi-device conflict handling, and a feature-flagged generator that validates recipe quality before selecting offers.
