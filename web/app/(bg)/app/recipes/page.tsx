import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { toggleRecipePin } from "./actions";
import { AddRecipeDialog } from "./AddRecipeDialog";
import LegacyRecipeBook from "./LegacyRecipeBook";

export const dynamic="force-dynamic";
export const metadata={title:"Моята книга с рецепти | КоШиЯм"};
type Props={searchParams:Promise<{notice?:string;tab?:string}>};
const notices:Record<string,string>={
  invalid:"Провери името, времето, порциите и линка. При ръчно въвеждане добави съставки или стъпки.",
  saved:"Рецептата е запазена като лична чернова за преглед.",
  error:"Неуспешно записване. Опитай отново.",
  unavailable:"Книгата с рецепти временно не е достъпна.",
  limit:"Достигнат е лимитът от 200 лични чернови.",
};
export default async function RecipeBook({searchParams}:Props) {
  // Catalog tables are not deployed in production yet. Never expose incomplete UI by default.
  if (process.env.RECIPE_BOOK_V2 !== "enabled") return <LegacyRecipeBook searchParams={searchParams}/>;
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if(authError||!user)redirect("/app/login");
  const query=await searchParams;
  const tab=query.tab==="mine"?"mine":"pinned";
  const [mineRes,pinsRes,catalogRes]=await Promise.all([
    db.from("personal_recipe_drafts")
      .select("id,title,source_url,ingredients_text,instructions_text,prep_minutes,servings,status,allergy_verification,created_at")
      .eq("owner_id",user.id).order("created_at",{ascending:false}).limit(200),
    db.from("recipe_pins").select("recipe_id").eq("owner_id",user.id).limit(200),
    db.from("recipe_versions")
      .select("recipe_id,title_bg,prep_minutes,cook_minutes,meal_types,version_no")
      .not("published_at","is",null).eq("cuisine","bulgarian")
      .order("version_no",{ascending:false}).limit(100),
  ]);
  const pins=new Set((pinsRes.data??[]).map(x=>x.recipe_id));
  // Fetch pinned versions separately: pins outside the first catalog page must not disappear.
  const pinnedRes=pins.size?await db.from("recipe_versions")
    .select("recipe_id,title_bg,prep_minutes,cook_minutes,meal_types,version_no")
    .in("recipe_id",[...pins]).not("published_at","is",null)
    .order("version_no",{ascending:false}).limit(200):null;
  const latestById=<T extends {recipe_id:string}>(rows:readonly T[])=>{
    const out=new Map<string,T>();
    for(const row of rows)if(!out.has(row.recipe_id))out.set(row.recipe_id,row);
    return [...out.values()];
  };
  const published=latestById(catalogRes.data??[]);
  const pinned=latestById(pinnedRes?.data??[]).filter(row=>pins.has(row.recipe_id));
  const errors=Boolean(mineRes.error||pinsRes.error||catalogRes.error||pinnedRes?.error);
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p><Link href="/app">← Моят ден</Link></p>
    <h1>Моята книга с рецепти</h1>
    <p className="note">Твоите запазени рецепти и собствените ти рецепти са отделни. Личните чернови не се включват автоматично в генерираните менюта.</p>
    <AddRecipeDialog/>
    {query.notice&&notices[query.notice]&&<p role={query.notice==="saved"?"status":"alert"}>{notices[query.notice]}</p>}
    {errors&&<p role="alert" className="alert">Част от рецептите не могат да се заредят. Провери дали новите миграции са приложени.</p>}
    <nav aria-label="Раздели в книгата с рецепти" style={{display:"flex",gap:16,margin:"1rem 0",flexWrap:"wrap"}}>
      <Link href="/app/recipes?tab=pinned" aria-current={tab==="pinned"?"page":undefined}><strong>Закачени рецепти ({pins.size})</strong></Link>
      <Link href="/app/recipes?tab=mine" aria-current={tab==="mine"?"page":undefined}><strong>Моите рецепти ({(mineRes.data??[]).length})</strong></Link>
    </nav>
    {tab==="mine"?<section className="block" aria-labelledby="mine-heading">
      <h2 id="mine-heading">Моите рецепти</h2>
      {(mineRes.data??[]).length===0?<p>Все още нямаш лични рецепти. Използвай „Добави своя рецепта“.</p>:
        <div className="grid3">{(mineRes.data??[]).map(row=><article className="card" key={row.id}>
          <h3>{row.title}</h3><p className="note">Лична чернова · Необходими са проверки на алергени и количества</p>
          <p>{row.prep_minutes} мин · {row.servings} порции</p>
          {row.source_url&&<p><a href={row.source_url} target="_blank" rel="noopener noreferrer">Оригинален източник</a></p>}
          {row.ingredients_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.ingredients_text.slice(0,600)}</p>}
          {row.instructions_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.instructions_text.slice(0,600)}</p>}
        </article>)}</div>}
    </section>:<>
      <section className="block" aria-labelledby="pinned-heading">
        <h2 id="pinned-heading">Закачени рецепти</h2>
        {!pinned.length?<p>Нямаш закачени рецепти. Избери някоя от наличните по-долу.</p>:
          <div className="grid3">{pinned.map(row=><article className="card" key={row.recipe_id}>
            <h3>{row.title_bg}</h3><p>{row.prep_minutes+row.cook_minutes} мин</p>
            <form action={toggleRecipePin}><input type="hidden" name="recipe_id" value={row.recipe_id}/><input type="hidden" name="mode" value="unpin"/><button type="submit" aria-label={`Премахни закачането на ${row.title_bg}`}>Откачи</button></form>
          </article>)}</div>}
      </section>
      <section className="block" aria-labelledby="catalog-heading">
        <h2 id="catalog-heading">Добави от каталога</h2>
        <p className="note">Само публикувани рецепти. Показват се първите налични записи; закачането не променя общия каталог.</p>
        <div className="grid3">{published.filter(row=>!pins.has(row.recipe_id)).slice(0,30).map(row=><article className="card" key={row.recipe_id}>
          <h3>{row.title_bg}</h3><p className="note">{row.prep_minutes+row.cook_minutes} мин</p>
          <form action={toggleRecipePin}><input type="hidden" name="recipe_id" value={row.recipe_id}/><input type="hidden" name="mode" value="pin"/><button type="submit" aria-label={`Закачи ${row.title_bg}`}>Закачи рецептата</button></form>
        </article>)}</div>
      </section>
    </>}
  </div></SiteShell>;
}
