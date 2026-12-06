// Mirror this module in web/lib/retailIdentity.ts. CI checks the two project builds agree.
/** Negative identity checks for legacy, AI and rule-mapped rows. A pass is never
 * evidence of a safe allergen profile. Mirrors rejected_identity in matcher.py.
 */
const nonStaple = /почиства|съдомиял|препарат|пр\s*\.\s*съд|детергент|детско меню|шампоан|паниран|detergent|cleansing|cleaning|breaded|baby food|кърпи|салфетк|hankies|frosch|бебелан|plasmon|wipes|astera|астера|sensodyne|dental|elmex|par[оo]dont|whitening|oral.b|зъб|toothpaste|colgate|aquafresh/;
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
const fresh = new Set("apples bananas oranges lemons carrots potatoes onions peppers cucumbers".split(" "));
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
  "0e28fcfd-c06a-48f8-89c9-238bc64b0987", // billa 38902673
  "b2e7bd26-900c-403e-b03d-ce4ab6449b8a", // billa 38918737
  "7e05cde9-2196-4bc0-9876-7d5067abc624", // billa 38924246
  "bfc2b033-1b3b-49ad-8c8c-e8c7e207e08e", // billa 38928168
  "02cc29fd-7d35-4bfe-ad5a-c538ab9eac5a", // billa 38950073
  "50b6a776-5b3c-4fe8-8342-990ddf047d49", // cba 822603
  "c6855733-96c0-4eb7-927b-fef03abcd1ef", // fantastico 030682
  "08f99472-94c1-4d59-9ad2-4d292efa7459", // fantastico 030816
  "211f7980-9c4d-4158-8029-0064de8ebbc0", // fantastico 034517
  "3e4ace32-b11f-4f60-a3c8-772e66f05170", // fantastico 049194
  "5e0d6836-4a1a-4000-9d5b-d93283702364", // fantastico 049195
  "b4691616-6662-446b-a047-b66fef21b6cd", // kaufland 00010285
  "8f9744e8-20ba-400c-8de2-55f44a663fc1", // kaufland 00013697
  "417934ee-73fd-44d6-bb7e-3ce9e658cdb5", // kaufland 00027206
  "25432c9f-c83c-4bb2-8b81-48b81ec2d9c4", // kaufland 00028610
  "3bc22207-d135-4ebc-981b-399800d0c463", // kaufland 00028611
  "4506cd2d-fb1f-4d09-8e2e-5025934fb055", // kaufland 00028612
  "81d4e349-7ff5-4a27-9fa6-3b02c6bb1ae5", // kaufland 00028615
  "4666a378-1ca2-4548-97c3-da78483d1631", // kaufland 00041036
  "2cd96ea2-4434-4908-bbbb-28d34d9e59c7", // kaufland 00076864
  "f3587c16-04d0-4b05-8e05-acbb95918396", // kaufland 00092553
  "2703eb1c-aa1e-47a7-8288-32dff88f76a2", // kaufland 00107554
  "67cfae68-d604-4ce9-b568-eeaa69311ea9", // kaufland 00112741
  "b21e897c-9559-4f29-b6dd-e134dde16db8", // kaufland 01004287
  "374e6683-b96d-45d1-b18c-8200d4f0023b", // kaufland 04300891
  "ed060bbe-ccc9-4733-9d84-592bf8893973", // kaufland 04803240
  "5f88a318-e16a-4af8-a5e5-b1c4830b11ea", // kaufland 20326637
  "c25c2ebd-a444-40be-b66d-a2ce5777ae14", // kaufland 20349069
  "59291a18-a234-47cd-9ed4-8ca7a3b9f0c3", // kaufland 20615078
  "78231e8c-2fab-4034-8611-7004fc45a3c8", // kaufland 20664205
  "48d7b8e4-0d4d-4633-b73f-454adb23494b", // kaufland 20664206
  "5afc02fa-d2f7-45ad-bbc1-b7f3bda1e800", // kaufland 20664412
  "8947aea2-71f9-4eb7-ac21-96e2f3135a34", // kaufland 20671758
  "f42f377d-f832-4034-911a-9eb2bfc3e83d", // kaufland 20751161
  "cb8412d2-7360-4ca6-ab6b-ce248fae4840", // kaufland 20771319
  "fb4057a7-3d47-4140-bb37-6cec91af494c", // kaufland 20817596
  "2d8fcd45-a83c-4003-a866-0c7e47d74bfa", // kaufland 20837132
  "9b6d453c-5d6f-4226-a383-bfb90fc16a56", // metro 341714001001
  "eb00d2fa-b2c4-41f8-b929-70c3fb0647bc", // tmarket 1093509
]);

export function rejectedIdentity(id: unknown, rawName: unknown, productId?: unknown): boolean {
  if (typeof productId === "string" && blockedProducts.has(productId.toLowerCase())) return true;
  if (typeof id !== "string" || !id.trim() || typeof rawName !== "string" || !rawName.trim()) return true;
  const name = rawName.normalize("NFKC").toLowerCase();
  if (nonStaple.test(name) || /hipp|[0-9]м\+|[0-9]\+м/.test(name)) return true;
  // Liquid volumes cannot establish a fresh produce weight.
  if (fresh.has(id) && /[0-9]\s*(?:ml|мл|l|л)(?![a-zа-я])/.test(name)) return true;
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
  fantastico: "apples bananas carrots cottage_cheese dry_beans frankfurters frozen_mixed_veg frozen_peas honey lemons oats pasta pumpkin rice salmon spinach tomatoes white_cheese zucchini",
  kaufland: "apples bananas bulgur cabbage carrots chicken_breast chickpeas dry_beans frozen_peas ham honey kashkaval leeks oranges pasta peppers pickles potatoes pumpkin rice salmon salt sunflower_oil tomatoes white_cheese zucchini",
  kome: "apples bananas beef_stew carrots cottage_cheese cream dry_beans frozen_peas honey pasta potatoes pumpkin rice salmon white_cheese zucchini",
  lidl: "bananas dry_beans frozen_peas lemons peppers pickles pumpkin salmon",
  metro: "bananas dry_beans frozen_peas lemons pasta",
  minimart: "dry_beans frankfurters frozen_peas honey spinach tomatoes",
  patsoni: "apples bananas beef_stew carrots dry_beans frozen_peas honey lemons peppers pumpkin rice salmon spinach white_cheese zucchini",
  tmarket: "apples frozen_peas pasta pumpkin spinach white_cheese",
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
