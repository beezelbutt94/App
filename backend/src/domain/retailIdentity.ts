/** Negative identity checks for legacy, AI and rule-mapped rows. A pass is never
 * evidence of a safe allergen profile. Mirrors rejected_identity in matcher.py.
 */
const nonStaple = /почиства|съдомиял|препарат|пр\s*\.\s*съд|детергент|детско меню|шампоан|паниран|detergent|cleansing|cleaning|breaded|baby food|кърпи|салфетк|hankies|wipes|astera|астера|sensodyne|dental|elmex|par[оo]dont|whitening|oral.b|зъб|toothpaste|colgate|aquafresh/;
const plain = new Set("apples bananas carrots cabbage cucumbers garlic lemons lettuce mushrooms onions oranges potatoes pumpkin spinach tomatoes zucchini frozen_peas peppers leeks honey bulgur dry_beans".split(" "));
const prepared = /(?:^|[ .])(?:с|със|with)(?:[ .]|$)|колбас|мортадел|сланин|пуешк|свинск|пилешк|кълцан|сос |разядк|постни|чай |веро |крем |печена|сушен|торта|бисквит|ш-н|tea |sausage|lard/;
const form = new Map<string, RegExp>([
  ["peppers", /чушк|капия|пипер|pepper/],
  ["leeks", /праз|leek/],
  ["honey", /пчелен мед|^мед(?: |$)|honey/],
  ["bulgur", /булгур|bulgur/],
  ["frozen_peas", /замразен|frozen/],
  ["pickles", /кисели|маринован|pickl/],
  ["dry_beans", /сух|dry|(?:1|0[.,]5)\s*(?:кг|kg)|(?:500|1000)\s*(?:г|g)/],
]);
const paste = /дом(?:ат|\.)|маслин|tomato|olive|суха паста|[0-9]\s*(?:мл|ml)/;
const dry = new Set(["dry_beans", "lentils", "chickpeas", "rice", "pasta"]);

// Exact product IDs remain blocked when a subsequent import shortens the label.
const blockedProducts = new Set([
  "914e5fea-d9d0-4619-9769-765fdd658067", // metro 265090001001
  "fb7c8602-005e-4f2c-911d-12f8d9b01e35", // kaufland 01003460
  "9c8f372e-337c-45ad-824f-7cf2602bb701", // metro 343640001001
  "d455cac1-ca6c-43bb-9c28-fd0171e740a1", // kome 266696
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
  if (nonStaple.test(name) || /hipp|[0-9]м\+|[0-9]\+м/.test(name)) return true;
  if (id === "pasta" && paste.test(name)) return true;
  if (plain.has(id) && prepared.test(name)) return true;
  if (form.has(id) && !form.get(id)!.test(name)) return true;
  if (/баничк|баниц|б-ца|banitsa/.test(name) && !(id === "filo_pastry" && /кори за баница/.test(name))) return true;
  if (/пюре|puree|purée/.test(name) &&
      !(id === "tomato_passata" && /^500мл домат\.пюре 7% philicon$|домат(?:ено)?\s+пюре|tomato\s+pur[eé]e/.test(name))) return true;
  return dry.has(id) && /варен|консерв|cooked|boiled|canned/.test(name);
}

/** Production catalogue, 6 December 2026. These aggregates may include prices
 * of mixed foods or non-foods, even after the corresponding product is fixed.
 * Release each pair only after verifying a clean aggregate rebuild. Direct,
 * non-rejected store offers remain usable. */
const suspect: Record<string, string> = {
  billa: "bananas beef_stew carrots dry_beans frankfurters frozen_peas hake honey pasta rice salmon spinach white_cheese",
  cba: "bananas beef_stew canned_tomatoes carrots dry_beans frozen_peas honey pumpkin salmon zucchini",
  fantastico: "apples bananas carrots cottage_cheese dry_beans frankfurters frozen_mixed_veg frozen_peas honey oats pasta pumpkin rice salmon spinach tomatoes white_cheese zucchini",
  kaufland: "apples bananas bulgur cabbage carrots chicken_breast chickpeas dry_beans frozen_peas ham honey kashkaval leeks oranges pasta peppers pickles potatoes pumpkin rice salmon salt sunflower_oil tomatoes white_cheese zucchini",
  kome: "apples bananas beef_stew carrots cottage_cheese cream dry_beans frozen_peas honey pasta potatoes pumpkin rice salmon white_cheese zucchini",
  lidl: "bananas dry_beans frozen_peas lemons peppers pickles pumpkin salmon",
  metro: "bananas dry_beans frozen_peas lemons pasta",
  minimart: "dry_beans frankfurters frozen_peas honey spinach tomatoes",
  patsoni: "apples bananas beef_stew carrots dry_beans frozen_peas honey lemons peppers pumpkin rice salmon spinach white_cheese zucchini",
  tmarket: "apples frozen_peas pumpkin spinach white_cheese",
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
