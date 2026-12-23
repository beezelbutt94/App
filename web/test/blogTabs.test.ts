import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BlogHome } from "../components/BlogHome";
import { BlogArticle } from "../components/BlogArticle";
import { FOOD_CATEGORIES, matchesQuery, parsePost, relatedPosts, safeSourceUrl, seedPosts, type BlogPost } from "../lib/blog";
import { SEED_POSTS } from "../content/blog/seed";

const render = (section: "all" | "maintenance" | "tricks" | "food", category: keyof typeof FOOD_CATEGORIES | null = null, lang: "bg" | "en" = "bg") =>
  renderToStaticMarkup(createElement(BlogHome, { lang, section, category, posts: seedPosts(lang), updates: [] }));

describe("blog sections", () => {
  it.each(["bg", "en"] as const)("links every published %s article from the unfiltered server-rendered index", (lang) => {
    const html = render("all", null, lang);
    const base = lang === "en" ? "/en/blog" : "/blog";
    const links = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((match) => match[1]);
    const posts = seedPosts(lang);
    expect(new Set(posts.map((p) => p.section)).size).toBe(3);
    for (const p of posts) expect(links.filter((url) => url === base + "/" + p.slug)).toHaveLength(1);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain(lang === "bg" ? "Всички статии" : "All articles");
    expect(links.includes("/guides/sedmichno-menyu-za-semeystvo")).toBe(lang === "bg");
  });
  it("keeps the maintenance view separate from the article index", () => {
    const html = render("maintenance");
    expect(html).not.toContain('href="/blog/kak-da-razpoznaem-presni-yaitsa"');
    expect(html).toContain('href="/blog"');
  });
  it("links the three sections with real hrefs so they work without JavaScript", () => {
    const page = render("maintenance");
    expect(page).toContain('href="/blog?section=maintenance"');
    expect(page).toContain('href="/blog?section=tricks"');
    expect(page).toContain('href="/blog?section=food"');
    expect(page).toContain("Поддръжка и промени");
    expect(page).toContain("Трикове");
    expect(page).toContain("Познай храната");
    expect(page.match(/aria-current="page"/g)).toHaveLength(1);
  });
  it("lists every food category in the food section and filters by one", () => {
    const page = render("food");
    for (const key of Object.keys(FOOD_CATEGORIES)) expect(page).toContain(`category=${key}`);
    const eggs = render("food", "eggs");
    expect(eggs).toContain("Как да разпознаем пресни яйца");
    expect(eggs).not.toContain("Как да изберем узряла диня");
  });
  it("renders the English blog with English links", () => {
    const page = render("tricks", null, "en");
    expect(page).toContain('href="/en/blog?section=food"');
    expect(page).toContain("Treat your herbs like a bunch of flowers");
    expect(page).toContain('href="/en/download"');
  });
});

