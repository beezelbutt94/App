import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { createForumPost } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Форум за българска кухня и семейно меню",
  description: "Обсъждай рецепти, седмични менюта и пазаруване с общността на КоШиЯм.",
  alternates: { canonical: "/forum" },
};

export default async function ForumHome({ searchParams }: {
  searchParams: Promise<{notice?: string}>;
}) {
  const db = await sessionClient();
  const { data: { user } } = await db.auth.getUser();
  const { data: posts, error } = await db.from("forum_posts")
    .select("id,title,body,created_at").eq("status", "published")
    .order("created_at", { ascending: false }).limit(40);
  const notice = (await searchParams).notice;
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p className="ks-eyebrow">ОБЩНОСТ · БЪЛГАРСКА КУХНЯ</p><h1>Форум на КоШиЯм</h1>
    <p>Обсъждане на менюта, пазаруване и рецепти. Публикациите и отговорите се преглеждат от модератор преди публикуване.</p>
    {notice === "pending" && <p role="status">Получено. Съдържанието очаква одобрение.</p>}
    {notice === "error" && <p role="alert">Неуспешно изпращане. Опитай по-късно или провери честотата на публикациите.</p>}
    {notice === "invalid" && <p role="alert">Провери заглавието и текста.</p>}
    <section className="block"><h2>Последни теми</h2>
      {error && <p role="alert">Форумът временно не е достъпен.</p>}
      {!error && posts?.length === 0 && <p>Все още няма одобрени теми.</p>}
      <ul className="ks-guide-grid">{(posts ?? []).map(post => <li key={post.id}>
        <article className="ks-guide-card"><h3><Link href={`/forum/${post.id}`}>{post.title}</Link></h3>
          <p>{post.body.slice(0,400)}{post.body.length>400 ? "…" : ""}</p>
          <small>{new Date(post.created_at).toLocaleDateString("bg-BG")}</small>
        </article>
      </li>)}</ul>
    </section>
    <section className="block"><h2>Нова тема</h2>
      {user ? <form action={createForumPost} className="form">
        <label htmlFor="forum-title">Заглавие (5–160 знака)</label>
        <input id="forum-title" name="title" type="text" minLength={5} maxLength={160} required />
        <label htmlFor="forum-body">Текст (10–10 000 знака)</label>
        <textarea id="forum-body" name="body" minLength={10} maxLength={10000} rows={6} required />
        <button type="submit">Изпрати за одобрение</button>
      </form> : <p>За нова тема <Link href="/app/login">влез в профила си</Link>.</p>}
    </section>
  </div></SiteShell>;
}
