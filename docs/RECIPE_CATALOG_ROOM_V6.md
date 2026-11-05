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

**This PR now includes transactional local snapshot staging and promotion**, but still has no network request, auto-sync, WorkManager recipe job, or new UI. The future network client must call the DAO in this sequence:

```text
1. GET /api/catalog/manifest (current published server epoch).
2. Read Room syncState(): committedEpoch, pendingSnapshotEpoch, pendingNextCursor.
3. For a new snapshot, request /changes?since_epoch=<committedEpoch>, then
   beginSnapshot(snapshot_epoch) before storing its first page.
   For an interrupted snapshot, resume with pendingNextCursor if non-null.
4. After each verified /changes response:
   stagePage(snapshotEpoch, requestCursor, nextCursor, events).
   It atomically persists the events and the next cursor, checks strict event
   order/epoch continuity and verifies cursor = last event key.
5. Fetch every referenced immutable /version, checking exact HTTP body SHA256,
   published version identity and complete verified nutrition before caching.
6. Only after the final page: promoteSnapshot(snapshotEpoch).
   This is ONE Room transaction that applies upserts/tombstones and advances
   committedEpoch, or rolls back fully on any missing/incorrect version.
7. Reconcile price/stock/allergy evidence online before using cached recipes
   to generate a new grocery plan; the recipe cache alone cannot certify safety.
```

Restart options: read `syncState()` to resume the partially fetched snapshot, or call `beginSnapshot` to discard only staging and start it again. If the local catalog cache is corrupt or incomplete, explicitly call `resetCatalogForRebuild()`; it atomically clears only the recipe catalog tables and resets the epoch to 0, leaving offline shopping checks, menus and promotional data untouched. Then begin a full `since_epoch=0` download. A complete snapshot with `committedEpoch==snapshotEpoch` and no events is valid; a partial or skipped epoch is rejected. The server is required to generate **exactly one catalog event for each epoch**, as the current publisher does; if this changes, the client validator and protocol version must be updated together.

The cache does not delete historical verified versions when the active recipe is retired. It does not modify `menus`, `grocery_items`, `pendingSync` or `promo_cache`. No code currently invokes these methods from an online synchronization worker, so there is **no customer-visible catalog download** yet.

## Release and rollback

- JVM tests in `RecipeCatalogIntegrityTest` verify digest matching and tamper/malformed UTF-8/size rejection.
- JVM tests in `RecipeCatalogPagingTest` verify continuous epochs, ordered events, incremental catch-up, strict cursor continuation, tombstones and incomplete snapshot rejection.
- JVM preflight in `RecipeCatalogMigrationSqlTest` asserts the 5→6 migration only creates new tables/indexes and initializes the sync row; it rejects SQL touching `menus`, `grocery_items` or `promo_cache`. **An instrumented upgrade with a real v5 database remains mandatory.**
- CI must compile the Room entity and migration with KSP, Android lint and minification, and verify exported Room schema.
- **Still required before a user-facing release:** actual instrumentation migration testing with on-device Room v5→v6, update over the installed signed APK, test that pendingSync grocery ticks and `promo_cache` survive, multi-account behavior, offline process kill and partial page resume, and verified end-to-end API/Room sync.
- Do not remove the migration path or reinstate destructive fallback to satisfy a CI issue. Preserve existing user data and fail closed.
