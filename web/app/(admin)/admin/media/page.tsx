import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { sessionClient } from "@/lib/supabase";
import { moderateEditorialAsset, submitEditorialAsset } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editorial Media | KoShiYam" };

export default async function AdminMedia({searchParams}: {
  searchParams:Promise<{notice?:string}>;
}) {
  await requireAdmin("catalog.review");
  const db=await sessionClient();
  const {data:assets,error}=await db.from("media_library")
    .select("id,kind,title,source_label,source_url,valid_from,valid_to,status")
    .order("created_at",{ascending:false}).limit(100);
  const notice=(await searchParams).notice;
  return <main className="wrap admin" id="main-content">
    <p><Link href="/admin">← Admin dashboard</Link></p>
    <h1>Videos & Brochures</h1>
    <p>Само администратор може да публикува. Брошурите изискват валиден период и автоматично се скриват след изтичането му.</p>
    {error && <p role="alert">Медийните записи не могат да се прочетат.</p>}
    {notice==="draft"&&<p role="status">Черновата е създадена. Публикувай след проверка.</p>}
    {notice==="saved"&&<p role="status">Статусът е актуализиран.</p>}
    {notice==="error"&&<p role="alert">Грешка при запис. Провери разрешенията.</p>}
    {notice==="invalid"&&<p role="alert">Невалидни данни или източник.</p>}
    <section className="block"><h2>Ново съдържание</h2>
      <form action={submitEditorialAsset} className="form">
        <label htmlFor="media-kind">Тип</label>
        <select id="media-kind" name="kind" required>
          <option value="video">Видео</option><option value="brochure">Брошура</option>
        </select>
        <label htmlFor="media-title">Заглавие</label>
        <input id="media-title" name="title" minLength={5} maxLength={180} required/>
        <label htmlFor="media-description">Описание</label>
        <textarea id="media-description" name="description" maxLength={3000}/>
        <label htmlFor="media-source">Име на източника</label>
        <input id="media-source" name="source_label" minLength={2} maxLength={150} required/>
        <label htmlFor="media-url">Официален HTTPS адрес</label>
        <input id="media-url" name="source_url" type="url" pattern="https://.*" required/>
        <label htmlFor="media-start">Валидност от (задължително за брошури)</label>
        <input id="media-start" name="valid_from" type="date"/>
        <label htmlFor="media-end">Валидност до (задължително за брошури)</label>
        <input id="media-end" name="valid_to" type="date"/>
        <button type="submit">Запази като чернова</button>
      </form>
    </section>
    <section className="block"><h2>Управление на съдържанието</h2>
      <ul>{(assets??[]).map(a=><li key={a.id} className="card">
        <h3>{a.title} ({a.kind})</h3>
        <p>Статус: {a.status} · Източник: <a href={a.source_url} target="_blank" rel="noopener noreferrer">{a.source_label}</a></p>
        {a.valid_from&&<p>Валидност: {a.valid_from} — {a.valid_to??"без край"}</p>}
        <form action={moderateEditorialAsset}>
          <input type="hidden" name="id" value={a.id}/>
          <label htmlFor={`asset-status-${a.id}`}>Статус</label>
          <select id={`asset-status-${a.id}`} name="status" defaultValue={a.status}>
            <option value="draft">Чернова</option><option value="published">Публикувано</option><option value="archived">Архив</option>
          </select>
          <button type="submit">Запази статуса</button>
        </form>
      </li>)}</ul>
    </section>
  </main>;
}
