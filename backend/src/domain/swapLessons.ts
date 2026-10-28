/**
 * Learning from swaps: what a household rejected in earlier menus becomes rules for the next one, so the
 * same dish or the same kind of meal is not offered again.
 */
import type { Difficulty } from "./types.js";

export interface PastSwap {
  reason: "too_difficult" | "too_expensive" | "dislike_taste";
  oldRecipeName: string;
  oldDifficulty: Difficulty | null;
}

const MAX_DISLIKED = 12;
// One "too hard" or "too expensive" swap can be a single bad meal; two make a pattern.
const PATTERN = 2;

export function swapLessons(swaps: PastSwap[]): string[] {
  const lessons: string[] = [];
  const disliked = [...new Set(swaps.filter((s) => s.reason === "dislike_taste").map((s) => s.oldRecipeName.trim()))]
    .filter(Boolean)
    .slice(0, MAX_DISLIKED);
  if (disliked.length) {
    lessons.push(`They rejected these dishes for their taste; do not serve them or close variations: ${disliked.join("; ")}.`);
  }
  const tooHard = swaps.filter((s) => s.reason === "too_difficult");
  if (tooHard.length >= PATTERN) {
    const examples = [...new Set(tooHard.map((s) => s.oldRecipeName))].slice(0, 3).join("; ");
    lessons.push(`They swapped ${tooHard.length} meals for being too hard to cook (${examples}): keep every meal novice or moderate.`);
  }
  const tooDear = swaps.filter((s) => s.reason === "too_expensive").length;
  if (tooDear >= PATTERN) {
    lessons.push(`They swapped ${tooDear} meals for being too expensive: build the menu from the cheapest recipes and leave part of the budget unspent.`);
  }
  return lessons;
}
