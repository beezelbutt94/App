import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";
import { FOOD_CATEGORIES, isFoodCategory, safeSourceUrl } from "@/lib/blog";
import { setBlogStatus } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Blog | KoShiYam" };

type Row = { translation_key: string; locale: string; slug: string; section: string; title: string; summary: string; status: string;
  check_notes: string[] | null; origin: string; food_category: string | null; sources: { title?: string; url?: string; publisher?: string }[] | null;
  published_at: string | null; created_at: string; agent_run: string | null };
type Topic = { section: string; status: string; food_category: string | null; topic_en: string; priority: number; last_error: string | null };
const TABS = { review: "Waiting for review", published: "Published", withdrawn: "Withdrawn" } as const;
const SECTION = { maintenance: "Maintenance", tricks: "Tricks", food: "Know your food" } as Record<string, string>;
const NOTICE: Record<string, string> = { published: "Published (both languages).", withdrawn: "Withdrawn from the blog.", review: "Moved back to review.",
  error: "Could not change the status. Check that the blog migration is applied.", invalid: "Invalid request." };

export default async function AdminBlog({ searchParams }: { searchParams: Promise<{ tab?: string; notice?: string }> }) {
  await requireAdmin();
  const params = await searchParams;
  const tab = (Object.keys(TABS).includes(params.tab ?? "") ? params.tab : "review") as keyof typeof TABS;
  const db = await sessionClient();
  const [{ data: rows, error }, { data: topics }] = await Promise.all([
    db.from("blog_posts").select("translation_key,locale,slug,section,title,summary,status,check_notes,origin,food_category,sources,published_at,created_at,agent_run")
      .order("created_at", { ascending: false }).limit(600),
    db.from("blog_topics").select("section,status,food_category,topic_en,priority,last_error").order("priority", { ascending: false }).limit(400),
  ]);
  const all = (rows ?? []) as Row[];
  const byKey = new Map<string, Row[]>();
  for (const r of all) byKey.set(r.translation_key, [...(byKey.get(r.translation_key) ?? []), r]);
  const articles = [...byKey.values()].map((v) => ({ bg: v.find((r) => r.locale === "bg"), en: v.find((r) => r.locale === "en"), any: v[0]! }));
  const counts = { review: 0, published: 0, withdrawn: 0 } as Record<string, number>;
  for (const a of articles) counts[a.any.status] = (counts[a.any.status] ?? 0) + 1;
  const shown = articles.filter((a) => a.any.status === tab);
  const queue = (topics ?? []) as Topic[];
  const queued = queue.filter((t) => t.status === "queued");
  const failed = queue.filter((t) => t.status === "failed");
  const coverage = new Map<string, number>();
  for (const a of articles) if (a.any.section === "food" && a.any.status === "published" && a.any.food_category) coverage.set(a.any.food_category, (coverage.get(a.any.food_category) ?? 0) + 1);
  return <main className="wrap admin" id="main-content">
    <p><Link href="/admin">← Admin dashboard</Link></p>
    <h1>Blog</h1>
    <p>The agents write <strong>maintenance notes</strong> after every merged change, a <strong>know-your-food</strong> article on Monday, Wednesday and Friday,
      and a <strong>tricks</strong> article on Tuesday (workflow “Blog agents”). An article goes live by itself only when every automatic check passes;
      otherwise it waits here. Publishing or withdrawing changes both languages and is recorded in the audit log.</p>
    {error && <p role="alert">The blog tables cannot be read. Apply the migration <code>20261113090000_blog_posts.sql</code>; until then the site shows the shipped articles.</p>}
    {params.notice && NOTICE[params.notice] && <p role={params.notice === "error" || params.notice === "invalid" ? "alert" : "status"}>{NOTICE[params.notice]}</p>}
    <nav className="catalog-tabs" aria-label="Article status">{(Object.keys(TABS) as (keyof typeof TABS)[]).map((k) =>
      <Link key={k} href={`/admin/blog?tab=${k}`} aria-current={k === tab ? "page" : undefined} className="btn secondary">{TABS[k]} ({counts[k] ?? 0})</Link>)}
    </nav>
    <section className="block">
      {shown.length === 0 ? <p>Nothing here.</p> : <ul>{shown.map(({ bg, en, any }) => {
        const cat = isFoodCategory(any.food_category) ? FOOD_CATEGORIES[any.food_category] : null;
        return <li key={any.translation_key} className="card">
          <p className="note">{SECTION[any.section] ?? any.section}{cat ? ` · ${cat.emoji} ${cat.en}` : ""} · {any.origin} · created {any.created_at.slice(0, 16).replace("T", " ")}
            {any.published_at ? ` · published ${any.published_at.slice(0, 10)}` : ""}</p>
          <h3>{en?.title ?? bg?.title}</h3>
          {bg && <p lang="bg"><strong>BG:</strong> {bg.title} — {bg.summary}</p>}
          {en && <p><strong>EN:</strong> {en.summary}</p>}
          {(any.check_notes ?? []).length > 0 && <div role="note"><strong>Why it waits:</strong><ul>{any.check_notes!.map((n) => <li key={n}>{n}</li>)}</ul></div>}
          {(any.sources ?? []).length > 0 && <details><summary>Sources ({any.sources!.length})</summary><ul>{any.sources!.map((s, i) => {
            const url = safeSourceUrl(s.url);
            return <li key={i}>{url ? <a href={url} target="_blank" rel="noopener noreferrer nofollow">{s.title ?? url}</a> : "invalid link"} — {s.publisher}</li>;
          })}</ul></details>}
          <p>{bg && any.status === "published" && <a href={`/blog/${bg.slug}`} target="_blank" rel="noopener">Open BG</a>}{" "}
            {en && any.status === "published" && <a href={`/en/blog/${en.slug}`} target="_blank" rel="noopener">Open EN</a>}
            {any.agent_run && /^https:\/\/github\.com\//.test(any.agent_run) && <> · <a href={any.agent_run} target="_blank" rel="noopener noreferrer">Agent run</a></>}</p>
          <div className="platform-actions">
            {(["published", "review", "withdrawn"] as const).filter((s) => s !== any.status).map((s) =>
              <form key={s} action={setBlogStatus} style={{ display: "inline" }}>
                <input type="hidden" name="translation_key" value={any.translation_key}/><input type="hidden" name="status" value={s}/><input type="hidden" name="back" value={tab}/>
                <button className={s === "published" ? "btn" : "btn secondary"} type="submit">{s === "published" ? "Publish" : s === "withdrawn" ? "Withdraw" : "Back to review"}</button>
              </form>)}
          </div>
        </li>;
      })}</ul>}
    </section>
    <section className="block"><h2>Research queue</h2>
      <p>{queued.length} topics queued, {failed.length} gave up after three attempts. Food categories take turns; inside a category the most-searched question goes first.</p>
      <h3>Know-your-food coverage (published articles)</h3>
      <ul className="admin-chips">{Object.entries(FOOD_CATEGORIES).map(([k, c]) => <li key={k}>{c.emoji} {c.en}: <strong>{coverage.get(k) ?? 0}</strong></li>)}</ul>
      <details><summary>Next 15 topics</summary><ol>{queued.slice(0, 15).map((t) => <li key={t.section + t.topic_en}>[{t.section}{t.food_category ? `/${t.food_category}` : ""}, {t.priority}] {t.topic_en}</li>)}</ol></details>
      {failed.length > 0 && <details><summary>Failed topics</summary><ul>{failed.map((t) => <li key={t.topic_en}>{t.topic_en}: {t.last_error}</li>)}</ul></details>}
    </section>
  </main>;
}
