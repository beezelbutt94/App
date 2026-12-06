import type { Ingredient, Preferences } from "./types.js";

// Treat catalog IDs, punctuation and ordinary spaces alike. Food names are matched as words so
// excluding Bulgarian лук (onion) does not also remove луканка, or English ham remove champagne.
function normalise(value: string): string {
  return value.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
}

function foodPattern(term: string): RegExp {
  // Terms have already been reduced to letters, digits and spaces. Accept common Bulgarian
  // definite/plural endings and English regular plurals, with an explicit end-of-word boundary.
  if (/[a-z]s$/.test(term) && !/(?:ss|us|is)$/.test(term)) {
    if (term.endsWith("ies")) term = term.slice(0, -3) + "(?:y|ies)";
    else if (/(?:toma|pota)toes$/.test(term)) term = term.slice(0, -2) + "(?:es)?";
    else term = term.slice(0, -1) + "s?";
    return new RegExp(`(?:^| )${term}(?= |$)`, "u");
  }
  const suffix = /[а-я]$/u.test(term) ? "(?:ът|ят|та|то|те|а|я|и)?" : /[a-z]$/u.test(term) ? "(?:es|s)?" : "";
  return new RegExp(`(?:^| )${term}${suffix}(?= |$)`, "u");
}

type FoodTerm = { name: string; pattern: RegExp };
const preferenceTerms = new WeakMap<readonly string[], FoodTerm[]>();
function termsFor(values: readonly string[]): FoodTerm[] {
  let terms = preferenceTerms.get(values);
  if (!terms) {
    terms = [...new Set(values.filter((v) => typeof v === "string").map(normalise).filter(Boolean))]
      .map((name) => ({ name, pattern: foodPattern(name) }));
    preferenceTerms.set(values, terms);
  }
  return terms;
}

function matchesIngredient(ingredient: Ingredient, terms: FoodTerm[]): boolean {
  if (!terms.length) return false;
  const names = [ingredient.nameBg, ingredient.nameEn, ingredient.id].map(normalise);
  const aliases = (ingredient.aliases ?? []).map(normalise);
  // Retail aliases can be long descriptions of a single food. Only the complete alias identifies
  // it here, e.g. an exclusion for milk must not expand through the cheese alias сирене от краве мляко.
  return terms.some(({ name, pattern }) => aliases.includes(name) || names.some((n) => pattern.test(n)));
}

export function userExcludesIngredient(ingredient: Ingredient, exclusions: readonly string[]): boolean {
  return matchesIngredient(ingredient, termsFor(exclusions));
}

/** Compile once per candidate pool. Free-text foods outside the catalog still apply to instructions. */
export function excludedFoodInText(prefs: Preferences, ingredients: Map<string, Ingredient>): (text: string) => string | undefined {
  const terms = termsFor(prefs.excludedIngredients);
  const children = new Set(prefs.childDislikes ?? []);
  if (prefs.allowTofu !== true) children.add("tofu");
  const names = new Set(terms.map((t) => t.name));
  if (children.has("tofu")) for (const name of ["тофу", "tofu", "bean curd"]) names.add(name);
  for (const ingredient of ingredients.values()) {
    if (!children.has(ingredient.id) && !matchesIngredient(ingredient, terms)) continue;
    for (const label of [ingredient.nameEn, ingredient.nameBg, ...(ingredient.aliases ?? [])]) {
      const name = normalise(label);
      if (name) names.add(name);
    }
  }
  const patterns = [...names].map((name) => ({ name, pattern: foodPattern(name) }));
  return (text) => {
    const normalised = normalise(text);
    return patterns.find(({ pattern }) => pattern.test(normalised))?.name;
  };
}
