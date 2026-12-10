import { trustedBaselines, rejectedIdentity } from "../src/domain/retailIdentity.js";
import { describe, expect, it } from "vitest";
import { assembleOffers, staleChainsOf, type OfferRow } from "../src/planner/data.js";

const offer = (ingredient: string, name: string, product = "control"): OfferRow => ({
  ingredient_id: ingredient, product_id: product, raw_name: name, pack_size: 0.2,
  price_eur: 1.89, store_id: "store-1", chain_code: "billa", is_low_quality: false,
  source: "scraper",
});
const cases = [
  ["lemons", "БИО 750МЛ ПР.СЪД.FROSCH ЛИМОН", "914e5fea-d9d0-4619-9769-765fdd658067"],
  ["pasta", "Маслинoва паста натурална,тенекия 4 кг", "fb7c8602-005e-4f2c-911d-12f8d9b01e35"],
  ["pasta", "800Г ДОМ.ПАСТА ДВ.КОНЦ. MC", "9c8f372e-337c-45ad-824f-7cf2602bb701"],
  ["pasta", "паста доматена Cirio 700гр", "d455cac1-ca6c-43bb-9c28-fd0171e740a1"],
  ["pasta", "PLASMON ПЮРЕ ПАСТА С РИБА ТОН И ЗЕЛ 200Г", "45ba7826-7e55-4998-beab-81fe14c321f8"],
  ["pasta", "ПЮРЕ PLASMON ПАСТА, РИБА ТОН И ЗЕЛЕНЧУЦИ 200 ГР 7+ МЕС", "bf6608b2-0add-46a3-aa22-f2b1ad53dae4"],
  ["white_cheese", "#Селска вита баничка със сирене 120г", "fa5d41f3-b2fe-4959-b3ad-13b07f0515a7"],
  ["dry_beans", "Luengo Сварен боб 570 g", "a4dea4bf-280a-4114-be7a-54054cd7c35f"],
  ["sunflower_oil", "Skin1004 Почистващо олио за лице", "ac3433aa-a52e-487f-9154-c30cbef89498"],
  ["carrots", "K-Bio пюре морков 190г 5м+", "8883fd6e-cb91-43ec-a655-09c4c14333b8"],
  ["rice", "K-Bio пюре зеленчуци,ориз,пиле 190г 5м+", "cdee26f0-4fa2-4233-95eb-5622ce1f1abd"],
  ["pasta", "Plasmon Пюре зел,паста,риба тон200гр,7м+", "810f4dd9-9011-4e88-85d4-e9bd29723efb"],
  ["chicken_breast", "Шеф Месар Панирано пилешко филе", "e7c4768d-ce0e-4605-afdc-dea7e2016ae4"],
  ["carrots", "BIO пюре HIPP морков, картоф, дива сьомга 190гр", "791147a0-a031-429a-a9a5-ccb3ac252093"],
  ["pasta", "пюре Plasmon бебешка паста с риба тон и зеленчуци 7+м 200гр", "a7869966-754a-4c1c-a19e-e101a1b2bee9"],
  ["lemons", "Универс.почистващи кърпи с лимон", "2cd6071a-71fa-480d-9c3b-08ce1f608ef1"],
  ["pasta", "ASTERA XTREME МИКРОГРАН.ПАСТА 75 МЛ", "0e28fcfd-c06a-48f8-89c9-238bc64b0987"],
  ["pasta", "ASTERA ПАСТА VITAMIN 3 110ГР", "b2e7bd26-900c-403e-b03d-ce4ab6449b8a"],
  ["pasta", "ASTERA HOMEOPATHICA KIDS 4+ ПАСТА 50МЛ", "7e05cde9-2196-4bc0-9876-7d5067abc624"],
  ["pasta", "SENSODYNE ADVANCE CLEAN 75МЛ ПАСТА ЗА ЗЪ", "bfc2b033-1b3b-49ad-8c8c-e8c7e207e08e"],
  ["pasta", "SENSODYNE JUNIOR 6-12Г. 50МЛ ПАСТА", "02cc29fd-7d35-4bfe-ad5a-c538ab9eac5a"],
  ["carrots", "ПЮРЕ БЕБЕЛАН ЯБЪЛКИ КАЙСИИ МОРКОВИ И ВИТ С 4М 190ГР", "50b6a776-5b3c-4fe8-8342-990ddf047d49"],
  ["lemons", "КЪРПИ ВЛАЖНИ HANKIES ТРАВЕЛ ЛИМОН 15 БР ПЛЪТНИ", "c6855733-96c0-4eb7-927b-fef03abcd1ef"],
  ["lemons", "КЪРПИЧКИ ВЛАЖНИ HANKIES ЛИМОН 72 БР", "08f99472-94c1-4d59-9ad2-4d292efa7459"],
  ["lemons", "КЪРПИ ВЛАЖНИ АНТИБАКТ. HANKIES ЛИМОН 4X15 БР", "211f7980-9c4d-4158-8029-0064de8ebbc0"],
  ["lemons", "КЪРПИ ВЛАЖНИ АНТИБАКТ. HANKIES XL ЛИМОН 15 БР", "3e4ace32-b11f-4f60-a3c8-772e66f05170"],
  ["lemons", "КЪРПИ ВЛАЖНИ АНТИБАКТ. HANKIES XL ЛИМОН 4Х15 БР", "5e0d6836-4a1a-4000-9d5b-d93283702364"],
  ["pasta", "Sensodyne паста Repair&Protect 75мл", "b4691616-6662-446b-a047-b66fef21b6cd"],
  ["pasta", "Sensodyne паста Repair&Protect избелв.75", "8f9744e8-20ba-400c-8de2-55f44a663fc1"],
  ["pasta", "Sensodyne паста Complete protection 75мл", "417934ee-73fd-44d6-bb7e-3ce9e658cdb5"],
  ["pasta", "Astera паста Homeopathica Natural 75 мл", "25432c9f-c83c-4bb2-8b81-48b81ec2d9c4"],
  ["pasta", "Astera паста Homeopathica Whitening 75 м", "3bc22207-d135-4ebc-981b-399800d0c463"],
  ["pasta", "Astera паста Homeopathica Sensitive 75 м", "4506cd2d-fb1f-4d09-8e2e-5025934fb055"],
  ["pasta", "Astera паста Homeopathica Kids 0+ 50 мл", "81d4e349-7ff5-4a27-9fa6-3b02c6bb1ae5"],
  ["pasta", "Astera паста Homeopathica Kids4+50мл", "4666a378-1ca2-4548-97c3-da78483d1631"],
  ["pasta", "Astera Parodont паста Black Sea Lye 75", "2cd96ea2-4434-4908-bbbb-28d34d9e59c7"],
  ["pasta", "Astera паста Microgranules Neon 75мл", "f3587c16-04d0-4b05-8e05-acbb95918396"],
  ["pasta", "Astera паста Microgranules Carbon 75 мл", "2703eb1c-aa1e-47a7-8288-32dff88f76a2"],
  ["pasta", "Sensodyne паста NourishHealthyWhite 75мл", "67cfae68-d604-4ce9-b568-eeaa69311ea9"],
  ["peppers", "Традиция Постни чушки с боб от нашата витрина", "b21e897c-9559-4f29-b6dd-e134dde16db8"],
  ["pumpkin", "Hipp BIO пюре тиква и пуйка 4мес. 190 гр", "374e6683-b96d-45d1-b18c-8200d4f0023b"],
  ["pasta", "Astera паста Microgranules 75 мл", "ed060bbe-ccc9-4733-9d84-592bf8893973"],
  ["tomatoes", "K-Bio Кълцани домати с лук и чесън 400г", "5f88a318-e16a-4af8-a5e5-b1c4830b11ea"],
  ["peppers", "Мегдана Лионски колбас с чушка 900г", "c25c2ebd-a444-40be-b66d-a2ce5777ae14"],
  ["rice", "K-Bio пюре зеленч.,ориз, пуешко250г 12м+", "59291a18-a234-47cd-9ed4-8ca7a3b9f0c3"],
  ["pasta", "AsteraNaturalKids паста Strawberry0+50мл", "78231e8c-2fab-4034-8611-7004fc45a3c8"],
  ["pasta", "Astera Natural паста Tea Tree+Mint 75 мл", "48d7b8e4-0d4d-4633-b73f-454adb23494b"],
  ["pasta", "Astera Natural паста Charcoal+Mint 75 мл", "5afc02fa-d2f7-45ad-bbc1-b7f3bda1e800"],
  ["honey", "Ginger + чай с джиндж., мед, лимон 30г", "8947aea2-71f9-4eb7-ac21-96e2f3135a34"],
  ["pasta", "SensodyneJunior паста Pronamel6-12г.50мл", "f42f377d-f832-4034-911a-9eb2bfc3e83d"],
  ["pasta", "Sensodyne Kids паста Pronamel 2-6г. 50мл", "cb8412d2-7360-4ca6-ab6b-ce248fae4840"],
  ["pasta", "Sensodyne паста Complete Whitening 75 мл", "fb4057a7-3d47-4140-bb37-6cec91af494c"],
  ["bulgur", "HippOrganic булгур,зеленч,пуешко12м+250г", "2d8fcd45-a83c-4003-a866-0c7e47d74bfa"],
  ["bananas", "190Г БЕБЕЛАН П МАН БАНАН 4+М", "9b6d453c-5d6f-4226-a383-bfb90fc16a56"],
  ["pasta", "Паста SENSODYNE ADVANCE CLEAN 75мл", "eb00d2fa-b2c4-41f8-b929-70c3fb0647bc"],
] as const;

