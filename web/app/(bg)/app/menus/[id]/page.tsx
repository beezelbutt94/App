import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import PrintMenuButton from "@/components/PrintMenuButton";
import { dateForDay, projectWeek } from "@/lib/mealPlanView";
import { classifyBasketPrices, priceSourceLabel, safeEuroAmount } from "@/lib/priceProvenance";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Седмично меню | КоШиЯм" };

type Props = { params: Promise<{ id: string }> };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const eur = (v: unknown) => {
  const amount = safeEuroAmount(v);
  return amount === null ? "—" : new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(amount);
};
const mealName: Record<string, string> = { breakfast: "Закуска", lunch: "Обяд", dinner: "Вечеря", snack: "Междинно хранене" };

export default async function MenuDetails({ params }: Props) {
  const { id } = await params;
  if (!uuid.test(id)) notFound();
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  // RLS authorizes the owner AND invited household members. No service-role credentials.
  const { data: menu, error } = await db.from("menus")
    .select("id,user_id,status,start_date,days,plan,budget_eur,total_cost_eur,price_data_stale,safety_check_passed")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Unable to load menu");
  if (!menu) notFound();

  const days = menu.status === "ready" ? projectWeek(menu.plan) : [];
  const { data: items, error: groceryError } = await db.from("grocery_items")
    .select("id,display_name,quantity_needed,unit,packs,cost_eur,checked,price_source")
    .eq("menu_id", menu.id).order("display_name").limit(501);
  if (groceryError) throw new Error("Unable to load grocery list");
  const priceSummary = classifyBasketPrices(items ?? []);

  return <SiteShell lang="bg">
    <div className="wrap printable-menu" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="no-print"><Link href="/app">← Всички менюта</Link></div>
      <h1>Меню от {menu.start_date}</h1>
      <p>Период: {menu.days} дни · Бюджет: {eur(menu.budget_eur)} · Сметната количка: {eur(menu.total_cost_eur)}</p>
      {(!menu.safety_check_passed || menu.price_data_stale) &&
        <p className="alert" role="status">Провери актуалните цени и всички алергени. Менюто няма потвърдена безопасност или съдържа остарели цени.</p>}
      <nav className="no-print" aria-label="Експорт на меню">
        <a href={`/app/menus/${id}/export`} className="btn secondary">Изтегли покупки като CSV</a>
        <PrintMenuButton />
      </nav>
      <section className="block">
        <h2>Всички хранения</h2>
        {days.length === 0 ? <p>Няма готови детайли за преглед. Провери отново след генерирането.</p>
          : <div className="grid3">
            {days.map(day => <section className="card" key={day.day}>
              <h3>Ден {day.day + 1} · {dateForDay(menu.start_date, day.day)}</h3>
              {day.meals.map((meal, i) => <div key={i}>
                <h4>{mealName[meal.kind] ?? meal.kind}: {meal.title}</h4>
                {meal.minutes !== null && <p className="note">Приготвяне: {meal.minutes} мин.</p>}
                {meal.steps.length > 0 && <ol>{meal.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>}
              </div>)}
            </section>)}
          </div>}
      </section>
      <section className="block">
        <h2>Списък за пазаруване</h2>
        {priceSummary.hasUnverifiedPrices && <p role="status" className="alert">Цените не са изцяло потвърдени: {priceSummary.estimated} ориентировъчни и {priceSummary.unknown} неизвестни позиции. Общата сума не е гарантирана цена на касата.</p>}
        {(items ?? []).length === 0 ? <p>Няма записани покупки.</p> : <div className="table-wrap">
          <table className="data">
            <caption>Покупки за меню от {menu.start_date}</caption>
            <thead><tr><th scope="col">Продукт</th><th scope="col">Количество</th><th scope="col">Опаковки</th><th scope="col">Цена</th><th scope="col">Източник на цена</th><th scope="col">Купено</th></tr></thead>
            <tbody>{(items ?? []).map(item => <tr key={item.id}>
              <td>{item.display_name}</td><td>{item.quantity_needed} {item.unit}</td>
              <td>{item.packs}</td><td>{eur(item.cost_eur)}</td><td>{safeEuroAmount(item.cost_eur) === null ? "Неизвестна" : priceSourceLabel(item.price_source)}</td><td>{item.checked ? "Да" : "Не"}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        {(items ?? []).length > 500 && <p role="alert">Списъкът е по-дълъг от 500 позиции. Експортът отказва непълни данни.</p>}
        <p className="note">Ориентировъчните цени не са гарантирани. Провери разфасовките и количествата преди покупка.</p>
      </section>
    </div>
  </SiteShell>;
}
