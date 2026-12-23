import Link from "next/link";
import GenerateMenu from "@/components/GenerateMenu";
import OfflineSync from "@/components/OfflineSync";
import {needsOnboarding} from "@/lib/onboarding";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import GroceryReviewList from "@/components/GroceryReviewList";
import TodayOverview from "@/components/TodayOverview";
import AppOverviewNav from "@/components/AppOverviewNav";
import { todayInSofia, chooseRelevantMenu } from "@/lib/todayOverview";
import { sessionClient } from "@/lib/supabase";
import { LIST_COLUMNS, listItems } from "@/lib/ingredientList";
import { canShowFirstFreePlan, isGenerating } from "@/lib/menuUi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моят ден · КоШиЯм" };

type Menu = {
  id: string;
  status: "generating" | "ready" | "failed" | "archived";
  start_date: string;
  days: number;
  safety_check_passed: boolean;
  created_at: string;
};

const statusLabel = (status: Menu["status"]) => ({
  generating: "Генерира се", ready: "Готово", failed: "Грешка", archived: "Архив",
})[status];

export default async function MyMenus() {
  const client = await sessionClient();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) redirect("/app/login");

  const {data:prefs,error:prefsError}=await client.from("preferences").select("user_id").eq("user_id",user.id).maybeSingle();
  if(!prefsError&&needsOnboarding(prefs))redirect("/app/onboarding");
  const {data:profile}=await client.from("profiles").select("free_plans_used").eq("id",user.id).maybeSingle();
  // Include all OWN and SHARED menus granted by the existing Supabase RLS policies.
  // Filtering by a single household owner silently hid other permitted menus.
  // Never use the service role or trust a caller-supplied owner ID.
  const { data: menus, error: menusError } = await client.from("menus")
    .select("id,status,start_date,days,safety_check_passed,created_at")
    .order("created_at", { ascending: false }).limit(12);
  const list = (menus ?? []) as Menu[];
  const today = todayInSofia();
  const latestReady = chooseRelevantMenu(list, today);
  // Read only one full plan through the existing signed-in RLS session.
  const planRecord = latestReady
    ? await client.from("menus").select("plan").eq("id", latestReady.id).maybeSingle()
    : null;
  const grocery = latestReady
    ? await client.from("grocery_items")
        .select(LIST_COLUMNS).eq("menu_id", latestReady.id).order("id").limit(501)
    : null;
  const groceries = listItems(grocery?.data);

  return <AppShell lang="bg" userId={user.id}>
    <OfflineSync userId={user.id}/>
    <div className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="bar" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1>Моят ден</h1>

          <p><Link href="/app/preferences">Домакинство и настройки</Link></p>
        </div>

      </div>
      {prefsError?<p role="alert">Настройките не могат да се заредят. Опитай отново.</p>:<GenerateMenu freeAvailable={canShowFirstFreePlan(profile?.free_plans_used,list)} pendingId={list.find(m=>isGenerating(m))?.id??null}/>}
      <AppOverviewNav hasToday={Boolean(latestReady && planRecord?.data && !planRecord.error)} hasShopping={Boolean(latestReady)} />
      {latestReady && (planRecord?.error || !planRecord?.data
        ? <p className="alert" role="status">Не успяхме да заредим подробностите за дневното меню. Записаните менюта остават достъпни по-долу.</p>
        : <TodayOverview menuId={latestReady.id} startDate={latestReady.start_date}
            plan={planRecord.data.plan} today={today}
            safetyCheckPassed={latestReady.safety_check_passed} />)}
      {latestReady && <section className="block" id="shopping-list">
        <h2>Списък за покупки · {latestReady.start_date}</h2>
        {grocery?.error ? <p className="alert" role="alert">Неуспешно зареждане на покупките.</p>
          : groceries.length === 0 ? <p className="note">Няма записани продукти за това меню.</p>
          : <GroceryReviewList items={groceries.slice(0, 500)} title={`Покупки за меню от ${latestReady.start_date}`} />}
        {groceries.length > 500 && <p role="alert" className="alert">Показани са само първите 500 продукта. Списъкът може да е непълен.</p>}
      </section>}
      <section className="block" id="menu-history">
        <h2>История на менюта</h2>
        {menusError ? <p className="alert" role="alert">Менютата не могат да се заредят. Опитай отново по-късно.</p>
          : list.length === 0 ? <div className="card">Все още нямаш меню. Използвай бутона „Генерирай меню“ по-горе.</div>
          : <div className="grid3">
            {list.map((menu) => <article className="card" key={menu.id}>
              <h3>{menu.start_date} · {menu.days} дни</h3>
              {menu.status === "ready" && <p><Link href={`/app/menus/${menu.id}`}>Цялата седмица · печат · CSV</Link></p>}
              <p><strong>{statusLabel(menu.status)}</strong></p>
              {menu.status === "ready" && !menu.safety_check_passed &&
                <p className="note" role="status">Проверката за алергени и ограничения не е потвърдена. Прегледай рецептите и етикетите.</p>}
            </article>)}
          </div>}
      </section>
    </div>
  </AppShell>;
}