describe("misclassified mixed foods and non-foods in the shared retail offer path", () => {
  it.each(cases)("rejects live %s catalogue row %s, even at a valid price", (ingredient, name, id) => {
    const row = offer(ingredient, name, id);
    expect(assembleOffers([], [row], [], []).byIngredient.has(ingredient)).toBe(false);
    expect(staleChainsOf(["billa"], [true], [row])).toEqual(["billa"]);
  });

  it.each(cases)("rejects a re-imported %s catalogue row %s", (ingredient, name) => {
    expect(assembleOffers([], [offer(ingredient, name)], [], []).byIngredient.has(ingredient)).toBe(false);
  });

  it.each(cases)("quarantines the known ID for %s even with a shortened description", (ingredient, _name, id) => {
    const row = offer(ingredient, ingredient, id);
    expect(assembleOffers([], [row], [], []).byIngredient.size).toBe(0);
  });

  it("preserves plain carrots, ordinary pasta and correctly classified fish", () => {
    const rows = [
      offer("carrots", "Моркови", "plain-carrots"),
      offer("pasta", "Паста пене", "plain-pasta"),
      offer("salmon", "Филе от сьомга", "fish"),
    ];
    const result = assembleOffers([], rows, [], []).byIngredient;
    expect([...result.values()].flat().map(x => x.productId)).toEqual(["plain-carrots", "plain-pasta", "fish"]);
    expect(staleChainsOf(["billa"], [true], rows)).toEqual([]);
  });

  it("does not let a rejected price suppress an explicitly estimated fallback", () => {
    const row = offer("carrots", "BIO пюре морков, картоф, дива сьомга 190гр");
    const baseline = [{ ingredient_id: "carrots", chain_code: "billa", avg_price_per_unit: 2 }];
    const result = assembleOffers([], [row], ["billa"], baseline);
    expect(result.byIngredient.get("carrots")).toEqual([expect.objectContaining({ source: "baseline", productId: null })]);
  });
});

