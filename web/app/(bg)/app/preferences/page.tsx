import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";
import { changeHouseholdStock } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {title:"Домакинство, наличности и магазини | КоШиЯм"};
type P = {searchParams:Promise<{city?:string;notice?:string}>};
const notices:Record<string,string>={
  saved:"Промяната е запазена и ще бъде видима и в Android след синхронизация.",
  invalid:"Избраната стойност е невалидна или не е налична.",
  unavailable:"Настройките не са достъпни. Създай профил чрез приложението.",
  conflict:"Данните са променени от друго устройство. Презареди и повтори.",
  error:"Неуспешно записване. Опитай отново.",
  limit:"Избран е максималният брой продукти или магазини.",
};

function StockAction({kind,operation,id,label}:{
  kind:"pantry"|"store";operation:"add"|"remove";id:string;label:string;
}) {
  return <form action={changeHouseholdStock}>
    <input type="hidden" name="kind" value={kind}/>
    <input type="hidden" name="operation" value={operation}/>
    <input type="hidden" name="id" value={id}/>
    <button type="submit" className="btn secondary">{label}</button>
  </form>;
}
export default async function PreferencesPage({searchParams}:P) {
  const query=await searchParams;
  const notice=typeof query.notice==="string" ? query.notice : undefined;
  const city=(typeof query.city==="string" ? query.city : "").trim().slice(0,70).replace(/[%_]/g,"");
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  const {data:prefs,error:prefsError}=await db.from("preferences")
    .select("diet,budget_eur,timeframe_days,household_adults,household_children,allergies,pantry,preferred_store_ids")
    .eq("user_id",user.id).maybeSingle();
  const pantry:Array<string>=Array.isArray(prefs?.pantry)?prefs.pantry:[];
  const chosen:Array<string>=Array.isArray(prefs?.preferred_store_ids)?prefs.preferred_store_ids:[];
  const [stable,selectedStores,cityStores]=await Promise.all([
    db.from("ingredients").select("id,name_bg").eq("perishability","stable").order("name_bg").limit(150),
    chosen.length ? db.from("stores").select("id,name,city,chain_code").in("id",chosen) : Promise.resolve({data:[],error:null}),
    city.length>=2 ? db.from("stores").select("id,name,city,chain_code")
      .ilike("city",`%${city}%`).eq("is_active",true).order("name").limit(50)
      : Promise.resolve({data:[],error:null}),
  ]);
  const allStoreRows=[...(selectedStores.data??[]),...(cityStores.data??[])];
  const storeOptions=[...new Map(allStoreRows.map(s=>[s.id,s])).values()];
  const missingSelected=chosen.filter(id=>!storeOptions.some(store=>store.id===id));
  const available=(stable.data??[]).filter(i=>!pantry.includes(i.id));
  const pantryNames=new Map((stable.data??[]).map(i=>[i.id,i.name_bg]));

  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <p id="profile"><Link href="/app">← Моите менюта</Link></p>
    <p className="ks-eyebrow">НАСТРОЙКИ НА ДОМАШНОТО ПЛАНИРАНЕ</p><h1>Домакинство и наличности</h1><p className="note">Профилът и списъците се използват и от Android след успешна синхронизация. Промените се записват само през проверени действия.</p>
    {notice && notices[notice]&&<p role={notice==="saved"?"status":"alert"}>{notices[notice]}</p>}
    {prefsError&&<p role="alert">Неуспешно зареждане на настройките.</p>}
    {!prefs && <p>Нямаш записани предпочитания. Попълни ги в Android приложението.</p>}
    {prefs && <>
      <section className="block"><h2>Твоите настройки</h2>
        <div className="ks-guide-grid"><div className="ks-guide-card" id="budget"><h3>Седмично планиране</h3><p>Режим: {prefs.diet}</p><p>Бюджет: {prefs.budget_eur} €</p><p>Период: {prefs.timeframe_days} дни</p></div><div className="ks-guide-card" id="household"><h3>Членове на домакинството</h3><p>{prefs.household_adults} възрастни и {prefs.household_children} деца</p></div><div className="ks-guide-card" id="allergies"><h3>Алергени и безопасност</h3><p className="note">Проверявай оригиналните етикети и риска от кръстосано замърсяване.</p></div></div>
        
        <p>Алергени: {(prefs.allergies??[]).join(", ")||"Няма въведени"}</p>
        <p className="note">Промяната на диета, бюджет и алергии засега се прави в Android; няма да ги променяме без пълна валидация.</p>
      </section>
      <section className="block" id="pantry"><h2>Налични продукти вкъщи</h2>
        {stable.error&&<p role="alert">Каталогът със съставки не е достъпен.</p>}
        <ul className="ks-guide-grid">{pantry.map(id=><li key={id} className="ks-guide-card">
          <span>{pantryNames.get(id)??id}</span>{" "}
          <StockAction kind="pantry" operation="remove" id={id} label="Премахни"/>
        </li>)}</ul>
        <h3>Добави траен продукт</h3>
        <ul className="ks-guide-grid">{available.slice(0,50).map(i=><li className="ks-guide-card" key={i.id}>
          {i.name_bg}{" "}
          <StockAction kind="pantry" operation="add" id={i.id} label="Имам го"/>
        </li>)}</ul>
      </section>
      <section className="block"><h2>Предпочитани магазини (до 3)</h2>
        <form action="/app/preferences" method="GET" className="form">
          <label htmlFor="city-search">Търси магазини по град</label>
          <input id="city-search" name="city" defaultValue={city} minLength={2} maxLength={70} placeholder="Напр. Варна"/>
          <button type="submit">Покажи магазини</button>
        </form>
        {(selectedStores.error||cityStores.error)&&<p role="alert">Неуспешно зареждане на магазини.</p>}
        <ul className="ks-guide-grid">{storeOptions.map(s=><li key={s.id} className="ks-guide-card">
          {s.chain_code} — {s.name} ({s.city??"без град"}){" "}
          <StockAction kind="store" operation={chosen.includes(s.id)?"remove":"add"} id={s.id}
            label={chosen.includes(s.id)?"Премахни":"Избери"}/>
        </li>)}</ul>
        <ul>{missingSelected.map(id=><li key={id} className="card">
          Неактивен или недостъпен магазин: {id}{" "}
          <StockAction kind="store" operation="remove" id={id} label="Премахни"/>
        </li>)}</ul>
        <p className="note">Показани са избраните магазини и до 50 резултата от търсенето. Промените влизат в сила за следващите менюта.</p>
      </section>
    </>}
  </div></SiteShell>;
}
