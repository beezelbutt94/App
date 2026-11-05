# KoShiYam — additive Android Room v5→v6 cache

This PR is stacked on [PR #140](https://github.com/beezelbutt94/App/pull/140), which is stacked on [PR #139](https://github.com/beezelbutt94/App/pull/139). It does **not** enable recipe downloading, schedule work, modify live menus or groceries, or publish an APK.

## Existing Android baseline

`LocalStore.kt` is already Room **v5**, with menus, pendingSync grocery checks, and promo_cache (store and price metadata). The app previously used `fallbackToDestructiveMigration()`. This is removed in the recipe-cache branch because existing offline grocery checkmarks are user data and must not disappear during an unknown-version upgrade.

The existing explicit migrations 1→2→3→4→5 are retained, and `MIGRATION_5_6` only creates new tables. No migration drops, renames or updates the existing tables. Unknown future/legacy schema versions now fail to open until a safe migration is provided, rather than deleting user data.

## Room v6 tables

| New table | Primary key | Purpose |
| --- | --- | --- |
| recipe_catalog_versions | versionId | Locally store immutable recipe version JSON **after** response body SHA-256 validation |
| recipe_catalog_active | recipeId | Latest usable published version; old snapshots are preserved independently |
| recipe_catalog_events | (epoch,recipeId) | Durable local staging for a pinned snapshot epoch; includes tombstones |
| recipe_catalog_sync | id=1 | Committed epoch and incomplete staging state; initialized to 0 |

`RecipeCatalogDao.cacheVerifiedVersion()` checks exact HTTP UTF-8 bytes and compares the SHA-256 header, rejects invalid JSON/UTF-8 and oversized snapshots, and refuses a changed immutable version identity. The digest proves bytes were not accidentally altered; it does **not** independently authenticate a malicious publisher or verify ingredient/allergen labels.

**This PR contains schema and safe staging primitives only.** There is intentionally no implementation of `commitSnapshot`, no network request and no automatic WorkManager job. Future client work must require receipt of the *final* API page (`next_cursor=null`), that all staged referenced versions are present, the pinned snapshot epoch is stable, and must promote the active map/tombstones and the committed cursor **in one Room transaction**. Do not infer success from an empty network response after an error.

## Release and rollback

- JVM tests in `RecipeCatalogIntegrityTest` verify digest matching and tamper/malformed UTF-8/size rejection.
- CI must compile the Room entity and migration with KSP, Android lint and minification, and verify exported Room schema.
- **Still required before a user-facing release:** actual instrumentation migration testing with on-device Room v5→v6, update over the installed signed APK, test that pendingSync grocery ticks and `promo_cache` survive, multi-account behavior, offline process kill and partial page resume, and verified end-to-end API/Room sync.
- Do not remove the migration path or reinstate destructive fallback to satisfy a CI issue. Preserve existing user data and fail closed.
