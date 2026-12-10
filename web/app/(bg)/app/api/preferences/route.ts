import { displayedUserConflict } from "@/lib/displayedUser";
import { noStore, sameOrigin, userApi, limitedJson } from "@/lib/userApi";
import { PERSONALISATION_COLUMNS, childStage, validatePreferences } from "@/lib/onboarding";

/** PostgREST and Postgres codes for "this column does not exist": a database that has not had the migration yet. */
const missingColumn = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "PGRST204" || error.code === "42703" || /column .* does not exist|Could not find the .* column/i.test(error.message ?? ""));

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Невалиден източник." }, { status: 403, headers: noStore });
  const { db, user } = await userApi();
  if (!user) return Response.json({ error: "Влез отново." }, { status: 401, headers: noStore });
  const conflict = displayedUserConflict(request, user.id);
  if (conflict) return conflict;
  try {
    const raw = await limitedJson(request) as Record<string, unknown>;
    const { data: allergens, error: ae } = await db.from("allergens").select("code");
    if (ae) throw Error("Каталогът с алергени не е достъпен.");
    const values = validatePreferences(raw, (allergens ?? []).map((a) => a.code));
    const { data: stores, error: se } = await db.from("stores").select("id").in("id", values.preferred_store_ids).eq("is_active", true);
    if (se || stores?.length !== values.preferred_store_ids.length) throw Error("Магазин вече не е достъпен. Избери отново.");
    const { data: old, error: oe } = await db.from("preferences").select("updated_at,diet,diet_groups,preferred_ingredients").eq("user_id", user.id).maybeSingle();
    if (oe) throw Error("Настройките не могат да се заредят.");
    if (old && raw.expected_updated_at !== old.updated_at) return Response.json({ error: "Настройките са променени от друго устройство. Презареди страницата." }, { status: 409, headers: noStore });
    if (old?.diet !== values.diet && Array.isArray(old?.diet_groups) && old.diet_groups.length) throw Error("Това домакинство има отделни режими. Промени ги заедно в настройките за домакинство.");
    const previousFavorites = new Set<string>(Array.isArray(old?.preferred_ingredients) ? old.preferred_ingredients : []);
    const addedFavorites = (values.preferred_ingredients ?? []).filter((id) => !previousFavorites.has(id));
    if (addedFavorites.length) {
      if (addedFavorites.some((id) => !/^[a-z0-9_]{1,80}$/.test(id))) throw Error("Избери любимите продукти от каталога.");
      const { data: foods, error } = await db.from("ingredients").select("id").in("id", addedFavorites);
      if (error || foods?.length !== addedFavorites.length) throw Error("Любим продукт вече не е наличен в каталога. Избери отново.");
    }
    if (values.allergies.length) {
      const consent = await db.from("consents").insert({ user_id: user.id, document: "privacy", version: "allergen-filtering-1", accepted: true, locale: "bg" });
      if (consent.error) throw Error("Съгласието не може да бъде записано. Опитай отново.");
    }

    const save = async (row: Record<string, unknown>) => old
      ? db.from("preferences").update(row).eq("user_id", user.id).eq("updated_at", old.updated_at).select("updated_at").maybeSingle()
      : db.from("preferences").insert({ ...row, user_id: user.id }).select("updated_at").single();
    // Update only the edited fields: preserve pantry, calorie target, mixed diet groups and any omitted favorites.
    const row: Record<string, unknown> = { ...values, updated_at: new Date().toISOString() };
    let result = await save(row);
    let personalisation = true;
    if (missingColumn(result.error)) {
      // The database predates the personalisation migration: keep onboarding working with the fields it knows.
      const legacy = Object.fromEntries(Object.entries(row).filter(([key]) => !(PERSONALISATION_COLUMNS as readonly string[]).includes(key)));
      result = await save(legacy);
      personalisation = false;
    }
    if (result.error) return Response.json({ error: "Неуспешен запис. Презареди и опитай отново." }, { status: 409, headers: noStore });
    if (!result.data) return Response.json({ error: "Настройките са променени от друго устройство." }, { status: 409, headers: noStore });

    // Evidence that the adult read the notice shown with a baby or toddler menu. Never blocks the save.
    const little = values.children_ages.some((age, i) => ["baby", "toddler"].includes(childStage(age, values.children_months[i])));
    if (little && personalisation) {
      await db.from("consents").insert({ user_id: user.id, document: "child_menu_notice", version: "child-menu-notice-1", accepted: true, locale: "bg" });
    }
    return Response.json({ saved: true, updated_at: result.data.updated_at, personalisation_saved: personalisation }, { headers: noStore });
  } catch (e) {
    return Response.json({ error: e instanceof SyntaxError ? "Невалидна заявка." : e instanceof Error ? e.message : "Невалидни настройки." }, { status: 400, headers: noStore });
  }
}
