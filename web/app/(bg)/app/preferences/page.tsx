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
  kind:"pantry"|"store"|"food";operation:"add"|"remove";id:string;label:string;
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
    .select("diet,budget_eur,timeframe_days,household_adults,household_children,allergies,pantry,preferred_ingredients,preferred_store_ids")
    .eq("user_id",user.id).maybeSingle();
  const pantry:Array<string>=Array.isArray(prefs?.pantry)?prefs.pantry:[];
  const foods:Array<string>=Array.isArray(prefs?.preferred_ingredients)?prefs.preferred_ingredients:[];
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
  const {data:allFoods,error:foodsError}=await db.from("ingredients").select("id,name_bg").order("name_bg").limit(300);
  const foodNames=new Map((allFoods??[]).map(i=>[i.id,i.name_bg]));

  return <SiteShell lang="bg"><div className="wrap" style={{paddingTop:32,paddingBottom:64}}>
    <p><Link href="/app">← Моите менюта</Link></p>
    <h1>Домакинство и наличности</h1>
    {notice && notices[notice]&&<p role={notice==="saved"?"status":"alert"}>{notices[notice]}</p>}
    {prefsError&&<p role="alert">Неуспешно зареждане на настройките.</p>}
    {!prefs && <p>Нямаш записани предпочитания. Попълни ги в Android приложението.</p>}
    {prefs && <>
      <section className="block"><h2>Твоите настройки</h2>
        <p>Режим: {prefs.diet} · Бюджет: {prefs.budget_eur} € · Период: {prefs.timeframe_days} дни</p>
        <p>Домакинство: {prefs.household_adults} възрастни и {prefs.household_children} деца</p>
        <p>Алергени: {(prefs.allergies??[]).join(", ")||"Няма въведени"}</p>
        <p className="note">Промяната на диета, бюджет и алергии засега се прави в Android; няма да ги променяме без пълна валидация.</p>
      </section>
      <section className="block"><h2>Продукти, които консумирам</h2>
        <p className="note">Избери продукти, които харесваш. При генериране ще бъдат предпочитани, но няма да заменят алергиите, диетата или разнообразието. Тофу не се включва, освен ако не го добавиш тук.</p>
        {foodsError&&<p role="alert">Каталогът не е достъпен.</p>}
        <ul>{foods.map(id=><li key={id} className="card">{foodNames.get(id)??id}{" "}<StockAction kind="food" operation="remove" id={id} label="Премахни"/></li>)}</ul>
        <h3>Добави продукт</h3>
        <ul>{(allFoods??[]).filter(i=>!foods.includes(i.id)).map(i=><li key={i.id}>{i.name_bg}{" "}<StockAction kind="food" operation="add" id={i.id} label="Консумирам"/></li>)}</ul>
      </section>
      <section className="block"><h2>Налични продукти вкъщи</h2>
        {stable.error&&<p role="alert">Каталогът със съставки не е достъпен.</p>}
        <ul>{pantry.map(id=><li key={id} className="card">
          <span>{pantryNames.get(id)??id}</span>{" "}
          <StockAction kind="pantry" operation="remove" id={id} label="Премахни"/>
        </li>)}</ul>
        <h3>Добави траен продукт</h3>
        <ul>{available.slice(0,50).map(i=><li key={i.id}>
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
        <ul>{storeOptions.map(s=><li key={s.id} className="card">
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
