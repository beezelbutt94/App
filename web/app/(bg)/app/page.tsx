import Link from "next/link";
import { basketValueLabel, savingsValueLabel, basketPriceNotice } from "@/lib/pricePresentation";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import GroceryReviewList from "@/components/GroceryReviewList";
import TodayOverview from "@/components/TodayOverview";
import AppOverviewNav from "@/components/AppOverviewNav";
import { todayInSofia, chooseRelevantMenu } from "@/lib/todayOverview";
import { sessionClient } from "@/lib/supabase";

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
  display_name: string;
  quantity_needed: number;
  unit: string;
  packs: number;
  cost_eur: number;
  price_source: string;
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
        .select("id,menu_id,display_name,quantity_needed,unit,packs,cost_eur,checked,price_source")
        .eq("menu_id", latestReady.id).order("display_name").limit(100)
    : null;
  const groceries = (grocery?.data ?? []) as GroceryItem[];

  return <SiteShell lang="bg">
    <div className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="bar" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1>Моят ден</h1>
          <p className="note">Влязъл акаунт: {user.email ?? "КоШиЯм потребител"}</p>
          <p><Link href="/app/preferences">Домакинство, наличности и магазини</Link></p>
        </div>
        <form action="/app/sign-out" method="post"><button className="btn secondary" type="submit">Изход</button></form>
      </div>
      <p>Тук виждаш своите и споделените с теб менюта и покупки от същата база като Android. Ново меню се създава през приложението, докато уеб редакторът се разработва.</p>
      <AppOverviewNav hasToday={Boolean(latestReady && planRecord?.data && !planRecord.error)} hasShopping={Boolean(latestReady)} />
      {latestReady && (planRecord?.error || !planRecord?.data
        ? <p className="alert" role="status">Не успяхме да заредим подробностите за дневното меню. Записаните менюта остават достъпни по-долу.</p>
        : <TodayOverview menuId={latestReady.id} startDate={latestReady.start_date}
            plan={planRecord.data.plan} today={today} budgetEur={latestReady.budget_eur}
            totalCostEur={latestReady.total_cost_eur} priceDataStale={latestReady.price_data_stale}
            safetyCheckPassed={latestReady.safety_check_passed} />)}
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
          : list.length === 0 ? <div className="card">Все още нямаш меню. <Link href="/#download">Изтегли Android приложението</Link>, за да създадеш първото.</div>
          : <div className="grid3">
            {list.map((menu) => <article className="card" key={menu.id}>
              <h3>{menu.start_date} · {menu.days} дни</h3>
              {menu.status === "ready" && <p><Link href={`/app/menus/${menu.id}`}>Цялата седмица · печат · CSV</Link></p>}
              <p><strong>{statusLabel(menu.status)}</strong></p>
              <p>Бюджет: {euro(menu.budget_eur)}</p>
              <p>{basketValueLabel(menu.price_data_stale)}: {euro(menu.total_cost_eur)}</p>
              <p>{savingsValueLabel(menu.price_data_stale)}: {euro(menu.savings_eur)}</p>
              {menu.status === "ready" && (!menu.safety_check_passed || menu.price_data_stale) &&
                <p className="note" role="status">{basketPriceNotice(menu.price_data_stale)} Провери алергените преди покупка.</p>}
            </article>)}
          </div>}
      </section>
    </div>
  </SiteShell>;
}
