import Link from "next/link";
import DevicePairing from "@/components/DevicePairing";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { diets } from "@/lib/onboarding";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = {title:"Домакинство и настройки | КоШиЯм"};

const people=(count:number,one:string,many:string)=>`${count} ${count===1?one:many}`;

export default async function PreferencesPage() {
  const db=await sessionClient();
  const {data:{user},error:authError}=await db.auth.getUser();
  if (authError || !user) redirect("/app/login");
  // RLS limits both reads to the signed-in user's own row and the public allergen list.
  const [{data:prefs,error:prefsError},allergens]=await Promise.all([
    db.from("preferences")
      .select("diet,timeframe_days,meals_per_day,household_adults,household_children,allergies,excluded_ingredients")
      .eq("user_id",user.id).maybeSingle(),
    db.from("allergens").select("code,name_bg"),
  ]);
  const allergenNames=new Map((allergens.data??[]).map(a=>[a.code as string,a.name_bg as string]));
  const allergies:string[]=Array.isArray(prefs?.allergies)?prefs.allergies:[];
  const excluded:string[]=Array.isArray(prefs?.excluded_ingredients)?prefs.excluded_ingredients:[];
  const diet=typeof prefs?.diet==="string"&&Object.hasOwn(diets,prefs.diet)?diets[prefs.diet as keyof typeof diets]:prefs?.diet;

  return <AppShell lang="bg"><div className="wrap ks-app-page">
    <p id="profile"><Link href="/app">← Моите менюта</Link></p>
    <h1>Домакинство и настройки</h1>
    <p className="note">Настройките се използват и от Android след успешна синхронизация. Променят се само през проверената форма.</p>
    <DevicePairing/>
    <p><Link href="/app/account">Профил и парола</Link></p>
    {prefsError&&<p role="alert">Неуспешно зареждане на настройките.</p>}
    {!prefsError && !prefs && <p>Нямаш записани предпочитания. <Link href="/app/onboarding">Настрой първото меню</Link>.</p>}
    {prefs && <section className="block"><h2>Твоите настройки</h2>
      <div className="ks-guide-grid">
        <div className="ks-guide-card" id="menu"><h3>Меню</h3>
          <p>Режим: {diet}</p>
          <p>Период: {prefs.timeframe_days} {prefs.timeframe_days===1?"ден":"дни"}</p>
          <p>Хранения на ден: {prefs.meals_per_day}</p>
        </div>
        <div className="ks-guide-card" id="household"><h3>Членове на домакинството</h3>
          <p>{people(prefs.household_adults,"възрастен","възрастни")} и {people(prefs.household_children,"дете","деца")}</p>
        </div>
        <div className="ks-guide-card" id="allergies"><h3>Алергени и изключения</h3>
          <p>Алергени: {allergies.map(code=>allergenNames.get(code)??code).join(", ")||"няма въведени"}</p>
          <p>Продукти, които не включваме: {excluded.join(", ")||"няма въведени"}</p>
          <p className="note">Проверявай оригиналните етикети и риска от кръстосано замърсяване.</p>
        </div>
      </div>
      <p><Link className="btn" href="/app/onboarding">Промени настройките</Link></p>
      <p className="note">Целта на менюто, любимите продукти и храните на децата се променят в същата форма. Промените важат за следващите менюта.</p>
    </section>}
  </div></AppShell>;
}
