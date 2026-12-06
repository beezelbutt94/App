/** Negative identity checks for legacy, AI and rule-mapped rows. A pass is never
 * evidence of a safe allergen profile. Mirrors rejected_identity in matcher.py.
 */
const nonStaple = /почиства|съдомиял|препарат|пр\s*\.\s*съд|детергент|детско меню|шампоан|паниран|detergent|cleansing|cleaning|breaded|baby food/;
const dry = new Set(["dry_beans", "lentils", "chickpeas", "rice", "pasta"]);

// Exact product IDs remain blocked when a subsequent import shortens the label.
const blockedProducts = new Set([
  "45ba7826-7e55-4998-beab-81fe14c321f8", // billa 38950959
  "bf6608b2-0add-46a3-aa22-f2b1ad53dae4", // fantastico 123531
  "fa5d41f3-b2fe-4959-b3ad-13b07f0515a7", // kaufland 00087686
  "a4dea4bf-280a-4114-be7a-54054cd7c35f", // kaufland 00088295
  "ac3433aa-a52e-487f-9154-c30cbef89498", // kaufland 0dea977b27d61f91
  "8883fd6e-cb91-43ec-a655-09c4c14333b8", // kaufland 20614511
  "cdee26f0-4fa2-4233-95eb-5622ce1f1abd", // kaufland 20614533
  "810f4dd9-9011-4e88-85d4-e9bd29723efb", // kaufland 20727140
  "e7c4768d-ce0e-4605-afdc-dea7e2016ae4", // kaufland flyer:20605300
  "791147a0-a031-429a-a9a5-ccb3ac252093", // kome 260434
  "a7869966-754a-4c1c-a19e-e101a1b2bee9", // kome 264320
  "2cd6071a-71fa-480d-9c3b-08ce1f608ef1", // lidl 7210322
]);

export function rejectedIdentity(id: unknown, rawName: unknown, productId?: unknown): boolean {
  if (typeof productId === "string" && blockedProducts.has(productId.toLowerCase())) return true;
  if (typeof id !== "string" || !id.trim() || typeof rawName !== "string" || !rawName.trim()) return true;
  const name = rawName.normalize("NFKC").toLowerCase();
  if (nonStaple.test(name)) return true;
  if (/баничк|баниц|banitsa/.test(name) && !(id === "filo_pastry" && /кори за баница/.test(name))) return true;
  if (/пюре|puree|purée/.test(name) &&
      !(id === "tomato_passata" && /домат(?:ено)?\s+пюре|tomato\s+pur[eé]e/.test(name))) return true;
  return dry.has(id) && /варен|консерв|cooked|boiled|canned/.test(name);
}

/** Production catalogue, 6 December 2026. These aggregates may include prices
 * of mixed foods or non-foods, even after the corresponding product is fixed.
 * Release each pair only after verifying a clean aggregate rebuild. Direct,
 * non-rejected store offers remain usable. */
const suspect: Record<string, string> = {
  billa: "bananas beef_stew carrots dry_beans frankfurters frozen_peas pasta rice spinach white_cheese",
  cba: "bananas beef_stew canned_tomatoes carrots pumpkin salmon zucchini",
  fantastico: "bananas carrots cottage_cheese frankfurters frozen_mixed_veg frozen_peas oats pasta pumpkin rice salmon spinach white_cheese zucchini",
  kaufland: "apples bananas carrots chicken_breast chickpeas dry_beans frozen_peas ham kashkaval pasta pumpkin rice salmon salt sunflower_oil white_cheese",
  kome: "bananas beef_stew carrots cottage_cheese cream frozen_peas pasta pumpkin rice salmon white_cheese zucchini",
  lidl: "bananas lemons",
  metro: "lemons",
  minimart: "frankfurters spinach",
  patsoni: "bananas beef_stew carrots frozen_peas peppers pumpkin rice salmon spinach white_cheese zucchini",
  tmarket: "pumpkin spinach white_cheese",
};
const held = new Set(Object.entries(suspect).flatMap(([chain, ids]) => ids.split(" ").map(id => chain + ":" + id)));

/** Aggregates contain no product IDs. Never reintroduce rejected matches as
 * local fallback prices or through a national reference median.
 */
export function trustedBaselines<T extends { chain_code: string; ingredient_id: string }>(
  baselines: T[], offers: Record<string, unknown>[],
): T[] {
  const blocked = new Set(held);
  for (const o of offers) {
    if (rejectedIdentity(o.ingredient_id, o.raw_name, o.product_id)) blocked.add(String(o.chain_code) + ":" + String(o.ingredient_id));
  }
  return baselines.filter(b => !blocked.has(b.chain_code + ":" + b.ingredient_id));
}
