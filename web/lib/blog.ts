/**
 * The blog: three sections written by agents (see backend/scripts/blog and .github/workflows/blog-agent.yml).
 *
 *   maintenance  what changed in the app, one post per merged pull request, plus releases and maintenance windows
 *   tricks       light, entertaining tips for cooking, shopping and getting more out of the app
 *   food         "know your food": how to choose, check, store and use every kind of food
 *
 * Posts are read from Supabase (published rows only, via the public anon key and RLS). If the database cannot be
 * reached or has no published article yet, the articles shipped in content/blog are shown instead, so the blog is
 * never empty because of an outage or before the agents' first run.
 * Everything read here is treated as untrusted: it is validated, length-limited and rendered as plain text.
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";
import { SEED_POSTS } from "@/content/blog/seed";

export type BlogLang = "bg" | "en";
export type BlogSection = "maintenance" | "tricks" | "food";
export const BLOG_SECTIONS: BlogSection[] = ["maintenance", "tricks", "food"];

export interface BlogSource { title: string; url: string; publisher: string }
export interface BlogBodySection { heading: string; paragraphs: string[]; bullets: string[] }
export interface BlogBody { key_points: string[]; sections: BlogBodySection[]; quick_tips: string[]; fun_fact: string | null }
export interface BlogPost {
  section: BlogSection;
  locale: BlogLang;
  slug: string;
  translationKey: string;
  title: string;
  summary: string;
  body: BlogBody;
  foodCategory: FoodCategory | null;
  tags: string[];
  sources: BlogSource[];
  readingMinutes: number;
  publishedAt: string;
  origin: "agent" | "seed" | "founder";
}

/** Every kind of food the "know your food" section covers, in the order the filter shows them. */
export const FOOD_CATEGORIES = {
  vegetables: { bg: "Зеленчуци", en: "Vegetables", emoji: "🥕" },
  fruits: { bg: "Плодове", en: "Fruit", emoji: "🍎" },
  herbs_spices: { bg: "Подправки и билки", en: "Herbs & spices", emoji: "🌿" },
  grains_bread: { bg: "Зърнени и хляб", en: "Grains & bread", emoji: "🌾" },
  legumes: { bg: "Бобови", en: "Legumes", emoji: "🫘" },
  nuts_seeds: { bg: "Ядки и семена", en: "Nuts & seeds", emoji: "🥜" },
  dairy: { bg: "Мляко и млечни", en: "Milk & dairy", emoji: "🥛" },
  cheese: { bg: "Сирена", en: "Cheese", emoji: "🧀" },
  eggs: { bg: "Яйца", en: "Eggs", emoji: "🥚" },
  meat: { bg: "Месо", en: "Meat", emoji: "🥩" },
  poultry: { bg: "Птиче месо", en: "Poultry", emoji: "🍗" },
  fish_seafood: { bg: "Риба и морски дарове", en: "Fish & seafood", emoji: "🐟" },
  oils_fats: { bg: "Олио и мазнини", en: "Oils & fats", emoji: "🫒" },
  plant_protein: { bg: "Растителен протеин", en: "Plant protein", emoji: "🌱" },
  baby_food: { bg: "Храна за бебета", en: "Baby food", emoji: "🍼" },
  frozen_canned: { bg: "Замразени и консерви", en: "Frozen & canned", emoji: "🧊" },
  fermented: { bg: "Ферментирали", en: "Fermented foods", emoji: "🫙" },
  sweeteners: { bg: "Захар и подсладители", en: "Sugar & sweeteners", emoji: "🍯" },
  drinks: { bg: "Напитки", en: "Drinks", emoji: "☕" },
  condiments: { bg: "Сосове и подправки", en: "Sauces & condiments", emoji: "🥫" },
} as const;
export type FoodCategory = keyof typeof FOOD_CATEGORIES;
export const isFoodCategory = (v: unknown): v is FoodCategory => typeof v === "string" && Object.hasOwn(FOOD_CATEGORIES, v);

