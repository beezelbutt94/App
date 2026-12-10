import { screenPurchases, reviewSource, basketWarning } from "@/lib/savedPurchases";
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
import { priceCoverage, reconciledCost } from "@/lib/groceryPriceCoverage";
import { canShowFirstFreePlan } from "@/lib/menuUi";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моят ден · КоШиЯм" };

type Menu = {
  id: string;
  status: "generating" | "ready" | "failed" | "archived";
  start_date: string;
  days: number;
  budget_eur: number;
  total_cost_eur: number | null;
  savings_eur: number | null;
  price_data_stale: boolean;
  safety_check_passed: boolean;
  created_at: string;
};
type GroceryItem = {
  id: string;
  menu_id: string;
  ingredient_id: string | null;
  product_id: string | null;
  display_name: string;
  quantity_needed: number;
  unit: string;
  packs: number;
  cost_eur: number;
  price_source: string;
  category: string | null;
  checked: boolean;
};

const euro = (amount: number | null) =>
  amount === null ? "—" : new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(amount);
const quantity = (amount: number) => new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 3 }).format(amount);
const statusLabel = (status: Menu["status"]) => ({
  generating: "Генерира се", ready: "Готово", failed: "Грешка", archived: "Архив",
})[status];

export default async function MyMenus() {
  const client = await sessionClient();
  const { data: { user }, error: authError } = await client.auth.getUser();
  if (authError || !user) redirect("/app/login");

  const {data:prefs,error:prefsError}=await client.from("preferences").select("preferred_store_ids").eq("user_id",user.id).maybeSingle();
  if(!prefsError&&needsOnboarding(prefs))redirect("/app/onboarding");
  const {data:profile}=await client.from("profiles").select("free_plans_used").eq("id",user.id).maybeSingle();
  // Include all OWN and SHARED menus granted by the existing Supabase RLS policies.
  // Filtering by a single household owner silently hid other permitted menus.
  // Never use the service role or trust a caller-supplied owner ID.
  const { data: menus, error: menusError } = await client.from("menus")
    .select("id,status,start_date,days,budget_eur,total_cost_eur,savings_eur,price_data_stale,safety_check_passed,created_at")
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
        .select("id,menu_id,ingredient_id,product_id,display_name,quantity_needed,unit,packs,cost_eur,checked,price_source,category")
        .eq("menu_id", latestReady.id).order("display_name").limit(100)
    : null;
  const groceries = screenPurchases((grocery?.data ?? []) as GroceryItem[]);
  const purchaseReview = groceries.some(item => item.price_source === reviewSource);
  const coverage = priceCoverage(groceries);

  return <AppShell lang="bg" userId={user.id}>
    <OfflineSync userId={user.id}/>
    <div className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="bar" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1>Моят ден</h1>

          <p><Link href="/app/preferences">Домакинство, наличности и магазини</Link></p>
        </div>

      </div>
      {prefsError?<p role="alert">Настройките не могат да се заредят. Опитай отново.</p>:<GenerateMenu key={user.id} userId={user.id} freeAvailable={canShowFirstFreePlan(profile?.free_plans_used,list)} pendingId={list.find(m=>m.status==="generating"&&Date.parse(m.created_at)>Date.now()-600000)?.id??null}/>}
      {purchaseReview && <p className="alert" role="alert">{basketWarning}</p>}
      <AppOverviewNav hasToday={Boolean(latestReady && planRecord?.data && !planRecord.error)} hasShopping={Boolean(latestReady)} />
      {latestReady && (planRecord?.error || !planRecord?.data
        ? <p className="alert" role="status">Не успяхме да заредим подробностите за дневното меню. Записаните менюта остават достъпни по-долу.</p>
        : <TodayOverview menuId={latestReady.id} startDate={latestReady.start_date}
            plan={planRecord.data.plan} today={today} budgetEur={latestReady.budget_eur}
            totalCostEur={groceries.length < 100 ? reconciledCost(groceries, latestReady.total_cost_eur) : null} priceDataStale={latestReady.price_data_stale}
            safetyCheckPassed={latestReady.safety_check_passed && !purchaseReview} hasEstimatedPrices={coverage.hasUnverified} />)}
      {latestReady && <section className="block" id="shopping-list">
        <h2>Списък за покупки · {latestReady.start_date}</h2>
        {grocery?.error ? <p className="alert" role="alert">Неуспешно зареждане на покупките.</p>
          : groceries.length === 0 ? <p className="note">Няма записани продукти за това меню.</p>
          : <GroceryReviewList items={groceries} title={`Покупки за меню от ${latestReady.start_date}`} />}
        <p className="note">Количествата са показани както са записани. Проверявай реалните нужди, единиците, цените и алергените преди покупка. Показани са до 100 позиции.</p>
      </section>}
      <section className="block" id="menu-history">
        <h2>История на менюта</h2>
        {menusError ? <p className="alert" role="alert">Менютата не могат да се заредят. Опитай отново по-късно.</p>
          : list.length === 0 ? <div className="card">Все още нямаш меню. Използвай бутона „Генерирай меню“ по-горе.</div>
          : <div className="grid3">
            {list.map((menu) => <article className="card" key={menu.id}>
              <h3>{menu.start_date} · {menu.days} дни</h3>
              {menu.status === "ready" && <p><Link href={`/app/menus/${menu.id}`}>Цялата седмица · печат · Excel и CSV</Link></p>}
              <p><strong>{statusLabel(menu.status)}</strong></p>
              <p>Бюджет: {euro(menu.budget_eur)}</p>
              {/* Unopened baskets have not passed current product or price checks. */}
              {menu.status === "ready" && <p className="note">Възможни са прогнозни цени. Виж източниците на отделните продукти в менюто.</p>}
              {menu.status === "ready" && (!menu.safety_check_passed || menu.price_data_stale) &&
                <p className="note" role="status">Провери отново алергените и актуалността на цените преди покупка.</p>}
            </article>)}
          </div>}
      </section>
    </div>
  </AppShell>;
}