describe("blog posts", () => {
  it("ships every seed article in both languages with a matching translation key", () => {
    const bg = seedPosts("bg"), en = seedPosts("en");
    expect(bg.length).toBe(SEED_POSTS.length / 2);
    expect(en.map((p) => p.translationKey).sort()).toEqual(bg.map((p) => p.translationKey).sort());
    expect(new Set(bg.map((p) => p.slug)).size).toBe(bg.length);
    for (const p of [...bg, ...en]) {
      if (p.section === "food") {
        expect(p.foodCategory).not.toBeNull();
        expect(p.sources.length).toBeGreaterThan(0);
      }
      for (const s of p.sources) expect(s.url.startsWith("https://")).toBe(true);
    }
  });
  it("announces the recipe-only change in both languages as the newest maintenance note", () => {
    for (const [lang, title] of [["bg", "КоШиЯм вече е само за менюта и рецепти"], ["en", "KoShiYam is now for menus and recipes only"]] as const) {
      const notes = seedPosts(lang).filter((p) => p.section === "maintenance").sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
      expect(notes[0].translationKey).toBe("release-recipes-only");
      expect(notes[0].title).toBe(title);
      expect(notes[0].body.sections).toHaveLength(4);
      expect(notes[0].tags).not.toContain("feature");
      expect(notes[0].tags).not.toContain("fix");
    }
  });
  it("promises no prices, budget, offers, loyalty cards or pantry outside the note that says they were removed", () => {
    const words = /(?<!\p{L})цен(?:а|и|ата|ите)(?!\p{L})|бюджет|промоци|брошур|лоялност|килер|евтин|спест|price|budget|discount|\boffers?\b|loyalty|pantry|brochure|cheap|spend(ing)? less|wasted money/iu;
    for (const p of [...seedPosts("bg"), ...seedPosts("en")]) {
      if (p.translationKey === "release-recipes-only") continue;
      const text = [p.title, p.summary, ...p.body.key_points, ...p.body.quick_tips, p.body.fun_fact ?? "",
        ...p.body.sections.flatMap((x) => [x.heading, ...x.paragraphs, ...x.bullets])].join(" ");
      expect(text.match(words), `${p.locale}/${p.slug}`).toBeNull();
    }
  });
  it("rejects rows that are not fit to show and unsafe source links", () => {
    const good = SEED_POSTS[0] as Record<string, unknown>;
    expect(parsePost(good)).not.toBeNull();
    expect(parsePost({ ...good, slug: "Bad Slug" })).toBeNull();
    expect(parsePost({ ...good, section: "ads" })).toBeNull();
    expect(parsePost({ ...good, published_at: null })).toBeNull();
    expect(parsePost({ ...good, body: { sections: [] } })).toBeNull();
    expect(safeSourceUrl("javascript:alert(1)")).toBeNull();
    expect(safeSourceUrl("http://example.com/a")).toBeNull();
    expect(safeSourceUrl("https://user:pw@example.com/")).toBeNull();
    expect(safeSourceUrl("https://example.com:8443/")).toBeNull();
    const withBadSource = parsePost({ ...good, sources: [{ title: "x", url: "javascript:alert(1)", publisher: "x" }] }) as BlogPost;
    expect(withBadSource.sources).toEqual([]);
    expect(parsePost({ ...good, section: "tricks", food_category: "eggs" })?.foodCategory).toBeNull();
  });
  it("searches titles, tags and category names in every word", () => {
    const eggs = seedPosts("bg").find((p) => p.translationKey === "fresh-eggs")!;
    expect(matchesQuery(eggs, "яйца")).toBe(true);
    expect(matchesQuery(eggs, "пресни ЯЙЦА")).toBe(true);
    expect(matchesQuery(eggs, "диня")).toBe(false);
  });
  it("suggests related articles but never maintenance notes", () => {
    const posts = seedPosts("bg");
    const eggs = posts.find((p) => p.translationKey === "fresh-eggs")!;
    const related = relatedPosts(eggs, posts);
    expect(related).toHaveLength(3);
    expect(related.some((p) => p.section === "maintenance" || p.slug === eggs.slug)).toBe(false);
  });
  it("renders an article with sources, a health notice and escaped structured data", () => {
    const eggs = seedPosts("bg").find((p) => p.translationKey === "fresh-eggs")!;
    const evil = { ...eggs, title: "</script><script>alert(1)</script>" };
    const html = renderToStaticMarkup(createElement(BlogArticle, { post: evil, related: [], translation: null }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain("не е медицински");
    expect(html).toContain('href="/disclaimer"');
  });
});

describe("loading posts", () => {
  const respond = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it("shows database articles when there are some", async () => {
    const { getBlogPosts } = await import("../lib/blog");
    const row = { ...(SEED_POSTS.find((p) => p.locale === "bg") as Record<string, unknown>), slug: "ot-bazata", translation_key: "from-db" };
    const posts = await getBlogPosts("bg", respond([row]));
    expect(posts.map((p) => p.slug)).toEqual(["ot-bazata"]);
  });
  it("falls back to the shipped articles when the database is empty or unreachable", async () => {
    const { getBlogPosts } = await import("../lib/blog");
    expect((await getBlogPosts("bg", respond([]))).length).toBe(seedPosts("bg").length);
    expect((await getBlogPosts("en", respond({ message: "missing" }, 404))).length).toBe(seedPosts("en").length);
  });
});
