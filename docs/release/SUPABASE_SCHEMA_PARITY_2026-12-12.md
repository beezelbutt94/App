# Production schema versus a clean replay of the repository — 12 December 2026

Follow-up to `SUPABASE_MIGRATION_DRIFT_20261114.md` (step 2 there, "compare actual database schema against the
migration's intended effects"), to step P0.2 of `docs/PLATFORM_PLAN.md` and to item S07 of `docs/LAUNCH_CHECKLIST.md`.

Everything here was read from production with catalog queries only. Nothing was written to production, no migration
was applied there and the migration ledger was not touched.

## What was compared

- **Production:** project `vrmcostsvticqtyqycky`, PostgreSQL 17.11, 57 ledger records, read on 12 December 2026.
  52 of the 57 record names match a repository file name (11 of them with the same version number too).
- **Replay:** an empty PostgreSQL 16.15 database with `supabase/tests/auth_stub.sql`, the default grants a Supabase
  project starts with (below), then the repository's migrations that production should already have: every file
  except `20261105090000_recipe_catalog_v1`, `20261105091000_recipe_catalog_publisher` (issue #182) and the four
  files dated 6 December that this pull request adds.

  ```sql
  alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;
  ```

- **How:** `docs/release/schema_parity_signature.sql` returns one row per object class with a `name=hash` entry per
  object. It was run on both databases and the rows were compared entry by entry.

## Result before this change

| Class | Production | Replay | Differences |
|---|---|---|---|
| Tables (columns, types, defaults, nullability, row level security) | 54 | 53 | `regional_reference_prices` missing; `preferences` and `app_admins` each one column short |
| Constraints (per table) | 319 on 54 tables | 53 tables | the same three tables |
| Indexes | 121 | 117 | three on `regional_reference_prices`, `app_admins_staff_marker_unique` |
| Row level security policies | 64 | 64 | none |
| Triggers in `public`, and `on_auth_user_created` on `auth.users` | 16 + 1 | 16 + 1 | none |
| Functions | 54 | 54 | 4 (below) |
| Enum types, views, sequences | 8, 0, 19 | 8, 0, 18 | the sequence of the missing table |
| Effective privileges of `anon`, `authenticated`, `service_role`, `koshiyam_scraper` on tables, sequences, functions | 54, 19, 54 | 53, 18, 54 | one: `koshiyam_scraper` may still call `scraper_secret(text)` in the replay |
| Seeded reference data | 81 ingredients, 303 aliases, 12 aisles, 14 allergens, 10 chains | the same | none (identical checksums for ingredients and chains) |

Nothing existed only in the replay, and every grant the migrations make is present in production.

The differences came from four production ledger records that had no file in the repository:

| Ledger version and name | What it did |
|---|---|
| `20261104152337_isolate_scraper_provider_credentials` | took away the price job role's right to call `scraper_secret(text)` |
| `20261105043718_regional_reference_prices` | created `regional_reference_prices` (server only, row level security on) |
| `20261105175439_owner_staff_audit_marker` | added `app_admins.staff_marker` (unique, required, no default) |
| `20261106205504_preferred_ingredients` | added `preferences.preferred_ingredients` and its limit of 200 |

The last one mattered most: the website's settings route and the planner read `preferred_ingredients`, so on a
database built from the repository the settings page could not save.

## What this change does

- The four records are now files with production's version and name, holding the SQL production recorded
  (`supabase_migrations.schema_migrations.statements`), under a two-line note that says where they came from.
  Production needs nothing: its ledger already has these versions.
- `supabase/tests/production_parity.sql` (wired into `ci.yml`) fails if any of the four is missing.
- Six database tests created administrators without a `staff_marker`. Production refuses such a row, so the fixtures
  now give one.
- The scrapers' unused fallback that read the TinyFish key from Vault through `scraper_secret` is removed; the key
  comes from the job's environment only, as it has in production since 4 November.

## Result after this change

All classes above are identical, with these exceptions, which are left as they are:

1. **`current_offers(uuid[], date)` returns 15 columns in production and 16 in a replay.** The `sold_by_weight`
   record in production's ledger added the two columns and corrected the products, and did not replace the function
   the way `20261101000200_sold_by_weight.sql` does. Production's function has the same rules (including the
   Kaufland offer rule) without the `sold_by_weight` column. Menus are priced through `current_offers_v2`, which reads that
   flag from `products` and works on both. `production_parity.sql` now runs `current_offers_v2` on production's
   15-column function too. **Rule for new migrations: do not `create or replace` `current_offers` with a different
   column list — that passes on a replay and fails in production. Change `current_offers_v2` instead, or reuse the
   installed definition the way `20261202090000_kaufland_offer_validity.sql` does.**
2. **Three function bodies differ only in SQL comments** (`admin_metrics`, `nearest_stores`, `store_cities`):
   production's copies have the comment lines stripped.
3. **The ledger's version numbers still differ from the file names** for most migrations, exactly as recorded on
   14 November. `supabase db push` and the Supabase Preview check therefore still cannot be used against production.
   Fixing that means rewriting the ledger, which needs the backup gate and the owner's approval described in
   `SUPABASE_MIGRATION_DRIFT_20261114.md`. This change does not attempt it.

Five more ledger records have no file under their name. They create objects that the repository creates in files
with other names; their end state matched in every class above, so no file was added for them:
`shield_hardening_rpc` and `shield_hardening_grants` (`20261103000300_shield_hardening`),
`add_postgis_nearest_store_match` (`20261104010000_postgis_store_matching`), `personal_recipe_drafts`
(`20261106212000_personal_recipe_drafts_quota`, which creates the table if it is missing) and
`recipe_source_candidates_staging_20261107` (`20261107111000_recipe_source_candidates_staging`).

Two repository files have no ledger record under their name, and their effects are in production all the same:
`20261105072000_measurement_registry_grants` (the privileges on `measurement_conversions` match) and
`20261113200000_deli_ingredients` (the nine ingredients and their 21 aliases are there).

## Not applied in production on 12 December

`20261105090000_recipe_catalog_v1`, `20261105091000_recipe_catalog_publisher` (issue #182), and this pull request's
`20261206090000_menu_swap_leases`, `20261206091000_claim_trial_atomic`, `20261206100000_access_hardening`,
`20261206101000_recipes_published_read`. Applying them is the owner's step.

## Other things read on the way (not changed)

- Storage has no buckets and no policies. Extensions: `postgis`, `pgcrypto`, `uuid-ossp`, `pg_stat_statements`,
  `supabase_vault`. No `pg_cron`, so no jobs are scheduled inside the database.
- `supabase_realtime` publishes `public.grocery_items`, as `20261028000700_household_sharing.sql` asks.
- Vault still holds one secret named `koshiyam_tinyfish_api_key` (the name was counted, the value was not read).
  `service_role` can read it through `scraper_secret`; the price job role cannot.
- On PostgreSQL 17 `anon` holds the `MAINTAIN` privilege on 24 of the 54 tables and `authenticated` on 25. It comes
  from the platform's default grants; the hardening migration of 3 November lists the privileges it removes and
  `MAINTAIN` did not exist then. A client cannot use it through the Data API (it allows `VACUUM`, `ANALYZE`,
  `REINDEX` and `LOCK TABLE`, none of which the API can send). To remove it:

  ```sql
  revoke maintain on all tables in schema public from anon, authenticated;
  alter default privileges for role postgres in schema public revoke maintain on tables from anon, authenticated;
  ```

## Repeating the comparison

1. Build the replay as described under "What was compared" (from this change on, include the four recovered files).
2. Run `docs/release/schema_parity_signature.sql` on the replay and, read-only, on production.
3. Compare the ten rows. Expect the three exceptions listed above and nothing else.
