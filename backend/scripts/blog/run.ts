// Blog agents. Run by .github/workflows/blog-agent.yml; never by the API.
//
//   npx tsx scripts/blog/run.ts seed          shipped articles and the topic queue into the database: missing ones are
//                                           inserted, and the text of shipped articles already there is brought up to date
//   npx tsx scripts/blog/run.ts maintenance   one post per user-facing pull request merged in the last 14 days
//   npx tsx scripts/blog/run.ts food [n]      research and write n "know your food" articles (default 1)
//   npx tsx scripts/blog/run.ts tricks [n]    research and write n tricks articles (default 1)
//   add --dry-run to print instead of writing to the database
//
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TINYFISH_API_KEY (research), ANTHROPIC_API_KEY or AI_GATEWAY_API_KEY
// (writing; AI_MODEL picks the model), GITHUB_TOKEN + GITHUB_REPOSITORY (maintenance).
// An article is published only when checks.ts passes; otherwise it waits as 'review' for the founder (/admin/blog).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { aiUnavailable } from "../../src/ai/client.ts";
import { checkArticle, moneyTalk } from "../../src/blog/checks.ts";
import { research, type Source } from "../../src/blog/sources.ts";
import { TOPIC_SEEDS, bgSlug, topicKey } from "../../src/blog/topics.ts";
import { writeArticle, writeChangeNote, type ArticleTextDraft, type MergedChange } from "../../src/blog/writer.ts";
import { SEED_POSTS } from "../../../web/content/blog/seed.ts";
import { planSeedSync, SHIPPED_COLUMNS, type ShippedPost, type StoredPost } from "../../src/blog/seedSync.ts";

const args = process.argv.slice(2);
const task = args[0];
const dryRun = args.includes("--dry-run");
const count = Math.min(Math.max(Number(args.find((a) => /^\d+$/.test(a)) ?? 1), 1), 5);
const runRef = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "local";