it("withholds affected estimates and preserves unimplicated chain and ingredient pairs", () => {
  const b = (chain_code: string, ingredient_id: string) => ({ chain_code, ingredient_id });
  const clean = b("metro", "carrots");
  const suspect = b("billa", "pasta");
  const newMapping = b("metro", "rice");
  const incoming = { ...newMapping, raw_name: "Baby food: rice and fish" };
  expect(trustedBaselines([clean, suspect, newMapping], [incoming])).toEqual([clean]);
});

it("preserves plain tomato purée, dry beans and filo sheets", () => {
  expect(rejectedIdentity("tomato_passata", "Доматено пюре")).toBe(false);
  expect(rejectedIdentity("tomato_passata", "500МЛ ДОМАТ.ПЮРЕ 7% PHILICON")).toBe(false);
  expect(rejectedIdentity("tomatoes", "500МЛ ДОМАТ.ПЮРЕ 7% PHILICON")).toBe(true);
  expect(rejectedIdentity("dry_beans", "Боб бял 500г")).toBe(false);
  expect(rejectedIdentity("filo_pastry", "София Мел финни кори 470г")).toBe(false);
  expect(rejectedIdentity("carrots", "")).toBe(true);
});

it.each([
  ["pasta","Astera паста Microgranules 75 мл"],
  ["pasta","ASTERA ПАСТА VITAMIN 3 110ГР"],
  ["pasta","Суха паста Ретро"],
  ["lemons","КЪРПИЧКИ ВЛАЖНИ HANKIES ЛИМОН 72 БР"],
  ["pasta","SENSODYNE ADVANCE CLEAN 75МЛ ПАСТА ЗА ЗЪ"],
  ["peppers","Мортадела с чушка 600 г."],
  ["peppers","Мегдана Лионски колбас с чушка 900г"],
  ["leeks","КЕН Сланина с праз ~180г, вакуум кг"],
  ["bulgur","HippOrganic булгур,зеленч,пуешко12м+250г"],
  ["honey","25ГР. ЧАЙ GT ЛАЙКА, МЕД И ВАНИЛИЯ"],
  ["tomatoes","K-Bio Кълцани домати с лук и чесън 400г"],
  ["pickles","Корнишони на кг"],
  ["frozen_peas","Зелен грах 680гр.Каликонс"],
  ["dry_beans","KLC Бял боб 850мл/530 г"],
  ["white_cheese","БЕЛЛА 120ГР СЕЛСКА ВИТА Б-ЦА СИРЕНЕ 40БР"],
] as const)("rejects the ambiguous %s item observed during the city replays", (id, name) => {
  expect(rejectedIdentity(id, name)).toBe(true);
});

it("does not convert drinks or detergents into fresh fruit by weight", () => {
  expect(rejectedIdentity("lemons","Лимон 0,75л")).toBe(true);
  expect(rejectedIdentity("apples","Apple 330ml")).toBe(true);
  expect(rejectedIdentity("lemons","FROSCH Лимон")).toBe(true);
  expect(rejectedIdentity("lemons","Лимони 750 г")).toBe(false);
});
