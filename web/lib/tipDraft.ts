/**
 * Gate for the tips agent. The agent may only hand in a DRAFT for review; this module decides whether a draft is
 * even eligible to reach a reviewer, and a person publishes it. The rules protect two things: the sources' rights
 * (a tip is written in our own words and links to where the idea came from, never a copied article) and readers
 * (no health or allergy claims slip in as cooking advice).
 */
import type { Article } from "@/lib/editorial";

export const TIP_CATEGORIES = ["Бюджет и спестяване", "Техники за готвене", "Съхранение и безопасност", "Планиране",
  "Сезонни продукти", "Умни покупки", "Семейно хранене"] as const;

export type TipDraft = { title: string; summary: string; body: string; category: string; sources: string[] };
export type SourceExcerpt = { url: string; text: string };

/** Longest run of consecutive words a draft may share with a source before it counts as copying. */
export const MAX_SHARED_WORDS = 7;
const HEALTH_CLAIM = /(лекува|изцелява|предпазва от (рак|диабет|инфаркт)|отслабв\S* гарантирано|без алергени|безопасн\S* за алергич)/i;

const words = (text: string) => text.toLocaleLowerCase("bg").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Length of the longest run of consecutive words that appears in both texts. */
export function longestSharedRun(a: string, b: string): number {
  const x = words(a), y = words(b);
  let best = 0, previous = new Array<number>(y.length + 1).fill(0);
  for (let i = 1; i <= x.length; i++) {
    const row = new Array<number>(y.length + 1).fill(0);
    for (let j = 1; j <= y.length; j++) if (x[i - 1] === y[j - 1]) { row[j] = previous[j - 1]! + 1; if (row[j]! > best) best = row[j]!; }
    previous = row;
  }
  return best;
}

const publicHttps = (value: string) => {
  try { const u = new URL(value); return u.protocol === "https:" && !!u.hostname.includes(".") && !/^(localhost|\d+\.\d+\.\d+\.\d+)$/.test(u.hostname); }
  catch { return false; }
};

/** Why a draft cannot go to review; an empty list means a reviewer may look at it. */
export function tipDraftProblems(draft: TipDraft, excerpts: readonly SourceExcerpt[] = []): string[] {
  const problems: string[] = [];
  const title = draft.title?.trim() ?? "", summary = draft.summary?.trim() ?? "", body = draft.body?.trim() ?? "";
  if (title.length < 8 || title.length > 90) problems.push("Заглавието трябва да е между 8 и 90 знака.");
  if (summary.length < 40 || summary.length > 280) problems.push("Резюмето трябва да е между 40 и 280 знака.");
  if (words(body).length < 60 || words(body).length > 600) problems.push("Текстът трябва да е между 60 и 600 думи.");
  if (!(TIP_CATEGORIES as readonly string[]).includes(draft.category)) problems.push("Непозната категория.");
  const sources = Array.isArray(draft.sources) ? draft.sources : [];
  if (!sources.length) problems.push("Липсва източник.");
  if (sources.some((s) => !publicHttps(s))) problems.push("Източниците трябва да са публични https адреси.");
  if (HEALTH_CLAIM.test(`${title} ${summary} ${body}`)) problems.push("Текстът съдържа здравно твърдение или обещание за алергени.");
  for (const excerpt of excerpts) {
    const run = Math.max(longestSharedRun(body, excerpt.text), longestSharedRun(summary, excerpt.text));
    if (run > MAX_SHARED_WORDS) problems.push(`Текстът повтаря ${run} поредни думи от ${excerpt.url}. Преразкажи със свои думи.`);
  }
  return problems;
}

const slug = (title: string) => title.toLocaleLowerCase("bg").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 70);

/** An eligible draft as a review item. The agent can never produce a published article. */
export function toReviewArticle(draft: TipDraft, excerpts: readonly SourceExcerpt[] = []): Article {
  const problems = tipDraftProblems(draft, excerpts);
  if (problems.length) throw new Error(problems.join(" "));
  return { slug: slug(draft.title), title: draft.title.trim(), summary: draft.summary.trim(), body: draft.body.trim(),
    category: draft.category, publishedAt: "", status: "review", sources: [...new Set(draft.sources)] };
}
