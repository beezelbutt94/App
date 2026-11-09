# KoShiYam — Android authenticated offline catalog transport (PR 4)

**Stacked dependencies:** PR #139 (catalogue SQL), PR #140 (read-only API), PR #143 (Room v6). All remain drafts until independent review. Nothing in this PR publishes an APK, changes production Supabase, or switches the live menu generator.

## Added

- `BackendApi.getCatalogJson()` performs authenticated GETs against the existing API base URL using the active Supabase access token. It accepts only `/api/catalog/*` paths.
- `BackendApi.getCatalogVersion()` fetches exact binary response bytes + mandatory `x-koshiyam-content-sha256` header. It does not parse, recompress or reserialize the body.
- `BackendCatalogTransport` decodes the typed server delta protocol. First page uses `since_epoch=<committedEpoch>`, subsequent pages use only the saved opaque `cursor`.
- `CatalogSyncRepository.syncOnce()` stages every page in Room, fetches missing immutable versions, and calls the Room `promoteSnapshot` transaction only after all pages and version bodies have passed checks. It supports retries after a crash or network loss without replaying committed grocery edits.
- `CatalogSyncRepositoryTest` uses deterministic fake server/storage to check two-page catch-up, tombstone application, page interruption and resume, missing version retry, and pinned-snapshot mismatch. The Room DAO independently enforces the same consistency constraints.

## Fail-closed behavior

- The backend read API remains **disabled by default** until the hosting migrations have been approved, applied and tested.
- This coordinator is **not wired into** the Android AppContainer, foreground UI, WorkScheduler or WorkManager. Merely releasing a binary containing it will not trigger background catalog downloads.
- HTTP 401/503, bad JSON, unexpected snapshot epoch, wrong cursor, missing digest, invalid version identity, unverified nutrition, invalid UTF-8, interrupted pages and absent immutable versions leave the previously committed catalog intact.
- If the final page was received but an immutable version is missing, the next invocation fetches that version without replaying the page feed. If an unfinished download has a cursor, it resumes at the previously persisted server cursor.
- A fetch that starts from 0 does not silently authorize allergen substitutions. Recipes may be shown as reference material only; store-product allergen evidence and up-to-date pricing remain separate mandatory safety gates.

## Release blockers

1. Apply reviewed SQL via the separate migration approval after PR #139 lands. Verify the publisher and RLS gates on production.
2. Land PR #140, test the authenticated read API against published non-sensitive test recipes and verify raw body SHA-256 on real Android HTTPS traffic.
3. Run Android Room v5→v6 **instrumented** upgrade tests on an emulator/physical device containing unsynced groceries and the old promotion cache.
4. Test account sign-out/revocation, rapid repeated sync, concurrent workers, process kill between each page, a missing final page, stale epochs and a large catalogue across multiple windows.
5. Add a user-controlled/feature-flagged schedule and visible offline status only after the above checks pass. Never enable the new generator or the consumer without a validated manufacturer-allergen source.

There is no evidence yet that a real authenticated user can download and render all 121 recipes on a physical device. The 121 recipe source files remain draft imports, not independently approved culinary content.
