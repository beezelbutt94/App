import { describe, expect, it } from "vitest";
import { LIBRARY } from "../src/library/recipes.js";
import { buildRecipeImportPlan, catalogUUID } from "../src/library/catalogImport.js";
import { catalog } from "./catalog.js";

const ingredients = catalog();

describe("legacy recipe library -> catalog draft staging", () => {
  it("stages every valid library recipe and never auto-publishes it", () => {
    const plan = buildRecipeImportPlan(LIBRARY, ingredients);
    expect(plan.rejected).toEqual([]);
    expect(plan.recipes.length).toBe(LIBRARY.length);
    expect(plan.recipes.length).toBeGreaterThan(20);
    expect(plan.recipes.every(x => x.version.published_at === null && !x.nutrition.verified)).toBe(true);
    expect(plan.recipes.every(x => x.steps.length && x.ingredients.length)).toBe(true);
    expect(plan.recipes.every(x => x.steps.length === x.steps.filter(y => y.instruction_en && y.instruction_bg).length)).toBe(true);
    expect(plan.complete_count).toBe(LIBRARY.length);
  });

  it("retains research references and label review status when staging an original", () => {
    const rows = LIBRARY.filter(r => r.culinaryReference);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const { recipes } = buildRecipeImportPlan([r], ingredients);
      expect(recipes[0]?.version.metadata).toMatchObject({ culinary_reference: r.culinaryReference,
        instruction_author: "KoShiYam", retail_label_review: "pending", requires_editorial_review: true });
    }
  });

  it("generates stable UUIDs and identical manifests for identical source", () => {
    const a = buildRecipeImportPlan(LIBRARY, ingredients);
    const b = buildRecipeImportPlan(LIBRARY, ingredients);
    expect(a).toEqual(b);
    expect(catalogUUID("recipe:lib-test")).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(a.recipes[0]?.recipe.id).not.toBe(a.recipes[0]?.version.id);
  });

  it("blocks unknown ingredient IDs and incompatible measurement units", () => {
    const source = LIBRARY[0]!;
    const bad: typeof source = {
      ...source,
      id: "bad-ingredient",
      ingredients: [[source.ingredients[0]![0], 10, "ml" as const], ["not_in_catalog", 1, "g" as const]],
    };
    const plan = buildRecipeImportPlan([bad], ingredients);
    expect(plan.recipes).toHaveLength(0);
    expect(plan.rejected[0]?.reasons).toContain("unknown_ingredient:not_in_catalog");
    expect(plan.rejected[0]?.reasons.some(x => x.startsWith("invalid_dimension:"))).toBe(true);
  });

  it("fails closed on duplicated and missing translated instructions", () => {
    const first = LIBRARY[0]!;
    const bad = { ...first, steps: { bg: ["Готви"], en: [] } };
    const plan = buildRecipeImportPlan([first, first, bad], ingredients);
    expect(plan.recipes).toHaveLength(1);
    expect(plan.rejected[0]?.reasons).toContain("duplicate_slug");
    expect(plan.rejected[1]?.reasons).toContain("duplicate_slug");
    expect(plan.rejected[1]?.reasons).toContain("invalid_steps");
  });

  it("calculates macro totals from canonical ingredient values, not self-reported labels", () => {
    const item = buildRecipeImportPlan([LIBRARY[0]!], ingredients).recipes[0]!;
    const expectedKcal = LIBRARY[0]!.ingredients.reduce((total,[id,amount,unit]) => {
      const ing = ingredients.get(id)!;
      return total + ing.kcalPerUnit! * (unit === "pc" ? amount : amount / 1000);
    }, 0);
    expect(item.nutrition.kcal_per_portion).toBe(Math.round(expectedKcal * 100) / 100);
    expect(item.nutrition.verified).toBe(false);
    expect(item.version.metadata.requires_editorial_review).toBe(true);
  });

  it("marks nutrition incomplete if a canonical macro is missing", () => {
    const sample = LIBRARY[0]!;
    const copy = new Map(ingredients);
    const id = sample.ingredients[0]![0];
    copy.set(id, { ...copy.get(id)!, proteinPerUnit: null });
    const p = buildRecipeImportPlan([sample], copy);
    expect(p.recipes[0]?.nutrition.complete).toBe(false);
    expect(p.recipes[0]?.nutrition.kcal_per_portion).toBeNull();
  });

  it("rejects changed content for the same legacy slug when source identity changes", () => {
    const r = LIBRARY[0]!;
    const before = buildRecipeImportPlan([r], ingredients).recipes[0]!;
    const after = buildRecipeImportPlan([{ ...r, name: { ...r.name, bg: r.name.bg + " V2" } }], ingredients).recipes[0]!;
    expect(after.recipe.id).toBe(before.recipe.id);
    expect(after.version.id).not.toBe(before.version.id);
    expect(after.version.version_no).toBe(1);
  });
});
