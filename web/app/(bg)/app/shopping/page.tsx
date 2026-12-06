import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { KoIcon } from "@/components/KoIcon";
import GroceryReviewList from "@/components/GroceryReviewList";
import ShoppingMode from "@/components/ShoppingMode";
import { savedBasketTotal, priceCoverage } from "@/lib/groceryPriceCoverage";
import OfflineSync from "@/components/OfflineSync";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моят списък за покупки | КоШиЯм" };

export default async function ShoppingPage() {
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  // No service-role access: RLS filters both menus and grocery items.
  const { data: menus, error: menuError } = await db.from("menus")
    .select("id,start_date,days,total_cost_eur,price_data_stale,safety_check_passed,status")
    .eq("status", "ready").order("created_at", { ascending: false }).limit(1);
  const menu = menus?.[0];
  const { data: items, error: itemError } = menu
    ? await db.from("grocery_items")
        .select("id,menu_id,display_name,quantity_needed,unit,packs,cost_eur,regular_cost_eur,is_promo,price_source,checked,category,store_id")
        .eq("menu_id", menu.id).order("display_name").limit(501)
    : { data: [], error: null };
  const list = (items ?? []).slice(0, 500);
  const total = savedBasketTotal(menu?.total_cost_eur, list, (items?.length ?? 0) > 500);
  // Shop names for the "buy at" label. A failed lookup only drops the label.
  const storeIds = [...new Set(list.map((item) => item.store_id).filter((id): id is string => typeof id === "string"))];
  const stores: Record<string, string> = {};
  if (storeIds.length) {
    const { data: rows } = await db.from("stores").select("id,name").in("id", storeIds);
    for (const row of rows ?? []) stores[row.id as string] = row.name as string;
  }

  return <AppShell lang="bg" userId={user.id}><div className="wrap ks-app-page">
    <OfflineSync userId={user.id}/>
    <Link href="/app" className="ks-text-link">← Моят ден</Link>
    <p className="ks-eyebrow" style={{ marginTop: 28 }}><KoIcon name="basket" size={18}/> ПАЗАРУВАНЕ</p>
    <h1>Моят списък за покупки</h1>
    <p>Отмятай продуктите в магазина. Отметките се пазят на телефона и без интернет и се записват в профила, щом има връзка.</p>
    {menuError || itemError
      ? <div className="alert" role="alert">Не успяхме да заредим списъка. Опитай отново по-късно.</div>
      : !menu
        ? <div className="card"><h2>Все още нямаш готов списък</h2>
            <p>Генерирай седмично меню и покупките за него ще се появят тук.</p>
            <Link href="/app" className="btn">Към „Моят ден“</Link></div>
        : <>
          <div className="card"><strong>Меню от {menu.start_date} · {menu.days} дни</strong>
            {" · "}<Link href={"/app/menus/" + menu.id}>Преглед на седмицата</Link>
            {(!menu.safety_check_passed || menu.price_data_stale) &&
              <p role="status" className="alert">Има непотвърдени проверки или ориентировъчни цени. Прегледай покупките.</p>}
          </div>
          <p>{priceCoverage(list).estimatedCount ? "Прогнозна кошница" : "Изчислена кошница"}: {total === null ? "Липсват данни за пълната сума" : new Intl.NumberFormat("bg-BG", {style:"currency", currency:"EUR"}).format(total)}</p>
          <section className="block">
            {list.length === 0
              ? <p className="card">Няма записани продукти за това меню.</p>
              : <>
                <ShoppingMode userId={user.id} menuId={menu.id} items={list} stores={stores}/>
                <details className="shop-review no-print">
                  <summary>Подробен преглед, търсене и източници на цените</summary>
                  <GroceryReviewList items={list} title={"Покупки за меню от " + menu.start_date}/>
                </details>
              </>}
            {(items ?? []).length > 500 && <p role="alert" className="alert">
              Показани са само първите 500 продукта. Списъкът може да е непълен.</p>}
            <p className="note">Цените са записани стойности, не гаранция за цената на касата. Проверявай разфасовките, количествата и алергените.</p>
          </section>
        </>}
  </div></AppShell>;
}
