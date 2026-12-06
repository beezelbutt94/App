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
    const row = offer("carrots", cases[9][1]);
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
