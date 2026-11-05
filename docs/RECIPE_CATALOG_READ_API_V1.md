# KoShiYam — read-only recipe catalog API v1 (preview)

**Stacked dependency:** PR #139 must land first and its additive SQL migrations must be applied through an independently approved migration release. This read-only API is **off by default**. No generator switch, billing changes, Android Room edits, user data writes or production deployment are included here.

## Enablement and security

The server environment must explicitly set `RECIPE_CATALOG_READ_API=enabled` **after** the recipe catalog migrations have been reviewed and applied. Without it, all endpoints return `503 catalog_unavailable`. Every request must provide `Authorization: Bearer <active Supabase user access JWT>`; the existing `requireUser()` validates issuer, signature, session ID and revocation. Nothing is readable anonymously. Server-side `db()` has administrative privileges, so each endpoint explicitly checks publication status and never returns privileged source label evidence, approvals, unpublished recipes, draft nutrition or product candidate matches.

The API does **not** declare product substitutions allergy-safe. A recipe version contains canonical ingredient information only, and the response marks `product_allergen_verification: "not_included"`. A separate final product-label check is necessary before generating a safe shopping list.

## Vercel Hobby routing (12-function limit)

All three externally stable `/api/catalog/*` URLs are **rewritten** by `backend/vercel.json` to the existing `/api/health` serverless function. That function dispatches to `backend/src/catalogApi.ts`. This avoids adding any extra function entrypoints and retains the pre-existing store-matching, version and admin routes. The URL's rewrite `operation` key is stripped before parsing catalogue query parameters. Each catalogue operation performs its own feature gate and `requireUser` check; public health remains public and unchanged. CI tests the rewritten and original URLs, the 12-function cap, and the disabled/unauthenticated responses.

## Endpoints

```text
GET /api/catalog/manifest
  -> {schema_version:1,epoch,updated_at,has_published_changes}
  -> W/ETag based on the current public catalog epoch (not a content hash)

GET /api/catalog/changes?since_epoch=<last_committed_epoch>&limit=50
GET /api/catalog/changes?cursor=<opaque>&limit=50
  -> {
       schema_version:1, snapshot_epoch,
       items:[{epoch,recipe_id,recipe_version_id,action:"upsert"|"delete"}],
       next_cursor:null|string, requires_version_fetch:true
     }
  -> first page starts strictly after since_epoch (default 0 for fresh install).
     Later pages use only the server-provided cursor; combining cursor and
     since_epoch is a 400. Values beyond server's epoch return 409.
     Up to 100 events per request; cursor pins the initial snapshot epoch and
     advances by composite (epoch,recipe_id), including tombstones.

GET /api/catalog/version?version_id=<uuid>
  -> {
       schema_version:1, recipe:{...published immutable version...},
       ingredients:[...ordered items...],steps:[...ordered instructions...],
       nutrition:{...verified complete values...},
       product_allergen_verification:"not_included"
     }
  -> 404 if no published version; 503 on an incomplete publication
  -> Strong ETag and x-koshiyam-content-sha256 headers contain SHA-256 of
     the EXACT raw UTF-8 response body; verify those bytes before JSON parsing.
     Do not deserialize/re-serialize content to recompute the hash.
```

All handlers return `cache-control:no-store` and structured errors. Invalid cursors/limits and unexpected query parameters return HTTP 400; a cursor pinned beyond the current server epoch returns 409; a broken referenced published version returns 503 without exposing an unpublished draft.

## Android Room v5 sync integration (not part of this PR)

1. Read manifest, note epoch. Start with `GET /api/catalog/changes?since_epoch=<committedEpoch>` (use 0 on new installs). Send only the server's `cursor` on subsequent pages. If local catalogue data was deleted or is inconsistent, reset to `since_epoch=0` and rebuild. Never derive the cursor from local time.
2. Fetch every page, preserving the server's `snapshot_epoch` and `next_cursor`. Store pages in a staging transaction; never advance local committed cursor between pages.
3. For each `upsert`, fetch the matching immutable version, verify the `x-koshiyam-content-sha256` header against the raw UTF-8 response bytes, and store ingredient/step/nutrition rows with their declared base units. For `delete`, remove the recipe from future selection while keeping any previously saved household menu snapshots.
4. After `next_cursor=null`, verify that all referenced versions are staged and database referential checks pass; then atomically promote new catalog rows, record the pinned epoch and remove staging data.
5. Reconcile with fresh shop prices, allergy declarations and pantry inventory only when online. Offline cached plans are marked `price_stale`/`allergen_check_pending` when manufacturer evidence is unavailable. Keep pending grocery checks and promotions independently of the catalog cache.
6. On error or app termination, resume the pinned snapshot or discard staging. Never use destructive migration for queued user edits.

**Current limitation:** This v1 preview provides a per-version raw-body SHA-256 header and a snapshot-pinned ordered event feed, but no signed global catalog checksum and no implemented Android/Room consumer. A catalog-wide checksum and replay/idempotency tests remain required before enabling this feature for all users.

## Verification

`backend/test/catalogSync.test.ts` covers strict cursor validation, page bounds, initial empty catalog, multiple pages, same-snapshot consistency and durable tombstones. Backend CI provides TypeScript checking. Integration checks using a migrated throwaway Postgres verify publication and RLS separately; an authenticated API E2E against the feature-enabled server remains a distinct release blocker.

Cross-origin Web consumers will need a separately reviewed and restricted CORS allowlist that exposes the digest header; no wildcard authenticated CORS policy is enabled here.

**Do not expose the endpoints as working for customers until real bearer-auth and offline client integration are tested.**
