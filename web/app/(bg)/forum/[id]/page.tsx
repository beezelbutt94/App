import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { createForumReply, reportForumContent } from "../actions";

export const dynamic = "force-dynamic";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export default async function ForumThread({params,searchParams}: {
  params: Promise<{id:string}>;searchParams:Promise<{notice?:string}>;
}) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  const db = await sessionClient();
  const {data:{user}}=await db.auth.getUser();
  const {data:post,error} = await db.from("forum_posts")
    .select("id,title,body,created_at").eq("id",id).eq("status","published").maybeSingle();
  if (error) throw new Error("Forum thread unavailable");
  if (!post) notFound();
  const {data:replies, error:repliesError} = await db.from("forum_replies")
    .select("id,body,created_at").eq("post_id",id).eq("status","published")
    .order("created_at",{ascending:true}).limit(100);
  const notice=(await searchParams).notice;
  return <SiteShell lang="bg"><div className="wrap" style={{paddingTop:32,paddingBottom:64}}>
    <p><Link href="/forum">← Форум</Link></p>
    <article><h1>{post.title}</h1><p>{post.body}</p>
      <small>{new Date(post.created_at).toLocaleDateString("bg-BG")}</small></article>
    {notice==="pending" && <p role="status">Отговорът очаква одобрение.</p>}
    {notice==="reported" && <p role="status">Сигналът е изпратен до модератор.</p>}
    {notice==="error" && <p role="alert">Заявката не бе приета. Провери ограниченията за изпращане.</p>}
    {notice==="invalid" && <p role="alert">Невалидни данни.</p>}
    <section className="block"><h2>Отговори</h2>
      {repliesError && <p role="alert">Отговорите не могат да се заредят.</p>}
      {(replies ?? []).map(r=><article className="card" key={r.id}>
        <p>{r.body}</p><small>{new Date(r.created_at).toLocaleDateString("bg-BG")}</small>
        {user && <details><summary>Сигнал за отговора</summary>
          <form action={reportForumContent} className="form">
            <input type="hidden" name="post_id" value={id}/>
            <input type="hidden" name="reply_id" value={r.id}/>
            <label htmlFor={`report-${r.id}`}>Причина за сигнала</label>
            <textarea id={`report-${r.id}`} name="reason" minLength={10} maxLength={2000} required/>
            <button type="submit">Изпрати сигнал</button>
          </form>
        </details>}
      </article>)}
    </section>
    <section className="block"><h2>Добави отговор</h2>
      {user ? <form action={createForumReply} className="form">
        <input type="hidden" name="post_id" value={id}/>
        <label htmlFor="reply-body">Твоят отговор</label>
        <textarea id="reply-body" name="body" minLength={2} maxLength={5000} rows={4} required/>
        <button type="submit">Изпрати за одобрение</button>
      </form> : <p><Link href="/app/login">Влез</Link>, за да отговориш.</p>}
    </section>
    {user && <section className="block"><h2>Сигнал към модератор</h2>
      <form action={reportForumContent} className="form">
        <input type="hidden" name="post_id" value={id}/>
        <label htmlFor="thread-report">Какъв е проблемът с темата?</label>
        <textarea id="thread-report" name="reason" minLength={10} maxLength={2000} required/>
        <button type="submit">Изпрати сигнал</button>
      </form>
    </section>}
  </div></SiteShell>;
}
