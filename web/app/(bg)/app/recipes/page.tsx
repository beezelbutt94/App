import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { savePersonalRecipeDraft } from "./actions";

export const dynamic="force-dynamic";
export const metadata={title:"Моята книга с рецепти | КоШиЯм"};
type Props={searchParams:Promise<{notice?:string}>};
const notices:Record<string,string>={
  invalid:"Провери заглавието и линка. При ръчно въвеждане добави съставки или стъпки.",
  saved:"Рецептата е запазена като лична чернова за преглед.",
  error:"Неуспешно записване. Моля опитай отново.",
  unavailable:"Книгата с рецепти временно не е достъпна.",
  limit:"Достигнат е лимитът от 200 лични чернови.",
};
export default async function RecipeBook({searchParams}:Props){
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if(authError||!user)redirect("/app/login");
  const query=await searchParams;
  const {data,error}=await db.from("personal_recipe_drafts")
    .select("id,title,source_url,ingredients_text,instructions_text,status,allergy_verification,created_at")
    .eq("owner_id",user.id).order("created_at",{ascending:false}).limit(200);
  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p><Link href="/app">← Моят ден</Link></p>
    <p className="ks-eyebrow">МОИ РЕЦЕПТИ · ЛИЧНО ПРОСТРАНСТВО</p><h1>Моята книга с рецепти</h1>
    <p className="note">Запази рецепта от линк или въведи своя. Рецептите остават лични. Добавеният линк се записва за проверка — автоматично извличане на съставките все още не е включено.</p>
    {query.notice&&notices[query.notice]&&<p role={query.notice==="saved"?"status":"alert"}>{notices[query.notice]}</p>}
    <section className="block">
      <h2>Добави рецепта</h2>
      <form action={savePersonalRecipeDraft} className="form">
        <label htmlFor="recipe-name">Име на рецептата</label>
        <input id="recipe-name" name="title" minLength={2} maxLength={240} required placeholder="Напр. Печено пиле с картофи"/>
        <label htmlFor="recipe-url">Линк към рецептата (по избор)</label>
        <input id="recipe-url" name="source_url" type="url" maxLength={2048} placeholder="https://..."/>
        <label htmlFor="recipe-ingredients">Съставки (ако ги въвеждаш ръчно)</label>
        <textarea id="recipe-ingredients" name="ingredients_text" maxLength={12000} rows={4} placeholder="Продукт и количество на отделен ред"/>
        <label htmlFor="recipe-steps">Начин на приготвяне</label>
        <textarea id="recipe-steps" name="instructions_text" maxLength={12000} rows={4}/>
        <button type="submit">Запази в моята книга</button>
      </form>
      <p className="note">Внесените рецепти не се използват за автоматична замяна на ястия, докато не бъдат проверени мерните единици, хранителните стойности, алергените и цените.</p>
    </section>
    <section className="block">
      <h2>Моите рецепти</h2>
      {error&&<p role="alert" className="alert">Неуспешно зареждане на личните рецепти.</p>}
      {(data??[]).length===0?<p>Все още нямаш лични рецепти.</p>:
        <div className="ks-guide-grid">{(data??[]).map(row=><article className="ks-guide-card" key={row.id}>
          <h3>{row.title}</h3><p className="note">Лична чернова · Алергените не са проверени</p>
          {row.source_url&&<p><a href={row.source_url} target="_blank" rel="noopener noreferrer">Отвори оригиналната рецепта</a></p>}
          {row.ingredients_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.ingredients_text.slice(0,600)}</p>}
          {row.instructions_text&&<p style={{whiteSpace:"pre-wrap"}}>{row.instructions_text.slice(0,600)}</p>}
        </article>)}</div>}
    </section>
  </div></SiteShell>;
}
