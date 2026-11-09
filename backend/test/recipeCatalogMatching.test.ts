import { describe, expect, it } from "vitest";
import {
  normalizeProductText, proposedProductPack, proposeIngredientMatches,
  type CanonicalIngredientForMatching,
} from "../src/domain/recipeCatalog.js";

const dictionary: CanonicalIngredientForMatching[] = [
  { id: "tomato_paste", nameBg: "Доматено пюре", nameEn: "Tomato Paste",
    aliases: ["концентрирана доматена паста"], baseUnit: "kg", allergens: [] },
  { id: "tomato_passata", nameBg: "Пасирани домати", nameEn: "Tomato Passata",
    aliases: [], baseUnit: "kg", allergens: [] },
  { id: "milk", nameBg: "Прясно мляко", nameEn: "Milk",
    aliases: [], baseUnit: "l", allergens: ["milk"] },
  { id: "rice", nameBg: "Ориз", nameEn: "Rice",
    aliases: ["rice"], baseUnit: "kg", allergens: [] },
];

describe("Recipe catalog candidate matching", () => {
  it("normalizes Bulgarian and mixed-brand source names without discarding identity words", () => {
    expect(normalizeProductText("ДОМАТЕНО ПЮРЕ (концентрат)")).toBe("доматено пюре концентрат");
  });
  it("proposes tomato paste 500g rather than an approved ingredient mapping", () => {
    const candidates = proposeIngredientMatches(
      { productId: "p1", chainCode: "kaufland", rawName: "Brand X Promo Tomato Paste 500g", brand: "Brand X" },
      dictionary
    );
    expect(candidates[0]).toMatchObject({
      ingredientId: "tomato_paste", status: "pending", method: "alias",
      proposedPackSize: 0.5, proposedPackUnit: "kg",
    });
    expect(candidates[0]!.reasons).toContain("label_allergens_and_composition_unverified");
  });
  it("converts labeled product mass and volume without using arbitrary ingredient densities", () => {
    expect(proposedProductPack("2 x 500г домати")).toEqual({ size: 1, unit: "kg" });
    expect(proposedProductPack("Прясно мляко 1,5 л")).toEqual({ size: 1.5, unit: "l" });
    expect(proposedProductPack("Яйца 10 бр")).toEqual({ size: 10, unit: "pc" });
    expect(proposedProductPack("Доматено пюре без тегло")).toBeNull();
  });
  it("does not accept volume for a mass ingredient without a verified conversion", () => {
    const candidates = proposeIngredientMatches(
      { productId: "p2", chainCode: "billa", rawName: "Tomato Paste 250ml" },
      dictionary
    );
    expect(candidates[0]?.ingredientId).toBe("tomato_paste");
    expect(candidates[0]?.proposedPackSize).toBeNull();
    expect(candidates[0]?.reasons).toContain("pack_conversion_unverified");
  });
  it("does not automatically mark a milk brand as allergen-free", () => {
    const candidates = proposeIngredientMatches(
      { productId: "p3", chainCode: "lidl", rawName: "Milk 1l" },
      dictionary
    );
    expect(candidates[0]?.ingredientId).toBe("milk");
    expect(candidates[0]?.status).toBe("pending");
    expect(candidates[0]?.reasons).toContain("label_allergens_and_composition_unverified");
  });
  it("returns nothing when the name cannot be matched rather than inventing a mapping", () => {
    expect(proposeIngredientMatches(
      { productId: "p4", chainCode: "metro", rawName: "Unidentifiable special purchase item" },
      dictionary
    )).toEqual([]);
  });
  it("keeps ambiguous aliases as separate review candidates", () => {
    const ambiguous: CanonicalIngredientForMatching[] = [
      { ...dictionary[0]!, id: "paste_a", aliases: ["доматена паста"] },
      { ...dictionary[0]!, id: "paste_b", aliases: ["доматена паста"] },
    ];
    const candidates = proposeIngredientMatches(
      { productId: "p5", chainCode: "metro", rawName: "Доматена паста 500 г" }, ambiguous
    );
    expect(candidates.map(c => c.ingredientId)).toEqual(["paste_a", "paste_b"]);
    expect(candidates.every(c => c.status === "pending")).toBe(true);
  });
});
