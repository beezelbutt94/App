import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";
import { hideReportedContent, moderateCommunity } from "./actions";
export const dynamic = "force-dynamic";
export const metadata = { title: "Community Moderation | KoShiYam" };

function ModerationRow({id, table, content, statuses}: {
  id:string;table:string;content:string;statuses:string[];
}) {
  return <li className="card">
    <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{content}</p>
    <form action={moderateCommunity}>
      <input type="hidden" name="id" value={id}/>
      <input type="hidden" name="table" value={table}/>
      <label htmlFor={`moderate-${table}-${id}`}>Решение на модератора</label>
      <select id={`moderate-${table}-${id}`} name="status" required>
        {statuses.map(s=><option key={s} value={s}>{s}</option>)}
      </select>
      <button type="submit">Приложи решението</button>
    </form>
  </li>;
}
export default async function CommunityModeration({searchParams}: {
  searchParams:Promise<{notice?:string}>;
}) {
  await requireAdmin("community.moderate");
  const db=await sessionClient();
  const [posts,replies,reports]=await Promise.all([
    db.from("forum_posts").select("id,title,body").eq("status","pending").order("created_at").limit(50),
    db.from("forum_replies").select("id,post_id,body").eq("status","pending").order("created_at").limit(50),
    db.from("forum_reports").select("id,reason,post_id,reply_id").eq("status","open").order("created_at").limit(50),
  ]);
  const bad=posts.error||replies.error||reports.error;
  const notice=(await searchParams).notice;
  return <main className="wrap admin" id="main-content">
    <p><Link href="/admin">← Admin dashboard</Link></p>
    <h1>Forum moderation</h1>
    <p>Публикации, отговори и сигнали се обработват от потвърден администратор. Нищо не се публикува автоматично.</p>
    {bad && <p role="alert">Някои данни не са достъпни — провери RLS миграцията и правата.</p>}
    {notice==="saved" && <p role="status">Действието е записано.</p>}
    {notice==="error" && <p role="alert">Неуспешно записване. Провери правата и повтори.</p>}
    {notice==="partial" && <p role="alert">Съдържанието е скрито, но сигналът не беше затворен. Провери опашката.</p>}
    <section className="block"><h2>Очакващи публикации ({posts.data?.length??0})</h2>
      <ul>{(posts.data??[]).map(p=><ModerationRow key={p.id} id={p.id}
        table="forum_posts" content={p.title+"\n"+p.body} statuses={["published","hidden"]}/>)}</ul>
    </section>
    <section className="block"><h2>Очакващи отговори ({replies.data?.length??0})</h2>
      <ul>{(replies.data??[]).map(p=><ModerationRow key={p.id} id={p.id}
        table="forum_replies" content={p.body} statuses={["published","hidden"]}/>)}</ul>
    </section>
    <section className="block"><h2>Сигнали към модератор ({reports.data?.length??0})</h2>
      <ul>{(reports.data??[]).map(p=><ModerationRow key={p.id} id={p.id}
        table="forum_reports" content={p.reason} statuses={["reviewed","dismissed"]}/>)}</ul>
      <h3>Скрий съдържание, за което има сигнал</h3>
      <ul>{(reports.data??[]).filter(r=>r.post_id||r.reply_id).map(r=><li key={r.id} className="card">
        <p>{r.reason}</p>
        <p>Цел: {r.reply_id?"Отговор":"Тема"} · {r.reply_id??r.post_id}</p>
        <form action={hideReportedContent}>
          <input type="hidden" name="report_id" value={r.id}/>
          <button type="submit">Скрий съдържанието и отбележи сигнала като разгледан</button>
        </form>
      </li>)}</ul>
    </section>
  </main>;
}
