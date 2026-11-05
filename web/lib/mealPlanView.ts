/** A read-only projection of the persisted planner output. Unknown legacy data is never trusted as UI markup. */
export type MealView = { kind: string; title: string; steps: string[]; minutes: number | null };
export type DayView = { day: number; meals: MealView[] };
type Obj = Record<string, unknown>;
const record = (v: unknown): Obj => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const text = (v: unknown) => typeof v === "string" ? v : "";
const bounded = (v: unknown) => text(v).slice(0, 500);
export function projectWeek(plan: unknown): DayView[] {
  const source = record(plan);
  if (!Array.isArray(source.days) || !Array.isArray(source.recipes)) return [];
  const recipes = new Map<string, Obj>();
  for (const raw of source.recipes.slice(0, 300)) {
    const r = record(raw);
    if (text(r.id)) recipes.set(text(r.id), r);
  }
  return source.days.slice(0, 31).flatMap((raw, index) => {
    const day = record(raw);
    if (!Array.isArray(day.meals)) return [];
    const number = Number.isInteger(day.day) && Number(day.day) >= 0 && Number(day.day) <= 30 ? Number(day.day) : index;
    return [{
      day: number,
      meals: day.meals.slice(0, 5).map((rawMeal) => {
        const meal = record(rawMeal);
        const recipe = recipes.get(text(meal.recipe_id ?? meal.recipeId));
        return {
          kind: bounded(meal.meal_type ?? meal.mealType) || "Хранене",
          title: bounded(recipe?.name) || "Рецептата не е налична",
          steps: Array.isArray(recipe?.steps) ? recipe.steps.filter((s): s is string => typeof s === "string").slice(0, 30).map(s => s.slice(0, 1000)) : [],
          minutes: Number.isFinite(recipe?.prep_minutes ?? recipe?.prepMinutes) && Number(recipe?.prep_minutes ?? recipe?.prepMinutes) >= 0 ? Number(recipe?.prep_minutes ?? recipe?.prepMinutes) : null,
        };
      }),
    }];
  });
}
export function dateForDay(start: string, offset: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isInteger(offset) || offset < 0 || offset > 30) return start;
  const d = new Date(start + "T12:00:00Z");
  if (!Number.isFinite(d.getTime())) return start;
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export type ExportLine = {
  display_name: string; quantity_needed: number; unit: string; packs: number;
  cost_eur: number; checked: boolean; price_source: string;
};
function csvField(input: string): string {
  // Excel/LibreOffice can evaluate a cell beginning with =, +, -, @, or a tab as a formula.
  const safe = /^[\s\u0000-\u001f]*[=+@\-]/.test(input) ? "'" + input : input;
  return '"' + safe.replace(/"/g, '""') + '"';
}
export function groceryCsv(rows: ExportLine[]): string {
  const header = ["Продукт", "Необходимо количество", "Мярка", "Опаковки", "Цена EUR", "Купено", "Източник"];
  const result = [header.map(csvField).join(",")];
  for (const r of rows) result.push([
    r.display_name, String(r.quantity_needed), r.unit, String(r.packs),
    String(r.cost_eur), r.checked ? "Да" : "Не", r.price_source,
  ].map(csvField).join(","));
  return "\uFEFF" + result.join("\r\n") + "\r\n";
}
