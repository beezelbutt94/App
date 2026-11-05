import { createHash } from "node:crypto";
import { handle, HttpError, json } from "./http.js";
import { db, must } from "./supabase.js";
import { requireCatalogRead } from "./catalogRead.js";
import {
  safeCatalogEpoch, catalogSinceEpoch, catalogPage, catalogPageSize, decodeCatalogCursor, NIL_RECIPE_ID,
  RECIPE_UUID, type CatalogChange,
} from "./domain/catalogSync.js";

/** Vercel Hobby: these handlers are hosted behind the existing /api/health function. */

export const catalogManifest = handle(async (request) => {
  await requireCatalogRead(request);
  const control = must(await db().from("recipe_catalog_control")
    .select("epoch,updated_at").eq("singleton", true).single(),
    "load catalog manifest") as { epoch: number | string; updated_at: string };
  if (!control) throw new HttpError(503, "catalog_unavailable", "Catalog manifest is unavailable");
  const epoch = safeCatalogEpoch(control.epoch);
  return json({ schema_version: 1, epoch, updated_at: control.updated_at, has_published_changes: epoch > 0 },
    200, { etag: `W/"koshiyam-catalog-v1-${epoch}"` });
});


export const catalogChanges = handle(async (request) => {
  await requireCatalogRead(request);
  const url = new URL(request.url);
  const limitRaw = url.searchParams.get("limit");
  const cursorRaw = url.searchParams.get("cursor");
  const sinceRaw = url.searchParams.get("since_epoch");
  if ([...url.searchParams.keys()].some(k => !["limit", "cursor", "since_epoch"].includes(k)) ||
      url.searchParams.getAll("cursor").length > 1 ||
      url.searchParams.getAll("limit").length > 1 ||
      url.searchParams.getAll("since_epoch").length > 1 ||
      (cursorRaw !== null && sinceRaw !== null)) {
    throw new HttpError(400, "invalid_request", "Unexpected catalog query parameter");
  }
  let limit: number;
  let cursor: ReturnType<typeof decodeCatalogCursor> | null;
  let sinceEpoch: number;
  try {
    limit = catalogPageSize(limitRaw);
    cursor = cursorRaw === null ? null : decodeCatalogCursor(cursorRaw);
    sinceEpoch = catalogSinceEpoch(sinceRaw);
  } catch {
    throw new HttpError(400, "invalid_cursor", "Invalid catalog cursor or page size");
  }
  const control = must(await db().from("recipe_catalog_control")
    .select("epoch").eq("singleton", true).single(), "load catalog epoch") as { epoch: number | string } | null;
  if (!control) throw new HttpError(503, "catalog_unavailable", "Catalog is unavailable");
  const currentEpoch = safeCatalogEpoch(control.epoch);
  const snapshotEpoch = cursor?.snapshotEpoch ?? currentEpoch;
  if (snapshotEpoch > currentEpoch || sinceEpoch > currentEpoch) {
    throw new HttpError(409, "cursor_ahead", "Catalog cursor is newer than the current server");
  }
  const epoch = cursor?.epoch ?? sinceEpoch;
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


export const catalogVersion = handle(async (request) => {
  await requireCatalogRead(request);
  const params = new URL(request.url).searchParams;
  const versionId = params.get("version_id");
  if (params.size !== 1 || !versionId || !RECIPE_UUID.test(versionId)) {
    throw new HttpError(400, "invalid_request", "A valid version_id is required");
  }
  const version = must(await db().from("recipe_versions").select(
    "id,recipe_id,version_no,title_bg,title_en,summary_bg,summary_en,meal_types,cuisine,difficulty,servings,prep_minutes,cook_minutes,published_at",
  ).eq("id", versionId).not("published_at", "is", null).maybeSingle(),
  "load published recipe") as Record<string, unknown> | null;
  if (!version) throw new HttpError(404, "not_found", "Published recipe was not found");
  const [i, s, n] = await Promise.all([
    db().from("recipe_ingredients")
      .select("position,ingredient_id,quantity_per_portion,unit,preparation_bg,preparation_en,optional")
      .eq("recipe_version_id", versionId).order("position", { ascending: true }).limit(250),
    db().from("recipe_steps")
      .select("position,instruction_bg,instruction_en,duration_minutes")
      .eq("recipe_version_id", versionId).order("position", { ascending: true }).limit(100),
    db().from("recipe_nutrition")
      .select("kcal_per_portion,protein_g_per_portion,carbs_g_per_portion,fat_g_per_portion,fiber_g_per_portion,complete,verified,calculation_version")
      .eq("recipe_version_id", versionId).maybeSingle(),
  ]);
  const ingredients = must(i, "load recipe ingredients") as unknown[];
  const steps = must(s, "load recipe steps") as unknown[];
  const nutrition = must(n, "load verified recipe nutrition") as {
    complete: boolean; verified: boolean; [key: string]: unknown;
  } | null;
  if (!ingredients.length || !steps.length || !nutrition?.complete || !nutrition?.verified) {
    throw new HttpError(503, "catalog_integrity", "Published recipe is missing verified content");
  }
  const snapshot = {
    schema_version: 1,
    recipe: version,
    ingredients,
    steps,
    nutrition,
    product_allergen_verification: "not_included",
  };
  // Hash the exact UTF-8 bytes emitted on the wire: Android/Kotlin and Web may
  // deserialize and reserialize JSON differently, so they must verify the raw body.
  const body = JSON.stringify(snapshot);
  const sha256 = createHash("sha256").update(Buffer.from(body, "utf8")).digest("hex");
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "etag": `"${sha256}"`,
      "x-koshiyam-content-sha256": sha256,
      // A dedicated CORS allowlist for the future Web client must precede
      // cross-origin access. Do not use wildcard CORS with authorization.
    },
  });
});
