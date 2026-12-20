import { SiteShell } from "@/components/SiteShell";
import { parseBrochure, sofiaToday } from "@/lib/brochures";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Видеа и брошури от магазини",
  description: "Разгледай публикуваните видеа и брошури и отвори оригиналния източник, за да провериш срока на офертата.",
  alternates: { canonical: "/media" },
};
export default async function MediaGallery() {
  const db=await sessionClient();
  const today = sofiaToday();
  const {data:rows,error}=await db.from("media_library")
    .select("id,kind,title,description,source_label,source_url,valid_from,valid_to")
    .eq("status","published")
    .or("valid_from.is.null,valid_from.lte." + today)
    .or("valid_to.is.null,valid_to.gte." + today)
    .order("created_at",{ascending:false}).limit(80);
  const assets = (rows ?? []).filter(asset => {
    if (asset.kind !== "video" && asset.kind !== "brochure") return false;
    if (asset.kind === "brochure" && (!asset.valid_from || !asset.valid_to)) return false;
    if ((asset.valid_from && asset.valid_from > today) || (asset.valid_to && asset.valid_to < today)) return false;
    try {
      const url = new URL(asset.source_url);
      return url.protocol === "https:" && !url.username && !url.password && !url.port;
    } catch {
      console.warn("Invalid media URL excluded");
      return false;
    }
  });
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p className="ks-eyebrow">ИЗТОЧНИЦИ И ПРЕДЛОЖЕНИЯ</p><h1>Видеа и брошури</h1>
    <p>Съдържание от посочени източници. Системата показва само публикувани и все още валидни брошури.</p>
    {error&&<p role="alert">Съдържанието временно не може да се зареди.</p>}
    {!error&&assets?.length===0&&<p>Все още няма одобрени публикации.</p>}
    <div className="ks-guide-grid">{(assets??[]).map(a=><article className="ks-guide-card" key={a.id}>
      <h2>{a.title}</h2><p>{a.description}</p>
      <p>Тип: {a.kind==="video"?"Видео":"Брошура"}</p>
      {a.kind === "brochure" && !parseBrochure(a, today)?.validFrom
        ? <p>Периодът не е потвърден. Провери източника.</p>
        : a.valid_from && <p>Валидност: {a.valid_from} — {a.valid_to??"без край"}</p>}
      <a href={a.source_url} rel="noopener noreferrer" target="_blank">Източник: {a.source_label}</a>
    </article>)}</div>
    <p className="note">Провери цените и сроковете при самия търговец преди покупка.</p>
  </div></SiteShell>;
}
