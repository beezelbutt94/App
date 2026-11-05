import { handle, HttpError, json } from "../../src/http.js";
import { db, must } from "../../src/supabase.js";
import { requireCatalogRead } from "../../src/catalogRead.js";
import {
  catalogPage, catalogPageSize, decodeCatalogCursor, NIL_RECIPE_ID, safeCatalogEpoch,
  type CatalogChange,
} from "../../src/domain/catalogSync.js";

/**
 * GET /api/catalog/changes?limit=50&cursor=...
 * First page pins a publication snapshot; subsequent pages use an opaque cursor.
 * A client must stage ALL pages + referenced immutable versions before promoting
 * its Room epoch in one local transaction.
 */
export const GET = handle(async (request) => {
  await requireCatalogRead(request);
  const url = new URL(request.url);
  const limitRaw = url.searchParams.get("limit");
  const cursorRaw = url.searchParams.get("cursor");
  if ([...url.searchParams.keys()].some(k => k !== "limit" && k !== "cursor") ||
      url.searchParams.getAll("cursor").length > 1 || url.searchParams.getAll("limit").length > 1) {
    throw new HttpError(400, "invalid_request", "Unexpected catalog query parameter");
  }
  let limit: number;
  let cursor: ReturnType<typeof decodeCatalogCursor> | null;
  try {
    limit = catalogPageSize(limitRaw);
    cursor = cursorRaw === null ? null : decodeCatalogCursor(cursorRaw);
  } catch {
    throw new HttpError(400, "invalid_cursor", "Invalid catalog cursor or page size");
  }
  const control = must(await db().from("recipe_catalog_control")
    .select("epoch").eq("singleton", true).single(), "load catalog epoch") as { epoch: number | string } | null;
  if (!control) throw new HttpError(503, "catalog_unavailable", "Catalog is unavailable");
  const currentEpoch = safeCatalogEpoch(control.epoch);
  const snapshotEpoch = cursor?.snapshotEpoch ?? currentEpoch;
  if (snapshotEpoch > currentEpoch) {
    throw new HttpError(409, "cursor_ahead", "Catalog cursor is newer than the current server");
  }
  const epoch = cursor?.epoch ?? 0;
  const id = cursor?.recipeId ?? NIL_RECIPE_ID;
  // All values are validated integers/UUIDs before using PostgREST boolean filters.
  const filter = `epoch.gt.${epoch},and(epoch.eq.${epoch},recipe_id.gt.${id})`;
  const changes = must(await db().from("recipe_catalog_changes")
    .select("epoch,recipe_id,recipe_version_id,action")
    .lte("epoch", snapshotEpoch).or(filter)
    .order("epoch", { ascending: true }).order("recipe_id", { ascending: true })
    .limit(limit + 1), "load catalog changes") as CatalogChange[];
  // Data access uses an administrative key, so independently fail closed if a
  // malformed/partial event points at an unpublished draft.
  const versionIds = [...new Set(changes.filter(c => c.action === "upsert")
    .map(c => c.recipe_version_id).filter((id): id is string => typeof id === "string"))];
  if (versionIds.length) {
    const versions = must(await db().from("recipe_versions").select("id,published_at")
      .in("id", versionIds).not("published_at", "is", null),
      "validate catalog published versions") as { id: string; published_at: string }[];
    if (versions.length !== versionIds.length || new Set(versions.map(v => v.id)).size !== versionIds.length) {
      throw new HttpError(503, "catalog_integrity", "Catalog publication is not yet consistent");
    }
  }
  const page = catalogPage(changes, limit, snapshotEpoch);
  return json({ ...page, schema_version: 1, requires_version_fetch: true });
});
