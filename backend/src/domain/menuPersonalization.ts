/** Soft user choices. These never override dietary, allergen, price or nutrition gates. */
export type MenuStyle = "balanced" | "varied" | "simple" | "grill";
export type PortionChoice = "regular" | "generous";

export function parseMenuStyle(value: unknown): MenuStyle {
  return value === "varied" || value === "simple" || value === "grill" ? value : "balanced";
}

export function parsePortionChoice(value: unknown): PortionChoice {
  return value === "generous" ? "generous" : "regular";
}

/** Modest increase for households preferring a little more food; existing hard checks still apply. */
export function portionMultiplier(choice: PortionChoice | undefined): number {
  return choice === "generous" ? 1.1 : 1;
}

export function menuStylePenalty(
  style: MenuStyle | undefined,
  recipe: { name: string; steps: string[]; prepMinutes: number; difficulty: string },
): number {
  if (style === "simple") {
    if (recipe.difficulty === "novice" && recipe.prepMinutes <= 25) return -0.2;
    if (recipe.difficulty === "master_chef" || recipe.difficulty === "test_of_skill" || recipe.prepMinutes > 50) return 0.35;
  }
  if (style === "grill" && /(?:\\bgrill(?:ed|ing)?\\b|скара|грил)/iu.test([recipe.name, ...recipe.steps].join(" "))) return -0.4;
  return 0;
}