export const SECTION_COPY = {
  maintenance: {
    bg: { tab: "Поддръжка и промени", title: "Какво ново и какво оправихме", lead: "Всяка промяна в приложението, обяснена на човешки език: нови възможности, поправени грешки и планирана поддръжка. Пише и публикува агентът по поддръжката след всяка одобрена промяна.", icon: "settings" },
    en: { tab: "Maintenance & changes", title: "What's new and what we fixed", lead: "Every change to the app in plain words: new features, bug fixes and planned maintenance. Written and published by the maintenance agent after every approved change.", icon: "settings" },
  },
  tricks: {
    bg: { tab: "Трикове", title: "Трикове, които правят готвенето по-забавно", lead: "Малки хитрости за кухнята, пазаруването и приложението — събрани от проверени източници и разказани с усмивка.", icon: "lightbulb" },
    en: { tab: "Tricks", title: "Tricks that make cooking more fun", lead: "Small tricks for the kitchen, the shop and the app, gathered from trusted sources and told with a smile.", icon: "lightbulb" },
  },
  food: {
    bg: { tab: "Познай храната", title: "Познай храната", lead: "Енциклопедия за всеки вид храна: как да избереш качествен продукт, как да разпознаеш свежестта, как да го съхраняваш и какво да внимаваш на етикета.", icon: "leaf" },
    en: { tab: "Know your food", title: "Know your food", lead: "An encyclopedia for every kind of food: how to choose quality, spot freshness, store it well and read the label.", icon: "leaf" },
  },
} as const;

export const blogBase = (lang: BlogLang) => (lang === "en" ? "/en/blog" : "/blog");
export const postHref = (post: Pick<BlogPost, "locale" | "slug">) => `${blogBase(post.locale)}/${post.slug}`;
export const sectionHref = (lang: BlogLang, section: BlogSection, category?: FoodCategory) =>
  `${blogBase(lang)}?section=${section}${category ? `&category=${category}` : ""}`;
export const isBlogSection = (v: unknown): v is BlogSection => typeof v === "string" && (BLOG_SECTIONS as string[]).includes(v);

// ------------------------------------------------------------------------------------------------ validation
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const texts = (v: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(v) ? v.map((x) => text(x, maxLen)).filter(Boolean).slice(0, maxItems) : [];

/** Only plain https links to a public host: no credentials, ports or script schemes. */
export function safeSourceUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 600) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port || !u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function parseBody(v: unknown): BlogBody {
  const b = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const sections = Array.isArray(b.sections) ? b.sections.slice(0, 14).map((s) => {
    const r = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    return { heading: text(r.heading, 120), paragraphs: texts(r.paragraphs, 8, 1400), bullets: texts(r.bullets, 12, 300) };
  }).filter((s) => s.heading && (s.paragraphs.length || s.bullets.length)) : [];
  return {
    key_points: texts(b.key_points, 6, 220),
    sections,
    quick_tips: texts(b.quick_tips, 8, 260),
    fun_fact: text(b.fun_fact, 400) || null,
  };
}

function readingMinutes(body: BlogBody, given: unknown): number {
  if (typeof given === "number" && Number.isInteger(given) && given >= 1 && given <= 60) return given;
  const words = [...body.key_points, ...body.quick_tips, body.fun_fact ?? "",
    ...body.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...s.bullets])].join(" ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** A database row (or seed) as a post, or null when it is not fit to show. */
export function parsePost(row: unknown): BlogPost | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const section = r.section, locale = r.locale;
  if (!isBlogSection(section) || (locale !== "bg" && locale !== "en")) return null;
  const slug = typeof r.slug === "string" && SLUG.test(r.slug) && r.slug.length <= 90 ? r.slug : null;
  const translationKey = typeof r.translation_key === "string" && SLUG.test(r.translation_key) ? r.translation_key : null;
  const title = text(r.title, 140), summary = text(r.summary, 400);
  const publishedAt = typeof r.published_at === "string" && Number.isFinite(Date.parse(r.published_at))
    ? new Date(r.published_at).toISOString() : null;
  if (!slug || !translationKey || title.length < 5 || summary.length < 20 || !publishedAt) return null;
  const body = parseBody(r.body);
  if (!body.sections.length) return null;
  const sources = Array.isArray(r.sources) ? r.sources.slice(0, 12).flatMap((s) => {
    const o = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const url = safeSourceUrl(o.url);
    if (!url) return [];
    return [{ url, title: text(o.title, 200) || new URL(url).hostname, publisher: text(o.publisher, 80) || new URL(url).hostname.replace(/^www\./, "") }];
  }) : [];
  const origin = r.origin === "agent" || r.origin === "founder" ? r.origin : "seed";
  return {
    section, locale, slug, translationKey, title, summary, body, sources, publishedAt, origin,
    foodCategory: section === "food" && isFoodCategory(r.food_category) ? r.food_category : null,
    tags: texts(r.tags, 12, 40),
    readingMinutes: readingMinutes(body, r.reading_minutes),
  };
}

