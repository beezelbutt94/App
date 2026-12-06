import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Видеа и брошури от магазини",
  description: "Виж публикувани видеа и отвори каталога с официалните брошури на магазините.",
  alternates: { canonical: "/media" },
};

export default async function MediaGallery() {
  const db = await sessionClient();
  // Only the brochure catalogue interprets retailer URLs and validity evidence.
  const {data, error} = await db.from("media_library")
    .select("id,kind,title,description,source_label,source_url")
    .eq("status","published").eq("kind","video").order("created_at",{ascending:false}).limit(80);
  const videos = (data ?? []).filter(a => {
    if (a.kind !== "video") return false;
    try {
      const u = new URL(a.source_url);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch { return false; }
  });
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <h1>Видеа и брошури</h1>
    <p><Link className="ks-signup" href="/broshuri">Виж брошурите на магазините</Link></p>
    <p>Провери цените и сроковете в оригиналната брошура преди покупка.</p>
    <h2>Видеа</h2>
    {error && <p role="alert">Видеата временно не могат да се заредят.</p>}
    {!error && videos.length === 0 && <p>Все още няма публикувани видеа.</p>}
    <div className="ks-guide-grid">{videos.map(a => <article className="ks-guide-card" key={a.id}>
      <h3>{a.title}</h3><p>{a.description}</p>
      <a href={a.source_url} rel="noopener noreferrer" target="_blank">Виж видеото · {a.source_label}</a>
    </article>)}</div>
  </div></SiteShell>;
}
