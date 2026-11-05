/**
 * Stage legacy recipes as UNPUBLISHED catalog drafts.
 * Default mode does not touch Supabase and uses the repository's canonical seed fixture.
 *
 * Live staging is deliberately explicit:
 *   RECIPE_CATALOG_STAGE_DRAFTS=YES npx tsx scripts/stage-recipe-catalog.ts \
 *     --apply --confirm-project=<Supabase project ref>
 *
 * A staged draft has nutrition.verified=false and no editorial approval; it cannot be
 * published by the catalog RPC until an approved administrator has checked the recipe.
 */
import { catalog } from "../test/catalog.js";
import { buildRecipeImportPlan, type StagedLegacyRecipe } from "../src/library/catalogImport.js";
import { LIBRARY } from "../src/library/recipes.js";
import { loadIngredients } from "../src/planner/data.js";
import { db, must } from "../src/supabase.js";

const argv = process.argv.slice(2);
const applying = argv.includes("--apply");
const knownArgs = argv.filter(arg => arg !== "--apply" && !arg.startsWith("--confirm-project="));
if (knownArgs.length) throw new Error("Unknown command line arguments: " + knownArgs.join(", "));

function assertLiveStagingAuthorized(): void {
  if (!applying) return;
  if (process.env.RECIPE_CATALOG_STAGE_DRAFTS !== "YES") {
    throw new Error("Live draft staging requires RECIPE_CATALOG_STAGE_DRAFTS=YES");
  }
  const supplied = argv.find(arg => arg.startsWith("--confirm-project="))?.split("=")[1];
  const url = process.env.SUPABASE_URL;
  if (!url || !supplied || !/^[a-z0-9]{15,25}$/.test(supplied)) {
    throw new Error("--confirm-project=<Supabase project ref> and SUPABASE_URL are required");
  }
  const host = new URL(url).host;
  if (new URL(url).protocol !== "https:" || host !== supplied + ".supabase.co") {
    throw new Error("Confirmation does not match the configured Supabase project");
  }
}

async function stageDraft(row: StagedLegacyRecipe): Promise<void> {
  const recipe = must(await db().from("recipes").select("id").eq("slug", row.source_slug).maybeSingle(),
    "lookup catalog recipe") as { id: string } | null;
  if (recipe && recipe.id !== row.recipe.id) {
    throw new Error("Existing recipe slug has a different identity: " + row.source_slug);
  }
  if (!recipe) must(await db().from("recipes").insert(row.recipe), "insert recipe identity");

  const prior = must(await db().from("recipe_versions")
    .select("id,published_at,metadata").eq("recipe_id", row.recipe.id).eq("version_no", 1).maybeSingle(),
    "lookup catalog version") as {
      id: string; published_at: string | null; metadata: Record<string, unknown>;
    } | null;
  if (prior && (prior.id !== row.version.id || prior.metadata?.source_sha256 !== row.source_sha256)) {
    throw new Error("Version 1 content changed; schedule a reviewed version 2 for " + row.source_slug);
  }
  if (prior?.published_at) return;
  if (!prior) must(await db().from("recipe_versions").insert(row.version), "stage recipe version");

  // These retries are safe: version IDs and ordered primary keys are stable and the review
  // guards forbid updating approved/published recipe components.
  must(await db().from("recipe_ingredients")
    .upsert(row.ingredients, { onConflict: "recipe_version_id,position" }), "stage ingredients");
  must(await db().from("recipe_steps")
    .upsert(row.steps, { onConflict: "recipe_version_id,position" }), "stage steps");
  must(await db().from("recipe_nutrition")
    .upsert(row.nutrition, { onConflict: "recipe_version_id" }), "stage derived nutrition");
}

async function run() {
  assertLiveStagingAuthorized();
  const ingredients = applying ? await loadIngredients() : catalog();
  const plan = buildRecipeImportPlan(LIBRARY, ingredients);
  const summary = {
    mode: applying ? "staging-drafts" : "seed-based-dry-run",
    sourceHash: plan.source_hash,
    totalRecipes: LIBRARY.length,
    validRecipes: plan.recipes.length,
    completeNutrientRows: plan.complete_count,
    rejected: plan.rejected,
    published: 0,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (plan.rejected.length || plan.recipes.length !== LIBRARY.length) {
    throw new Error("Import validation failed; no draft staging permitted");
  }
  if (!applying) return;
  let staged = 0;
  for (const row of plan.recipes) {
    try {
      await stageDraft(row);
      staged += 1;
    } catch (error) {
      throw new Error("Staging stopped at " + row.source_slug + " after " + staged +
        " idempotent drafts: " + (error instanceof Error ? error.message : "unexpected database error"));
    }
  }
  console.log(JSON.stringify({ staged, published: 0, sourceHash: plan.source_hash }));
}

run().catch(error => {
  console.error(error instanceof Error ? error.message : "Recipe staging failed");
  process.exitCode = 1;
});