export const newestFirst = (a: BlogPost, b: BlogPost) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

// ------------------------------------------------------------------------------------------------ loading
const COLUMNS = "section,locale,slug,translation_key,title,summary,body,food_category,tags,sources,reading_minutes,published_at,origin";

/** Published posts of one language, newest first. Falls back to the shipped articles when the database is unreachable. */
export async function getBlogPosts(lang: BlogLang, fetcher: typeof fetch = fetch): Promise<BlogPost[]> {
  const url = `${SUPABASE_URL}/rest/v1/blog_posts?select=${COLUMNS}&status=eq.published&locale=eq.${lang}&order=published_at.desc&limit=500`;
  try {
    const res = await fetcher(url, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      next: { revalidate: 600, tags: ["blog"] },
      signal: AbortSignal.timeout(8000),
    } as RequestInit);
    if (!res.ok) throw new Error(`blog ${res.status}`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error("blog: not a list");
    const posts = rows.map(parsePost).filter((p): p is BlogPost => p !== null).sort(newestFirst);
    // Before the agents' first run the table is empty: show the shipped articles rather than an empty blog.
    return posts.length ? posts : seedPosts(lang);
  } catch {
    return seedPosts(lang);
  }
}

export function seedPosts(lang: BlogLang): BlogPost[] {
  return SEED_POSTS.map(parsePost).filter((p): p is BlogPost => p !== null && p.locale === lang).sort(newestFirst);
}

export async function getBlogPost(lang: BlogLang, slug: string): Promise<{ post: BlogPost; posts: BlogPost[] } | null> {
  if (!SLUG.test(slug)) return null;
  const posts = await getBlogPosts(lang);
  const post = posts.find((p) => p.slug === slug);
  return post ? { post, posts } : null;
}

/** The other language's version of an article, when there is one. */
export async function translationOf(post: BlogPost): Promise<BlogPost | null> {
  const other: BlogLang = post.locale === "bg" ? "en" : "bg";
  return (await getBlogPosts(other)).find((p) => p.translationKey === post.translationKey) ?? null;
}

/** Up to `limit` articles to read next: same food category or section first, then shared tags. */
export function relatedPosts(post: BlogPost, posts: BlogPost[], limit = 3): BlogPost[] {
  const score = (p: BlogPost) => (p.section === post.section ? 2 : 0) + (post.foodCategory && p.foodCategory === post.foodCategory ? 3 : 0) +
    p.tags.filter((t) => post.tags.includes(t)).length;
  return posts.filter((p) => p.slug !== post.slug && p.section !== "maintenance")
    .map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s || newestFirst(a.p, b.p)).slice(0, limit).map((x) => x.p);
}

/** Filter used by the search box: every word must appear in the title, summary, tags or category name. */
export function matchesQuery(post: BlogPost, query: string): boolean {
  const words = query.toLocaleLowerCase(post.locale === "bg" ? "bg-BG" : "en-GB").split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [post.title, post.summary, ...post.tags, post.foodCategory ? FOOD_CATEGORIES[post.foodCategory][post.locale] : ""]
    .join(" ").toLocaleLowerCase(post.locale === "bg" ? "bg-BG" : "en-GB");
  return words.every((w) => hay.includes(w));
}

export const formatBlogDate = (iso: string, lang: BlogLang) => new Intl.DateTimeFormat(lang === "bg" ? "bg-BG" : "en-GB",
  { timeZone: "Europe/Sofia", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
