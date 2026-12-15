import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { KoIcon } from "@/components/KoIcon";
import { isGenerating } from "@/lib/menuUi";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моите седмични менюта | КоШиЯм" };

const euros = (amount: number | null) =>
  amount === null ? "—" : new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(amount);

export default async function MenusPage() {
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  // Supabase session and RLS decide which own/shared menus are visible.
  const { data, error } = await db.from("menus")
    .select("id,start_date,days,status,budget_eur,total_cost_eur,price_data_stale,safety_check_passed,created_at")
    .order("created_at", { ascending: false }).limit(50);

  return <AppShell lang="bg" userId={user.id}><div className="wrap ks-app-page">
    <Link href="/app" className="ks-text-link">← Моят ден</Link>
    <p className="ks-eyebrow" style={{ marginTop: 28 }}><KoIcon name="calendar" size={18}/> ПЛАНИРАНЕ</p>
    <h1>Моите седмични менюта</h1>
    <p>Менютата, достъпни за профила ти и споделените с теб домакинства.</p>
    {error ? <p className="alert" role="alert">Неуспешно зареждане на менюта.</p>
      : !data?.length ? <div className="card"><h2>Започни с първото меню</h2>
          <p>Генерирай седмично меню от „Моят ден“ и то ще се появи тук.</p>
          <Link href="/app" className="btn">Генерирай меню</Link></div>
      : <div className="ks-guide-grid">{data.map(menu => <article className="ks-guide-card" key={menu.id}>
          <span className="ks-feature-icon"><KoIcon name="calendar" size={21}/></span>
          <h2>Меню от {menu.start_date}</h2>
          <p>{menu.days} дни · {menu.status === "ready" ? "Готово" : isGenerating(menu) ? "Генерира се" : menu.status === "failed" || menu.status === "generating" ? "Неуспешно" : "Архив"}</p>
          <p>Бюджет: <strong>{euros(menu.budget_eur)}</strong> · Изчислена кошница: <strong>{euros(menu.total_cost_eur)}</strong></p>
          {menu.status === "ready" && (!menu.safety_check_passed || menu.price_data_stale) &&
            <p className="alert" role="status">Провери цените и алергените преди покупка.</p>}
          {menu.status === "ready" && <Link href={"/app/menus/" + menu.id}>Отвори менюто и рецептите →</Link>}
        </article>)}</div>}
  </div></AppShell>;
}
