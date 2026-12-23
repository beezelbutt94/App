import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Видеа",
  description: "Разгледай публикуваните видеа и отвори оригиналния източник.",
  alternates: { canonical: "/media" },
};
export default async function MediaGallery() {
  const db=await sessionClient();
  const {data:assets,error}=await db.from("media_library")
    .select("id,title,description,source_label,source_url")
    .eq("status","published").eq("kind","video").order("created_at",{ascending:false}).limit(80);
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p className="ks-eyebrow">ОТ ПОСОЧЕНИ ИЗТОЧНИЦИ</p><h1>Видеа</h1>
    <p>Показваме само публикувани видеа. Всяко води към оригиналния си източник.</p>
    {error&&<p role="alert">Съдържанието временно не може да се зареди.</p>}
    {!error&&assets?.length===0&&<p>Все още няма одобрени публикации.</p>}
    <div className="ks-guide-grid">{(assets??[]).map(a=><article className="ks-guide-card" key={a.id}>
      <h2>{a.title}</h2><p>{a.description}</p>
      <a href={a.source_url} rel="noopener noreferrer" target="_blank">Източник: {a.source_label}</a>
    </article>)}</div>
  </div></SiteShell>;
}
