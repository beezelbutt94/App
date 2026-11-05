import { handle, json, HttpError } from "../../src/http.js";
import { db, must } from "../../src/supabase.js";
import { requireCatalogRead } from "../../src/catalogRead.js";
import { safeCatalogEpoch } from "../../src/domain/catalogSync.js";

/** GET /api/catalog/manifest — no drafts, product labels or privileged keys. */
export const GET = handle(async (request) => {
  await requireCatalogRead(request);
  const control = must(await db().from("recipe_catalog_control")
    .select("epoch,updated_at").eq("singleton", true).single(),
    "load catalog manifest") as { epoch: number | string; updated_at: string };
  if (!control) throw new HttpError(503, "catalog_unavailable", "Catalog manifest is unavailable");
  const epoch = safeCatalogEpoch(control.epoch);
  return json({ schema_version: 1, epoch, updated_at: control.updated_at, has_published_changes: epoch > 0 },
    200, { etag: `W/"koshiyam-catalog-v1-${epoch}"` });
});
