import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моите менюта" };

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

  // Household members read their owner's menus just as on Android; RLS rechecks every row.
  // If household membership cannot be verified, never broaden access to other users.
  const { data: membership, error: memberError } = await client.from("household_members")
    .select("owner_id").eq("member_id", user.id).maybeSingle();
  if (memberError) throw new Error("Unable to verify household access");
  const householdOwner = membership?.owner_id ?? user.id;
  const { data: menus, error: menusError } = await client.from("menus")
    .select("id,status,start_date,days,budget_eur,total_cost_eur,savings_eur,price_data_stale,safety_check_passed,created_at")
    .eq("user_id", householdOwner).order("created_at", { ascending: false }).limit(12);
  const list = (menus ?? []) as Menu[];
  const latestReady = list.find((menu) => menu.status === "ready");
  const grocery = latestReady
    ? await client.from("grocery_items")
        .select("id,menu_id,display_name,quantity_needed,unit,packs,cost_eur,checked")
        .eq("user_id", householdOwner).eq("menu_id", latestReady.id).order("display_name").limit(100)
    : null;
  const groceries = (grocery?.data ?? []) as GroceryItem[];

  return <SiteShell lang="bg">
    <div className="wrap" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="bar" style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1>Моите менюта</h1>
          <p className="note">Влязъл акаунт: {user.email ?? "КоШиЯм потребител"}</p>
          <p><Link href="/app/preferences">Домакинство, наличности и магазини</Link></p>
        </div>
        <form action="/app/sign-out" method="post"><button className="btn secondary" type="submit">Изход</button></form>
      </div>
      <p>Тук виждаш менюта и покупки от същия акаунт като в Android. Ново меню се създава през приложението, докато уеб редакторът се разработва.</p>
      <section className="block">
        <h2>Последни менюта</h2>
        {menusError ? <p className="alert" role="alert">Менютата не могат да се заредят. Опитай отново по-късно.</p>
          : list.length === 0 ? <div className="card">Все още нямаш меню. <Link href="/#download">Изтегли Android приложението</Link>, за да създадеш първото.</div>
          : <div className="grid3">
            {list.map((menu) => <article className="card" key={menu.id}>
              <h3>{menu.start_date} · {menu.days} дни</h3>
              {menu.status === "ready" && <p><Link href={`/app/menus/${menu.id}`}>Цялата седмица · печат · CSV</Link></p>}
              <p><strong>{statusLabel(menu.status)}</strong></p>
              <p>Бюджет: {euro(menu.budget_eur)}</p>
              <p>Изчислена цена: {euro(menu.total_cost_eur)}</p>
              <p>Спестени: {euro(menu.savings_eur)}</p>
              {menu.status === "ready" && (!menu.safety_check_passed || menu.price_data_stale) &&
                <p className="note" role="status">Провери отново алергените и актуалността на цените преди покупка.</p>}
            </article>)}
          </div>}
      </section>
      {latestReady && <section className="block">
        <h2>Списък за покупки · {latestReady.start_date}</h2>
        {grocery?.error ? <p className="alert" role="alert">Неуспешно зареждане на покупките.</p>
          : groceries.length === 0 ? <p className="note">Няма записани продукти за това меню.</p>
          : <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Продукт</th><th>Необходимо количество</th><th>Опаковки</th><th>Разход</th><th>Статус</th></tr></thead>
              <tbody>{groceries.map((item) => <tr key={item.id}>
                <td>{item.display_name}</td>
                <td>{quantity(item.quantity_needed)} {item.unit}</td>
                <td>{item.packs}</td>
                <td>{euro(item.cost_eur)}</td>
                <td>{item.checked ? "Купено" : "За купуване"}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        <p className="note">Количествата са показани както са записани. Проверявай реалните нужди, единиците, цените и алергените преди покупка. Показани са до 100 позиции.</p>
      </section>}
    </div>
  </SiteShell>;
}
