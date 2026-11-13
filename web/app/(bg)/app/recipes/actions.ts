"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { parseRecipeDraft } from "@/lib/personalRecipes";
import { parseIngredients } from "@/lib/recipeParse";
import { loadCatalog, missingColumn } from "@/lib/recipeBook";

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

async function signedIn() {
  const db = await sessionClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) redirect("/app/login");
  return { db, user };
}

/** Insert an entry; on a database without the newest columns, save the text fields only. */
async function insertEntry(db: Awaited<ReturnType<typeof sessionClient>>, row: Record<string, unknown>) {
  const first = await db.from("personal_recipe_drafts").insert(row);
  if (!missingColumn(first.error)) return first.error;
  const { servings: _s, ingredients_json: _i, origin: _o, ...legacy } = row;
  return (await db.from("personal_recipe_drafts").insert(legacy)).error;
}

export async function savePersonalRecipeDraft(form: FormData) {
  const draft = parseRecipeDraft(form);
  if (!draft) redirect("/app/recipes?notice=invalid");
  const servingsRaw = Number(form.get("servings"));
  const servings = Number.isInteger(servingsRaw) && servingsRaw >= 1 && servingsRaw <= 20 ? servingsRaw : null;
  const { db, user } = await signedIn();
  const { count, error: countError } = await db.from("personal_recipe_drafts").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if (countError) redirect("/app/recipes?notice=unavailable");
  if ((count ?? 0) >= 200) redirect("/app/recipes?notice=limit");
  // The server decides what the planner may use, never the browser's preview.
  const catalog = await loadCatalog(db);
  const parsed = catalog && servings ? parseIngredients(draft.ingredients_text, catalog) : null;
  const error = await insertEntry(db, {
    ...draft, owner_id: user.id, status: "needs_review", allergy_verification: "unverified",
    servings, ingredients_json: parsed?.ingredients ?? null, origin: draft.source_url ? "link" : "manual",
  });
  if (error) redirect("/app/recipes?notice=error");
  revalidatePath("/app/recipes");
  redirect(`/app/recipes?notice=${parsed?.ingredients ? "saved_ready" : "saved"}`);
}

export async function deletePersonalRecipe(form: FormData) {
  const id = String(form.get("id") ?? "");
  if (!uuid.test(id)) redirect("/app/recipes?notice=invalid");
  const { db, user } = await signedIn();
  const { error } = await db.from("personal_recipe_drafts").delete().eq("id", id).eq("owner_id", user.id);
  revalidatePath("/app/recipes");
  redirect(`/app/recipes?notice=${error ? "error" : "deleted"}`);
}

type StoredIngredient = { ingredient_id?: unknown; name?: unknown; quantity_per_portion?: unknown; unit?: unknown };
type StoredRecipe = { id?: unknown; name?: unknown; steps?: unknown; ingredients?: unknown };

/** "Save to my book" on a menu meal: the dish with its exact catalogue ingredients for one portion. */
export async function pinMealToBook(form: FormData) {
  const menuId = String(form.get("menu_id") ?? "");
  const recipeId = String(form.get("recipe_id") ?? "");
  const back = uuid.test(menuId) ? `/app/menus/${menuId}` : "/app";
  if (!uuid.test(menuId) || !/^[\w-]{1,120}$/.test(recipeId)) redirect(`${back}?notice=invalid`);
  const { db, user } = await signedIn();
  const { data: menu } = await db.from("menus").select("plan").eq("id", menuId).maybeSingle();
  const plan = (menu?.plan ?? {}) as { recipes?: StoredRecipe[]; little_ones?: { recipes?: StoredRecipe[] }[] };
  const recipe = [...(plan.recipes ?? []), ...(plan.little_ones ?? []).flatMap((m) => m.recipes ?? [])].find((r) => r.id === recipeId);
  if (!recipe || typeof recipe.name !== "string") redirect(`${back}?notice=invalid`);
  const items = (Array.isArray(recipe.ingredients) ? recipe.ingredients : []) as StoredIngredient[];
  const ingredients = items.flatMap((x) => typeof x.ingredient_id === "string" && typeof x.quantity_per_portion === "number" &&
    x.quantity_per_portion > 0 && (x.unit === "g" || x.unit === "ml" || x.unit === "pc")
    ? [{ ingredient_id: x.ingredient_id, quantity: x.quantity_per_portion, unit: x.unit }] : []);
  const unit = (u: unknown) => (u === "g" ? "г" : u === "ml" ? "мл" : "бр.");
  const { count } = await db.from("personal_recipe_drafts").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if ((count ?? 0) >= 200) redirect(`${back}?notice=book_full`);
  const error = await insertEntry(db, {
    owner_id: user.id, status: "needs_review", allergy_verification: "unverified", title: recipe.name.slice(0, 240),
    source_url: null, notes: "",
    ingredients_text: items.map((x) => `${x.quantity_per_portion} ${unit(x.unit)} ${String(x.name ?? x.ingredient_id)}`).join("\n").slice(0, 12000),
    instructions_text: (Array.isArray(recipe.steps) ? recipe.steps.filter((s): s is string => typeof s === "string") : []).join("\n").slice(0, 12000),
    servings: 1, ingredients_json: ingredients.length === items.length && ingredients.length ? ingredients : null, origin: "menu",
  });
  revalidatePath("/app/recipes");
  redirect(`${back}?notice=${error ? "pin_error" : "pinned"}`);
}
