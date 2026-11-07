/** Operational filter hints only. Allergen/dietary rules must always inspect ingredients. */
const allowed = new Set([
  "bulgarian","breakfast","lunch","dinner","snack","quick","slow_cooked",
  "vegetarian","vegan","meat","fish","tofu","dairy","eggs","legumes",
  "soup","salad","baked","stew","dessert","pastry","preserves","high_protein",
]);
export function normalizeOperationalTags(values: readonly string[]): string[] {
  return [...new Set(values.filter(s => allowed.has(s)))].sort();
}
export function parsePersonalRecipeExtras(form: FormData): {prep_minutes:number; servings:number}|null {
  const time=form.get("prep_minutes") ?? "0";
  const servings=form.get("servings") ?? "1";
  if (typeof time!=="string"||typeof servings!=="string"||
      !/^(0|[1-9]\d*)$/.test(time)||!/^[1-9]\d*$/.test(servings)) return null;
  const prep_minutes=Number(time), portions=Number(servings);
  if (!Number.isSafeInteger(prep_minutes)||prep_minutes>1440||!Number.isSafeInteger(portions)||portions>100) return null;
  return {prep_minutes,servings:portions};
}
