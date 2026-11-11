import Link from "next/link";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/SiteShell";
import { KoIcon } from "@/components/KoIcon";
import GroceryReviewList from "@/components/GroceryReviewList";
import { sessionClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const metadata = { title: "Моят списък за покупки | КоШиЯм" };

export default async function ShoppingPage() {
  const db = await sessionClient();
  const { data: { user }, error: authError } = await db.auth.getUser();
  if (authError || !user) redirect("/app/login");

  // No service-role access: RLS filters both menus and grocery items.
  const { data: menus, error: menuError } = await db.from("menus")
    .select("id,start_date,days,price_data_stale,safety_check_passed,status")
    .eq("status", "ready").order("created_at", { ascending: false }).limit(1);
  const menu = menus?.[0];
  const { data: items, error: itemError } = menu
    ? await db.from("grocery_items")
        .select("id,menu_id,display_name,quantity_needed,unit,packs,cost_eur,price_source,checked")
        .eq("menu_id", menu.id).order("display_name").limit(501)
    : { data: [], error: null };

  return <SiteShell lang="bg"><div className="wrap ks-app-page">
    <Link href="/app" className="ks-text-link">← Моето табло</Link>
    <p className="ks-eyebrow" style={{ marginTop: 28 }}><KoIcon name="basket" size={18}/> ПАЗАРУВАНЕ</p>
    <h1>Моят списък за покупки</h1>
    <p>Продуктите са от последното готово меню в профила ти. Проверявай мерните единици, опаковките, цените и алергените.</p>
    {menuError || itemError
      ? <div className="alert" role="alert">Не успяхме да заредим списъка. Опитай отново по-късно.</div>
      : !menu
        ? <div className="card"><h2>Все още нямаш готов списък</h2>
            <p>Създай меню в Android приложението. То ще се появи тук след синхронизация.</p>
            <Link href="/#download" className="btn">Към Android</Link></div>
        : <>
          <div className="card"><strong>Меню от {menu.start_date} · {menu.days} дни</strong>
            {" · "}<Link href={"/app/menus/" + menu.id}>Преглед на седмицата</Link>
            {(!menu.safety_check_passed || menu.price_data_stale) &&
              <p role="status" className="alert">Има непотвърдени проверки или ориентировъчни цени. Прегледай покупките.</p>}
          </div>
          <section className="block">
            {(items ?? []).length === 0
              ? <p className="card">Няма записани продукти за това меню.</p>
              : <GroceryReviewList items={(items ?? []).slice(0, 500)} title={"Покупки за меню от " + menu.start_date}/>}
            {(items ?? []).length > 500 && <p role="alert" className="alert">
              Показани са само първите 500 продукта. Списъкът може да е непълен.</p>}
          </section>
        </>}
  </div></SiteShell>;
}
