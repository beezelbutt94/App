/**
 * Date-aware context for the Chef: the season and the Bulgarian holidays that fall inside the plan,
 * with the dishes people expect on them. The Chef still only uses ingredients from the price table.
 */

const DAY_MS = 86_400_000;
const toUtc = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Orthodox Easter (Великден) as a Gregorian date: Meeus' Julian algorithm + 13 days (valid 1900–2099). */
export function orthodoxEaster(year: number): string {
  const a = year % 4, b = year % 7, c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31); // 3 = March, 4 = April (Julian)
  const day = ((d + e + 114) % 31) + 1;
  return iso(Date.UTC(year, month - 1, day) + 13 * DAY_MS);
}

interface Holiday { date: string; name: string; dishes: string }

function holidays(year: number): Holiday[] {
  const easter = orthodoxEaster(year);
  return [
    { date: `${year}-01-01`, name: "New Year (Нова година)", dishes: "баница with lucky charms, сарми, pork" },
    { date: iso(toUtc(easter) - DAY_MS), name: "Holy Saturday before Easter", dishes: "dyeing eggs, baking козунак" },
    { date: easter, name: "Orthodox Easter (Великден)", dishes: "козунак, boiled painted eggs, lamb, salad with green onions" },
    { date: `${year}-05-06`, name: "St George's Day (Гергьовден)", dishes: "roast lamb with rice or green onions" },
    { date: `${year}-12-06`, name: "St Nicholas' Day (Никулден)", dishes: "fish, traditionally carp (шаран)" },
    { date: `${year}-12-24`, name: "Christmas Eve (Бъдни вечер)", dishes: "meatless dishes: bean stew, сарми with rice, тиквеник, an odd number of dishes" },
    { date: `${year}-12-25`, name: "Christmas (Коледа)", dishes: "pork, сарми, баница" },
  ];
}

const SEASONS: [months: number[], text: string][] = [
  [[12, 1, 2], "winter: cabbage, sauerkraut and pickles (туршия), root vegetables, potatoes, beans, lentils, citrus"],
  [[3, 4, 5], "spring: spinach, green onions, lettuce, radishes, nettles, first lamb"],
  [[6, 7, 8], "summer: tomatoes, cucumbers, peppers, courgettes, aubergines, fruit at their cheapest; cold dishes like таратор"],
  [[9, 10, 11], "autumn: peppers for roasting, pumpkin, cabbage, leeks, apples, grapes, walnuts"],
];

/** Prompt lines for a plan starting on `startDate` (ISO) and lasting `days` days. */
export function seasonalContext(startDate: string, days: number): string[] {
  const start = toUtc(startDate);
  const end = start + (Math.max(days, 1) - 1) * DAY_MS;
  const month = new Date(start).getUTCMonth() + 1;
  const season = SEASONS.find(([months]) => months.includes(month))![1];
  const years = [...new Set([new Date(start).getUTCFullYear(), new Date(end).getUTCFullYear()])];
  const inPlan = years.flatMap(holidays)
    .filter((h) => toUtc(h.date) >= start && toUtc(h.date) <= end)
    .map((h) => `- day ${Math.round((toUtc(h.date) - start) / DAY_MS)} (${h.date}): ${h.name}, people expect ${h.dishes}`);
  return [
    `The plan starts on ${startDate}. Season in Bulgaria: ${season}. Prefer what is in season when it is in the table and cheap.`,
    ...(inPlan.length
      ? ["Holidays inside this plan: serve a fitting dish on that day if the ingredients are in the table and the budget allows:", ...inPlan]
      : []),
  ];
}
