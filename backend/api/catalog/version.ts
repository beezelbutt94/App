import { createHash } from "node:crypto";
import { handle, HttpError } from "../../src/http.js";
import { db, must } from "../../src/supabase.js";
import { requireCatalogRead } from "../../src/catalogRead.js";
import { RECIPE_UUID } from "../../src/domain/catalogSync.js";

/** GET /api/catalog/version?version_id=<uuid> — only published and reviewed versions. */
export const GET = handle(async (request) => {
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