function database(): SupabaseClient {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  return createClient(url, key, { auth: { persistSession: false } });
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

const body = (a: ArticleTextDraft) => ({ key_points: a.key_points, sections: a.sections, quick_tips: a.quick_tips, fun_fact: a.fun_fact });
const enSlug = (title: string) => topicKey(title);

async function freeSlug(db: SupabaseClient, locale: string, slug: string): Promise<string> {
  const taken = new Set((must(await db.from("blog_posts").select("slug").eq("locale", locale).like("slug", `${slug}%`), "slugs") as { slug: string }[]).map((r) => r.slug));
  if (!taken.has(slug)) return slug;
  for (let i = 2; i < 50; i++) if (!taken.has(`${slug}-${i}`)) return `${slug}-${i}`;
  throw new Error(`no free slug for ${slug}`);
}

// ------------------------------------------------------------------------------------------------ seed
async function seed(db: SupabaseClient) {
  const posts = (SEED_POSTS as ShippedPost[]).map((p) => ({ ...p, agent_run: runRef }));
  const topics = TOPIC_SEEDS.map((t) => ({
    section: t.section, food_category: t.category, topic_en: t.en, topic_bg: t.bg, queries: t.queries.slice(0, 6), priority: t.priority,
    status: t.writtenAs ? "written" : "queued", translation_key: t.writtenAs ?? null,
  }));
  // The site reads articles from the database, so a corrected shipped article has to be rewritten there too.
  // Only rows this step created are rewritten; see src/blog/seedSync.ts for what is left alone.
  const refs = [...new Set(posts.map((p) => p.source_ref))];
  const stored = must(await db.from("blog_posts").select(`id, locale, slug, source_ref, origin, ${SHIPPED_COLUMNS.join(", ")}`).in("source_ref", refs), "shipped posts") as unknown as StoredPost[];
  const plan = planSeedSync(posts, stored);
  for (const row of plan.foreign) console.log(`::warning::${row.locale}/${row.slug} carries a shipped article's reference but its origin is "${row.origin}"; left as it is.`);
  const summary = `${plan.insert.length} new, ${plan.update.length} rewritten, ${plan.unchanged} unchanged`;
  if (dryRun) {
    console.log(`would seed posts: ${summary}; ${topics.length} topics`);
    for (const row of plan.update) console.log(`  would rewrite ${row.locale}/${row.slug}: ${Object.keys(row.changes).join(", ")}`);
    return;
  }
  if (plan.insert.length) must(await db.from("blog_posts").upsert(plan.insert, { onConflict: "locale,slug", ignoreDuplicates: true }), "seed posts");
  for (const row of plan.update) {
    must(await db.from("blog_posts").update({ ...row.changes, agent_run: runRef }).eq("id", row.id).eq("origin", "seed"), `rewrite ${row.locale}/${row.slug}`);
    console.log(`rewrote ${row.locale}/${row.slug}: ${Object.keys(row.changes).join(", ")}`);
  }
  must(await db.from("blog_topics").upsert(topics, { onConflict: "section,topic_en", ignoreDuplicates: true }), "seed topics");
  console.log(`seeded posts: ${summary}; ${topics.length} topics (existing topics untouched)`);
}

// ------------------------------------------------------------------------------------------------ articles
interface TopicRow { id: number; section: "food" | "tricks"; food_category: string | null; topic_en: string; topic_bg: string; queries: string[]; priority: number; attempts: number }

async function nextTopics(db: SupabaseClient, section: "food" | "tricks", n: number): Promise<TopicRow[]> {
  const all = must(await db.from("blog_topics").select("id,section,food_category,topic_en,topic_bg,queries,priority,attempts")
    .eq("section", section).eq("status", "queued").lt("attempts", 3).order("priority", { ascending: false }).limit(200), "topics") as TopicRow[];
  // A topic queued before the site became recipe-only (prices, promotions, budgets) is left unwritten.
  const queued = all.filter((topic) => !moneyTalk(`${topic.topic_en}\n${topic.topic_bg}`));
  if (section === "tricks") return queued.slice(0, n);
  // Categories take turns: the one with the fewest articles first, so every kind of food gets covered.
  const rows = must(await db.from("blog_posts").select("food_category").eq("section", "food").eq("locale", "en").neq("status", "withdrawn"), "coverage") as { food_category: string | null }[];
  const have = new Map<string, number>();
  for (const r of rows) if (r.food_category) have.set(r.food_category, (have.get(r.food_category) ?? 0) + 1);
  const picked: TopicRow[] = [];
  const pool = [...queued];
  while (picked.length < n && pool.length) {
    pool.sort((a, b) => (have.get(a.food_category ?? "") ?? 0) - (have.get(b.food_category ?? "") ?? 0) || b.priority - a.priority);
    const t = pool.shift()!;
    picked.push(t);
    have.set(t.food_category ?? "", (have.get(t.food_category ?? "") ?? 0) + 1);
  }
  return picked;
}

async function writeOne(db: SupabaseClient | null, topic: TopicRow, tinyfishKey: string): Promise<string> {
  const sources: Source[] = await research(topic.queries, topic.section, tinyfishKey, 4);
  const sites = new Set(sources.map((s) => new URL(s.url).hostname.replace(/^www\./, "")));
  if (sites.size < (topic.section === "food" ? 2 : 1)) throw new Error(`not enough trusted sources (${sites.size} site(s))`);
  const draft = await writeArticle({ section: topic.section, topicEn: topic.topic_en, topicBg: topic.topic_bg, category: topic.food_category }, sources);
  const used = [...new Set(draft.source_numbers)].map((n) => sources[n - 1]).filter((s): s is Source => !!s);
  const check = checkArticle({
    section: topic.section, foodCategory: topic.food_category, bg: draft.bg, en: draft.en,
    citedUrls: used.map((s) => s.url), research: sources.map((s) => ({ url: s.url, text: s.text, snippet: s.snippet })),
  });
  const key = topicKey(topic.topic_en);
  const status = check.publish ? "published" : "review";
  const now = new Date().toISOString();
  const common = {
    section: topic.section, translation_key: key, food_category: topic.section === "food" ? topic.food_category : null,
    tags: draft.tags.map((t) => t.toLowerCase()).slice(0, 6), sources: used.map((s) => ({ title: s.title, url: s.url, publisher: s.publisher })),
    status, check_notes: check.notes, origin: "agent", source_ref: `topic:${topic.id}`, agent_run: runRef,
    published_at: status === "published" ? now : null,
  };
  if (!db) {
    console.log(JSON.stringify({ topic: topic.topic_en, status, notes: check.notes, bg: draft.bg.title, en: draft.en.title, sources: common.sources }, null, 2));
    return status;
  }
  const rows = [
    { ...common, locale: "bg", slug: await freeSlug(db, "bg", bgSlug(draft.bg.title)), title: draft.bg.title, summary: draft.bg.summary, body: body(draft.bg) },
    { ...common, locale: "en", slug: await freeSlug(db, "en", enSlug(draft.en.title)), title: draft.en.title, summary: draft.en.summary, body: body(draft.en) },
  ];
  must(await db.from("blog_posts").insert(rows), "save article");
  must(await db.from("blog_topics").update({ status: "written", translation_key: key, last_error: null }).eq("id", topic.id), "mark topic");
  // Readers' next questions join the queue a little lower, so the encyclopedia grows where people look.
  const follow = draft.related_questions.filter((q) => !moneyTalk(`${q.en}\n${q.bg}`)).map((q) => ({
    section: topic.section, food_category: topic.section === "food" ? topic.food_category : null, topic_en: q.en, topic_bg: q.bg,
    queries: [q.en, q.bg], priority: Math.max(20, topic.priority - 15),
  }));
  if (follow.length) must(await db.from("blog_topics").upsert(follow, { onConflict: "section,topic_en", ignoreDuplicates: true }), "queue follow-ups");
  console.log(`${status}: ${draft.en.title}${check.notes.length ? ` (${check.notes.join("; ")})` : ""}`);
  return status;
}

async function articles(db: SupabaseClient, section: "food" | "tricks") {
  const key = process.env.TINYFISH_API_KEY?.trim();
  if (!key) throw new Error("TINYFISH_API_KEY is required for research");
  const topics = await nextTopics(db, section, count);
  if (!topics.length) { console.log(`no queued ${section} topics`); return; }
  for (const topic of topics) {
    try {
      await writeOne(dryRun ? null : db, topic, key);
    } catch (err) {
      if (aiUnavailable(err)) { console.warn("AI is unavailable (credit, key or outage): stopping without using up topic attempts"); return; }
      const message = (err as Error).message.slice(0, 480);
      console.warn(`failed: ${topic.topic_en}: ${message}`);
      if (!dryRun) {
        must(await db.from("blog_topics").update({ attempts: topic.attempts + 1, last_error: message,
          status: topic.attempts + 1 >= 3 ? "failed" : "queued" }).eq("id", topic.id), "record failure");
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ maintenance
const INTERNAL_TITLE = /^(chore|ci|build|test|tests|docs|style|refactor|deps)(\(|:|!)/i;

async function github<T>(path: string): Promise<T> {
  const repo = process.env.GITHUB_REPOSITORY ?? "beezelbutt94/App";
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: { Accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub ${path}: ${res.status}`);
  return (await res.json()) as T;
}

interface PullRow { number: number; title: string; body: string | null; merged_at: string | null; base: { ref: string }; user: { login: string; type: string } | null; labels: { name: string }[] }

async function maintenance(db: SupabaseClient) {
  const since = Date.now() - 14 * 86_400_000;
  const pulls = (await github<PullRow[]>("/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=40"))
    .filter((p) => p.merged_at && Date.parse(p.merged_at) >= since && p.base.ref === "main")
    .filter((p) => p.user?.type !== "Bot" && !/dependabot/i.test(p.user?.login ?? ""))
    .filter((p) => !p.labels.some((l) => ["dependencies", "no-blog"].includes(l.name)) && !INTERNAL_TITLE.test(p.title))
    .sort((a, b) => Date.parse(a.merged_at!) - Date.parse(b.merged_at!));
  const refs = pulls.map((p) => `pr:${p.number}`);
  const done = new Set(refs.length ? (must(await db.from("blog_posts").select("source_ref").in("source_ref", refs), "posted") as { source_ref: string }[]).map((r) => r.source_ref) : []);
  let written = 0;
  for (const p of pulls) {
    if (done.has(`pr:${p.number}`) || written >= 3) continue;
    const files = (await github<{ filename: string }[]>(`/pulls/${p.number}/files?per_page=100`)).map((f) => f.filename);
    const change: MergedChange = { number: p.number, title: p.title, body: p.body ?? "", mergedAt: p.merged_at!, files };
    let note;
    try {
      note = await writeChangeNote(change);
    } catch (err) {
      if (aiUnavailable(err)) { console.warn("AI is unavailable: maintenance posts will be written on the next run"); return; }
      console.warn(`#${p.number}: ${(err as Error).message}`); continue;
    }
    const check = checkArticle({ section: "maintenance", foodCategory: null, bg: note.bg, en: note.en, citedUrls: [], research: [] });
    const status = !note.user_facing ? "withdrawn" : check.publish ? "published" : "review";
    const notes = note.user_facing ? check.notes : ["not user-facing: kept out of the blog", ...check.notes];
    const key = `change-${p.number}`;
    const common = { section: "maintenance", translation_key: key, food_category: null, tags: [note.kind === "fix" ? "fix" : note.kind === "feature" ? "feature" : "improvement"],
      sources: [], status, check_notes: notes, origin: "agent", source_ref: `pr:${p.number}`, agent_run: runRef,
      published_at: status === "published" ? p.merged_at : null };
    if (dryRun) { console.log(JSON.stringify({ pr: p.number, status, notes, bg: note.bg.title, en: note.en.title })); written++; continue; }
    must(await db.from("blog_posts").insert([
      { ...common, locale: "bg", slug: await freeSlug(db, "bg", bgSlug(note.bg.title)), title: note.bg.title, summary: note.bg.summary, body: body(note.bg) },
      { ...common, locale: "en", slug: await freeSlug(db, "en", enSlug(note.en.title)), title: note.en.title, summary: note.en.summary, body: body(note.en) },
    ]), `save note for #${p.number}`);
    console.log(`#${p.number} ${status}: ${note.en.title}`);
    written++;
  }
  if (!written) console.log("no new user-facing changes");
}

async function main() {
  const db = database();
  // Until the blog migration is applied, there is nothing to do: say so instead of failing every run.
  const probe = await db.from("blog_posts").select("id").limit(1);
  if (probe.error && /PGRST205|42P01|does not exist|could not find the table/i.test(`${probe.error.code} ${probe.error.message}`)) {
    console.log("::notice::The blog tables are not in the database yet (migration 20261113090000_blog_posts.sql). Nothing to do.");
    return;
  }
  if (task === "seed") return seed(db);
  if (task === "maintenance") return maintenance(db);
  if (task === "food" || task === "tricks") return articles(db, task);
  throw new Error("usage: run.ts seed|maintenance|food|tricks [n] [--dry-run]");
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
