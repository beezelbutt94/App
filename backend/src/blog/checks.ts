/**
 * Automatic checks every agent-written article must pass before it is published without a human. A failed check
 * never discards the article: it is stored as 'review' with the reasons, and the founder decides in /admin/blog.
 * Deterministic on purpose: no AI judges another AI here.
 */
import { hostOf } from "./sources.js";

export interface ArticleText {
  title: string;
  summary: string;
  key_points: string[];
  sections: { heading: string; paragraphs: string[]; bullets: string[] }[];
  quick_tips: string[];
  fun_fact: string | null;
}
export interface CheckInput {
  section: "maintenance" | "tricks" | "food";
  foodCategory: string | null;
  bg: ArticleText;
  en: ArticleText;
  /** Links the article cites. */
  citedUrls: string[];
  /** What the agent actually read: cited links must be among these, and the text must not copy them. */
  research: { url: string; text: string; snippet: string }[];
}
export interface CheckResult { publish: boolean; notes: string[] }

export const allText = (a: ArticleText) =>
  [a.title, a.summary, ...a.key_points, ...a.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...s.bullets]), ...a.quick_tips, a.fun_fact ?? ""]
    .join("\n");

/** Promises no food article may make. Bulgarian and English. */
const MEDICAL_CLAIMS: [RegExp, string][] = [
  [/\b(cures?|curing|heals?|treatment for|treats? (?:diseases?|illness|cancer|diabetes|infections?|depression))\b/i, "medical claim (cure/treat)"],
  [/\bdetox|\bcleanse\b|детокс|прочиства(?:не)? (?:на )?(?:организма|тялото)/i, "detox claim"],
  [/(prevents?|fights?|beats?) cancer|anti-?cancer|предпазва от рак|противоракови?|бори(?:\s+се)? с рака/i, "cancer claim"],
  [/лекува|излекува|лечение на/i, "medical claim (лекува)"],
  [/(?:lose|отслабнете|свалете|сваляте)\s+\d+\s*(?:kg|кг|kilos|pounds|lbs)/i, "weight-loss promise"],
  [/guaranteed|гарантирано (?:отслабване|резултат)/i, "guarantee"],
  [/boosts? (?:your )?immun|укрепва имунитета|вдига имунитета/i, "immunity claim"],
];

/** Topics that always go to a human, however clean the text. */
const SENSITIVE: [RegExp, string][] = [
  [/raw milk|сурово мляко|непастьоризиран/i, "mentions raw milk"],
  [/pregnan|бременн/i, "mentions pregnancy"],
  [/hypoallergenic|allergy[- ]friendly|safe for (?:people with )?allerg|хипоалерген|(?:безопасн|подходящ)\w* за алергични|не предизвиква алергия/i, "promises something about allergies"],
];

/**
 * KoShiYam only makes menus and recipes. An article or a topic about prices, promotions, brochures, budgets or
 * saving money does not belong on the site, so it is never published without a human and never queued.
 */
const MONEY: [RegExp, string][] = [
  [/€\s*\d|\d[\d.,]*\s*(?:€|(?:лв|лева|лев|евро)(?!\p{L})|(?:eur|bgn|euros?|leva?)(?![a-z]))/iu, "states an amount of money"],
  [/\b(?:prices?|priced|pricing|pricey|costs?|costly|cheap(?:er|est|ly)?|expensive|inexpensive|affordable|bargains?)\b/i, "talks about prices"],
  [/(?<!\p{L})цен(?:а|и|ата|ите|ово|ова|ови)(?!\p{L})|(?<!\p{L})(?:по-|най-)?(?:евтин|скъп)|(?<!\p{L})изгодн|колко струва(?!\s+си)/iu,
    "talks about prices"],
  [/\b(?:promotions?|promo|discount(?:s|ed)?|special offers?|on sale|coupons?|vouchers?|brochures?|leaflets?|flyers?|loyalty cards?)\b/i,
    "talks about promotions"],
  [/промоци|отстъпк|оферт|брошур|ваучер|купон|клиентск\p{L}* карт/iu, "talks about promotions"],
  [/\b(?:budgets?|save(?:s|d)? (?:you )?money|saving (?:you )?money|savings|cut(?:s|ting)? (?:the|your) (?:bill|costs?)|lower (?:the |your )?bill)\b/i,
    "talks about budgets or saving money"],
  [/бюджет|(?<!\p{L})с?пест\p{L}*\s+(?:\p{L}+\s+)?(?:пари|лев\p{L}*|евро|средства)|намаля\p{L}*\s+сметката|по-малка сметка/iu,
    "talks about budgets or saving money"],
];

