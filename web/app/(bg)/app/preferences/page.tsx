import Link from "next/link";
import DevicePairing from "@/components/DevicePairing";
import BrowserLink from "@/components/BrowserLink";
import { browserLinkEnabled } from "@/lib/browserLinkGate";
import PantryPicker from "@/components/PantryPicker";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { sessionClient } from "@/lib/supabase";
import { changeHouseholdStock } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = {title:"Домакинство, наличности и магазини | КоШиЯм"};
type P = {searchParams:Promise<{city?:string;notice?:string;page?:string}>};
const notices:Record<string,string>={
  account_changed:"Активният профил е променен. Презареди страницата и провери профила си.",
  saved:"Промяната е запазена в профила ти.",
  invalid:"Избраната стойност е невалидна или не е налична.",
  unavailable:"Настройките не са достъпни. Презареди страницата и опитай отново.",
  conflict:"Данните са променени от друго устройство. Презареди и повтори.",
  error:"Неуспешно записване. Опитай отново.",
  limit:"Избран е максималният брой продукти или магазини.",
};

function StockAction({userId,kind,operation,id,label}:{
  userId:string;kind:"pantry"|"store";operation:"add"|"remove";id:string;label:string;
}) {
  return <form action={changeHouseholdStock}>
    <input type="hidden" name="expectedUser" value={userId}/>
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
  const page = typeof query.page === "string" && /^[0-9]{1,2}$/.test(query.page) ? Number(query.page) : 0;
  const pageHref = (n: number) => `/app/preferences?city=${encodeURIComponent(city)}&page=${n}#stores`;
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  const {data:prefs,error:prefsError}=await db.from("preferences")
    .select("diet,budget_eur,timeframe_days,household_adults,household_children,allergies,pantry,preferred_store_ids")
    .eq("user_id",user.id).maybeSingle();
  const pantry:Array<string>=Array.isArray(prefs?.pantry)?prefs.pantry:[];
  const chosen:Array<string>=Array.isArray(prefs?.preferred_store_ids)?prefs.preferred_store_ids:[];
  const [stable,selectedStores,cityStores]=await Promise.all([
    db.from("ingredients").select("id,name_bg,category").eq("perishability","stable").order("name_bg").limit(150),
    chosen.length ? db.from("stores").select("id,name,city,chain_code,address").in("id",chosen) : Promise.resolve({data:[],error:null}),
    city.length>=2 ? db.from("stores").select("id,name,city,chain_code,address")
      .ilike("city",`%${city}%`).eq("is_active",true).order("name").order("id").range(page * 50, page * 50 + 50)
      : Promise.resolve({data:[],error:null}),
  ]);
  const allStoreRows=[...(selectedStores.data??[]),...(cityStores.data??[]).slice(0, 50)];
  const storeOptions=[...new Map(allStoreRows.map(s=>[s.id,s])).values()];
  const missingSelected=chosen.filter(id=>!storeOptions.some(store=>store.id===id));
  const available=(stable.data??[]).filter(i=>!pantry.includes(i.id));
  const pantryNames=new Map((stable.data??[]).map(i=>[i.id,i]));

  return <AppShell lang="bg" userId={user.id}><div className="wrap ks-app-page">
    <p id="profile"><Link href="/app">← Моите менюта</Link></p>
    <h1>Домакинство и наличности</h1>
    <p className="note">За достъп от друг телефон или компютър влез със същия профил в браузъра. На споделено устройство винаги излизай от профила си.</p>
    <p><Link href="/app/account">Профил, парола и абонамент</Link></p>
    <p><Link href="/app/cards">Моите клиентски карти</Link></p>
    {notice && notices[notice]&&<p role={notice==="saved"?"status":"alert"}>{notices[notice]}</p>}
    {prefsError&&<p role="alert">Неуспешно зареждане на настройките.</p>}
    {!prefs && <p>Нямаш записани предпочитания. <Link href="/app/onboarding">Настрой първото меню</Link>.</p>}
    {prefs && <>
      <section className="block"><h2>Твоите настройки</h2>
        <div className="ks-guide-grid"><div className="ks-guide-card" id="budget"><h3>Седмично планиране</h3><p>Режим: {prefs.diet}</p><p>Бюджет: {prefs.budget_eur} €</p><p>Период: {prefs.timeframe_days} дни</p></div><div className="ks-guide-card" id="household"><h3>Членове на домакинството</h3><p>{prefs.household_adults} възрастни и {prefs.household_children} деца</p></div><div className="ks-guide-card" id="allergies"><h3>Алергени и безопасност</h3><p className="note">Винаги проверявай оригиналните етикети и риска от кръстосано замърсяване.</p></div></div>
        
        <p>Алергени: {(prefs.allergies??[]).join(", ")||"Няма въведени"}</p>
        <p className="note"><Link href="/app/onboarding">Промени режима, любимите продукти, бюджета, домакинството и алергиите</Link></p>
      </section>
      <section className="block" id="pantry"><h2>Налични продукти вкъщи</h2>
        {stable.error?<p role="alert">Каталогът със съставки не е достъпен.</p>:
         <PantryPicker key={user.id} userId={user.id}
           selected={pantry.map(id=>pantryNames.get(id)??{id,name_bg:id,category:null})}
           available={available}/>}
      </section>
      <section className="block" id="stores"><h2>Предпочитани магазини (до 3)</h2>
        <form action="/app/preferences" method="GET" className="form">
          <label htmlFor="city-search">Търси магазини по град</label>
          <input id="city-search" name="city" defaultValue={city} minLength={2} maxLength={70} placeholder="Напр. Варна"/>
          <button type="submit">Покажи магазини</button>
        </form>
        {(selectedStores.error||cityStores.error)&&<p role="alert">Неуспешно зареждане на магазини.</p>}
        <ul className="ks-guide-grid">{storeOptions.map(s=><li key={s.id} className="ks-guide-card">
          {s.chain_code} — {s.name} ({[s.city, s.address].filter(Boolean).join(", ") || "без адрес"}){" "}
          <StockAction userId={user.id} kind="store" operation={chosen.includes(s.id)?"remove":"add"} id={s.id}
            label={chosen.includes(s.id)?"Премахни":"Избери"}/>
        </li>)}</ul>
        <ul>{missingSelected.map(id=><li key={id} className="card">
          Неактивен или недостъпен магазин: {id}{" "}
          <StockAction userId={user.id} kind="store" operation="remove" id={id} label="Премахни"/>
        </li>)}</ul>
        {city.length >= 2 && !cityStores.error && <nav aria-label="Страници с магазини" className="actions-inline">
          {page > 0 && <Link href={pageHref(page - 1)}>Предишни магазини</Link>}
          {(cityStores.data?.length ?? 0) > 50 && page < 99 && <Link href={pageHref(page + 1)}>Още магазини</Link>}
        </nav>}
        {city.length >= 2 && !cityStores.error && cityStores.data?.length === 0 && <p>Няма резултати. Провери името на града.</p>}
        <p className="note">Избраните магазини остават видими на всяка страница. Промените важат за следващото меню.</p>
      </section>
    </>}
    {browserLinkEnabled() && <BrowserLink key={user.id} />}

    <details>
      <summary>Свързване с вече инсталирано Android приложение</summary>
      <p>Кодът работи само в отделното приложение за Android. Сравни го лично на собствените си устройства.</p>
      <DevicePairing/>
    </details>
  </div></AppShell>;
}
