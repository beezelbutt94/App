import { redirect } from "next/navigation";
import { sessionClient } from "@/lib/supabase";
import { needsOnboarding } from "@/lib/onboarding";
import { AppShell } from "@/components/AppShell";
import Onboarding, { type PreferenceChoices } from "@/components/Onboarding";

export const dynamic = "force-dynamic";

const FIELDS = ["diet", "budget_eur", "timeframe_days", "household_adults", "household_children", "children_ages", "allergies",
  "preferred_store_ids", "excluded_ingredients", "meals_per_day", "menu_goal", "menu_style", "allow_tofu", "children_months",
  "child_dislikes", "preferred_ingredients", "updated_at"] as const;

export default async function OnboardingPage() {
  const db = await sessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/app/login");
  // "*" rather than a column list: the form must load on a database that does not have the newest columns yet.
  const [prefs, allergens, profile, foods] = await Promise.all([
    db.from("preferences").select("*").eq("user_id", user.id).maybeSingle(),
    db.from("allergens").select("code,name_bg").order("name_bg"),
    db.from("profiles").select("free_plans_used").eq("id", user.id).single(),
    db.from("ingredients").select("id,name_bg").order("name_bg"),
  ]);
  const row = prefs.data as Record<string, unknown> | null;
  const initial = row ? Object.fromEntries(FIELDS.filter((key) => key in row).map((key) => [key, row[key]])) as Partial<PreferenceChoices> : null;
  const ids = initial?.preferred_store_ids ?? [];
  const stores = ids.length ? await db.from("stores").select("id,name,city,chain_code,address,lat,lng").in("id", ids) : { data: [], error: null };
  const error = prefs.error || allergens.error || profile.error || stores.error;
  return <AppShell userId={user.id}><div className="wrap">
    {error ? <p role="alert">Настройките не могат да се заредят. Презареди страницата, преди да продължиш.</p>
      : <Onboarding key={user.id} userId={user.id} initial={initial} allergens={allergens.data ?? []} selectedStores={stores.data ?? []} foods={foods.error ? null : foods.data ?? []}
          first={profile.data?.free_plans_used === 0 && needsOnboarding(initial)} />}
  </div></AppShell>;
}
