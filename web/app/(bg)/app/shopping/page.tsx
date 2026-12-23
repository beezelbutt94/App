import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { KoIcon } from "@/components/KoIcon";
import GroceryReviewList from "@/components/GroceryReviewList";
import ShoppingMode from "@/components/ShoppingMode";
import OfflineSync from "@/components/OfflineSync";
import { sessionClient } from "@/lib/supabase";
import { LIST_COLUMNS, listItems } from "@/lib/ingredientList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моят списък за покупки | КоШиЯм" };

export default async function ShoppingPage() {
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  // No service-role access: RLS filters both menus and grocery items.
  const { data: menus, error: menuError } = await db.from("menus")
    .select("id,start_date,days,safety_check_passed,status")
    .eq("status", "ready").order("created_at", { ascending: false }).limit(1);
  const menu = menus?.[0];
  const { data: items, error: itemError } = menu
    ? await db.from("grocery_items")
        .select(LIST_COLUMNS).eq("menu_id", menu.id).order("id").limit(501)
    : { data: [], error: null };
  const list = listItems((items ?? []).slice(0, 500));

  return <AppShell lang="bg" userId={user.id}><div className="wrap ks-app-page">
    <OfflineSync userId={user.id}/>
    <Link href="/app" className="ks-text-link">← Моят ден</Link>
    <p className="ks-eyebrow" style={{ marginTop: 28 }}><KoIcon name="basket" size={18}/> ПАЗАРУВАНЕ</p>
    <h1>Моят списък за покупки</h1>
    <p>Продуктите за рецептите в менюто, с количествата, които те изискват. Отмятай купеното: отметките се пазят на телефона и без интернет и се записват в профила, щом има връзка.</p>
    {menuError || itemError
      ? <div className="alert" role="alert">Не успяхме да заредим списъка. Опитай отново по-късно.</div>
      : !menu
        ? <div className="card"><h2>Все още нямаш готов списък</h2>
            <p>Генерирай меню и продуктите за рецептите в него ще се появят тук.</p>
            <Link href="/app" className="btn">Към „Моят ден“</Link></div>
        : <>
          <div className="card"><strong>Меню от {menu.start_date} · {menu.days} дни</strong>
            {" · "}<Link href={"/app/menus/" + menu.id}>Преглед на седмицата</Link>
            {!menu.safety_check_passed &&
              <p role="status" className="alert">Проверката за алергени и ограничения не е потвърдена за това меню. Прегледай продуктите и етикетите преди покупка.</p>}
          </div>
          <section className="block">
            {list.length === 0
              ? <p className="card">Няма записани продукти за това меню.</p>
              : <>
                <ShoppingMode userId={user.id} menuId={menu.id} items={list}/>
                <details className="shop-review no-print">
                  <summary>Подробен преглед и търсене</summary>
                  <GroceryReviewList items={list} title={"Покупки за меню от " + menu.start_date}/>
                </details>
              </>}
            {(items ?? []).length > 500 && <p role="alert" className="alert">
              Показани са само първите 500 продукта. Списъкът може да е непълен.</p>}
            <p className="note">Количествата са изчислени от рецептите в менюто. Проверявай етикетите за алергени на всеки продукт.</p>
          </section>
        </>}
  </div></AppShell>;
}
