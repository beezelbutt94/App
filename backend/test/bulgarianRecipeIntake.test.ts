import test from "node:test";
import assert from "node:assert/strict";
import { preflightBulgarianRecipes, type BulgarianRecipeCandidate } from "../src/library/bulgarianRecipeIntake.js";

const sample: BulgarianRecipeCandidate = {
  titleBg: "Шопска салата",
  cuisine: "bulgarian",
  ingredients: [
    { nameBg: "Домати", quantity: 250, unit: "g" },
    { nameBg: "Краставица", quantity: 200, unit: "g" },
    { nameBg: "Сирене", quantity: 60, unit: "g" },
  ],
  stepsBg: ["Нарежете зеленчуците.", "Настържете сиренето отгоре."],
  servings: 2,
  sourceUrl: "https://example.org/shopska",
  sourceId: "example-shopska",
  attribution: "Example author",
  license: "CC-BY-4.0",
  bulgarianCuisineEvidence: "Известна българска салата, източникът посочва произход.",
};

test("accepts Bulgarian cuisine only as review-required draft", () => {
  const result = preflightBulgarianRecipes([sample]);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0]?.reviewRequired, true);
  assert.equal(result.gapToTarget, 1999);
});

test("allows tofu if the cuisine evidence is valid", () => {
  const result = preflightBulgarianRecipes([{
    ...sample,
    titleBg: "Съвременна българска салата с тофу",
    ingredients: [{ nameBg: "тофу", quantity: 100, unit: "g" }],
  }]);
  assert.equal(result.accepted.length, 1);
});

test("rejects non-Bulgarian, missing permission and unsafe source", () => {
  const result = preflightBulgarianRecipes([{
    ...sample, cuisine: "international", license: "unknown",
    sourceUrl: "http://example.org/recipe",
  }]);
  assert.deepEqual(result.rejected[0]?.reasons, [
    "not_bulgarian_cuisine", "invalid_source", "unapproved_license",
  ]);
});

test("deduplicates ingredient-order changes and previously staged recipes", () => {
  const first = preflightBulgarianRecipes([sample, {
    ...sample, sourceId: "mirror", ingredients: [...sample.ingredients].reverse(),
  }]);
  assert.equal(first.acceptedCount, 1);
  assert.deepEqual(first.rejected[0]?.reasons, ["duplicate_recipe"]);
  const second = preflightBulgarianRecipes([sample], new Set([first.accepted[0]!.fingerprint]));
  assert.deepEqual(second.rejected[0]?.reasons, ["duplicate_recipe"]);
});

test("rejects implausible quantities and empty cooking instructions", () => {
  const result = preflightBulgarianRecipes([{
    ...sample, ingredients: [{ nameBg: "Картофи", quantity: 1_000_000, unit: "g" }], stepsBg: [""],
  }]);
  assert.deepEqual(result.rejected[0]?.reasons, ["invalid_ingredients", "invalid_steps"]);
});
