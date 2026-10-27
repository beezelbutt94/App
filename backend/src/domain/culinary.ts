/**
 * Culinary taxonomy shared by the Chef agent, the swap engine and the app's colour-coded badges.
 * The app colours: novice green, moderate yellow, test_of_skill orange, master_chef red.
 */
import type { Cuisine, Difficulty } from "./types.js";

export const DIFFICULTIES = ["novice", "moderate", "test_of_skill", "master_chef"] as const satisfies readonly Difficulty[];
export const CUISINES = ["bulgarian", "mediterranean", "asian", "mexican", "international"] as const satisfies readonly Cuisine[];

/** Tier definitions given to the Chef, with Bulgarian anchors so the scale is consistent. */
export const DIFFICULTY_GUIDE = [
  "novice — one pot or no cooking, cold prep, ready in at most 20 minutes (e.g. shopska salad, tarator, scrambled eggs with sirene)",
  "moderate — basic stovetop cooking or simple baking (e.g. bob chorba, stovetop cabbage with minced meat, oven potatoes)",
  "test_of_skill — several steps, dough handling or temperature control (e.g. moussaka, kavarma, patatnik)",
  "master_chef — complex timing, fermentation or advanced pastry (e.g. banitsa with hand-stretched dough, boyar-style stuffed meatballs)",
].join("\n");

/** Flavour profiles the Chef draws on; Bulgarian home cooking first, the others for variety. */
export const CUISINE_GUIDE = [
  "bulgarian — sirene (white brine cheese), kashkaval, yoghurt, pork and chicken, beans and lentils, root vegetables, " +
    "peppers, tomatoes, cabbage; chubritsa (savory), dzhodzhen (spearmint), sharena sol, paprika; stews, chorbi, oven dishes",
  "mediterranean — olive oil, garlic, lemon, tomatoes, legumes, fish, oregano and basil, grilled vegetables",
  "asian — rice and noodles, soy sauce, ginger, garlic, quick stir-fries, eggs, cabbage and carrots",
  "mexican — beans, corn, peppers, onions, tomatoes, cumin, chilli, tortillas or rice",
  "international — anything that fits none of the above",
].join("\n");

/**
 * The Chef's label, made consistent with the definition: a "novice" recipe that takes longer than
 * 20 minutes is at least "moderate".
 */
export function normaliseDifficulty(difficulty: Difficulty, prepMinutes: number): Difficulty {
  return difficulty === "novice" && prepMinutes > 20 ? "moderate" : difficulty;
}

/** 0 for novice … 3 for master_chef; the swap engine uses it for "too difficult". */
export const difficultyRank = (d: Difficulty): number => DIFFICULTIES.indexOf(d);
