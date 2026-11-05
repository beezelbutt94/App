import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Видеа и брошури | КоШиЯм" };
export default async function MediaGallery() {
  const db=await sessionClient();
  const {data:assets,error}=await db.from("media_library")
    .select("id,kind,title,description,source_label,source_url,valid_from,valid_to")
    .eq("status","published").order("created_at",{ascending:false}).limit(80);
  return <SiteShell lang="bg"><div className="wrap" style={{paddingTop:32,paddingBottom:64}}>
    <h1>Видеа и брошури</h1>
    <p>Съдържание от посочени източници. Системата показва само публикувани и все още валидни брошури.</p>
    {error&&<p role="alert">Съдържанието временно не може да се зареди.</p>}
    {!error&&assets?.length===0&&<p>Все още няма одобрени публикации.</p>}
    <div className="grid3">{(assets??[]).map(a=><article className="card" key={a.id}>
      <h2>{a.title}</h2><p>{a.description}</p>
      <p>Тип: {a.kind==="video"?"Видео":"Брошура"}</p>
      {a.valid_from&&<p>Валидност: {a.valid_from} — {a.valid_to??"без край"}</p>}
      <a href={a.source_url} rel="noopener noreferrer" target="_blank">Източник: {a.source_label}</a>
    </article>)}</div>
    <p className="note">Провери цените и сроковете при самия търговец преди покупка.</p>
  </div></SiteShell>;
}