/** Why a text is about money (prices, promotions, budgets, savings), or null when it is not. */
export function moneyTalk(text: string): string | null {
  for (const [re, why] of MONEY) if (re.test(text)) return why;
  return null;
}

const words = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Any run of `n` words the article shares with a source counts as copied text. */
export function copiedRun(article: string, source: string, n = 12): string | null {
  const src = words(source);
  if (src.length < n) return null;
  const seen = new Set<string>();
  for (let i = 0; i + n <= src.length; i++) seen.add(src.slice(i, i + n).join(" "));
  const art = words(article);
  for (let i = 0; i + n <= art.length; i++) {
    const run = art.slice(i, i + n).join(" ");
    if (seen.has(run)) return run;
  }
  return null;
}

const cyrillicShare = (s: string) => {
  const letters = s.match(/\p{L}/gu) ?? [];
  return letters.length ? letters.filter((c) => /\p{Script=Cyrillic}/u.test(c)).length / letters.length : 0;
};

function shape(a: ArticleText, lang: "bg" | "en", notes: string[]) {
  if (a.title.length < 10 || a.title.length > 110) notes.push(`${lang}: title length ${a.title.length}`);
  if (a.summary.length < 40 || a.summary.length > 300) notes.push(`${lang}: summary length ${a.summary.length}`);
  if (a.sections.length < 2 || a.sections.length > 8) notes.push(`${lang}: ${a.sections.length} sections`);
  if (a.sections.some((s) => !s.heading || (!s.paragraphs.length && !s.bullets.length))) notes.push(`${lang}: empty section`);
  if (a.sections.some((s) => s.paragraphs.some((p) => p.length > 1200))) notes.push(`${lang}: paragraph too long`);
  const text = allText(a);
  if (/https?:\/\/|www\.|<\/?[a-z][^>]*>/i.test(text)) notes.push(`${lang}: links or markup in the text`);
  const share = cyrillicShare(text);
  if (lang === "bg" && share < 0.8) notes.push("bg: not in Bulgarian");
  if (lang === "en" && share > 0.05) notes.push("en: not in English");
}

export function checkArticle(input: CheckInput): CheckResult {
  const notes: string[] = [];
  shape(input.bg, "bg", notes);
  shape(input.en, "en", notes);
  const text = `${allText(input.bg)}\n${allText(input.en)}`;
  if (input.section !== "maintenance") {
    for (const [re, why] of MEDICAL_CLAIMS) if (re.test(text)) notes.push(why);
    for (const [re, why] of SENSITIVE) if (re.test(text)) notes.push(`needs a human: ${why}`);
    const money = moneyTalk(text);
    if (money) notes.push(`needs a human: ${money}`);
    if (input.foodCategory === "baby_food") notes.push("needs a human: baby food");
    if (/(baby|infant|бебе|кърмач)/i.test(text) && /(honey|\bмед\b|меда)/i.test(text) && !/(12 months|1 year|12 месеца|1 година|една година)/i.test(text)) {
      notes.push("honey and babies without the 12-month rule");
    }
    // Sources: real, from the research, from different sites.
    const read = new Set(input.research.map((r) => r.url));
    const cited = [...new Set(input.citedUrls)];
    if (cited.some((u) => !read.has(u))) notes.push("cites a link the agent did not read");
    const sites = new Set(cited.map((u) => hostOf(u)).filter(Boolean));
    const needed = input.section === "food" ? 2 : 1;
    if (sites.size < needed) notes.push(`${sites.size} source site(s), needs ${needed}`);
    for (const r of input.research) {
      const run = copiedRun(text, `${r.text}\n${r.snippet}`);
      if (run) { notes.push(`copies text from ${hostOf(r.url)}: "${run.slice(0, 80)}"`); break; }
    }
  }
  return { publish: notes.length === 0, notes: notes.slice(0, 30) };
}
