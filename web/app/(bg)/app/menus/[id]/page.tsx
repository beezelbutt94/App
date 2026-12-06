import { screenPurchases, reviewSource, basketWarning } from "@/lib/savedPurchases";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import PrintMenuButton from "@/components/PrintMenuButton";
import GroceryReviewList from "@/components/GroceryReviewList";
import WeekAtGlance from "@/components/WeekAtGlance";
import OfflineSnapshotWriter from "@/components/OfflineSnapshotWriter";
import MealSwap, { type BookOption } from "@/components/MealSwap";
import { pinMealToBook } from "../../recipes/actions";
import { todayInSofia } from "@/lib/todayOverview";
import { formatMenuDay, planNotes, projectLittleOnes, projectWeek } from "@/lib/mealPlanView";
import { sessionClient } from "@/lib/supabase";
import { priceCoverage, reconciledCost } from "@/lib/groceryPriceCoverage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Седмично меню | КоШиЯм" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };
const NOTICES: Record<string, string> = {
  pinned: "Ястието е запазено в твоята книга с рецепти.",
  pin_error: "Ястието не може да бъде запазено. Опитай отново.",
  book_full: "Книгата е пълна (200 рецепти). Изтрий някоя, за да добавиш нова.",
  invalid: "Невалидна заявка.",
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const eur = (v: unknown) => Number.isFinite(Number(v))
  ? new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(Number(v)) : "—";
const mealName: Record<string, string> = { breakfast: "Закуска", lunch: "Обяд", dinner: "Вечеря", snack: "Междинно хранене" };
const dietName: Record<string, string> = {
  omnivore: "смесено хранене",
  vegetarian: "вегетарианско хранене",
  vegan: "веган хранене",
  pescatarian: "пескетарианско хранене",
  keto: "кето режим",
  low_carb: "нисковъглехидратно хранене",
  gluten_free: "безглутеново хранене",
  halal: "халал хранене",
};

export default async function MenuDetails({ params, searchParams }: Props) {
  const { id } = await params;
  const { notice } = await searchParams;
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
  const little = menu.status === "ready" ? projectLittleOnes(menu.plan) : [];
  const notes = menu.status === "ready" ? planNotes(menu.plan) : [];
  const { data: savedItems, error: groceryError } = await db.from("grocery_items")
    .select("id,ingredient_id,product_id,display_name,quantity_needed,unit,packs,cost_eur,checked,price_source,category")
    .eq("menu_id", menu.id).order("display_name").limit(501);
  if (groceryError) throw new Error("Unable to load grocery list");
  const items = screenPurchases(savedItems ?? []);
  const purchaseReview = items.some(item => item.price_source === reviewSource);
  const coverage = priceCoverage(items);
  const total = items && items.length <= 500 ? reconciledCost(items, menu.total_cost_eur) : null;
  // Only the person who generated the menu may change it; household members see it read-only.
  const owner = menu.user_id === user.id && menu.status === "ready";
  const bookRows = owner ? (await db.from("personal_recipe_drafts").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(200)).data ?? [] : [];
  const book: BookOption[] = (bookRows as { id: string; title: string; ingredients_json?: unknown }[])
    .filter((r) => Array.isArray(r.ingredients_json)).map((r) => ({ id: r.id, title: r.title }));

  return <AppShell lang="bg" userId={user.id}>
    <div className="wrap printable-menu" style={{ paddingTop: 32, paddingBottom: 64 }}>
      <div className="no-print"><Link href="/app">← Всички менюта</Link></div>
      <h1>Меню от {formatMenuDay(menu.start_date)}</h1>
      {menu.status === "ready" && menu.safety_check_passed && (items ?? []).length <= 500 &&
        <OfflineSnapshotWriter userId={user.id} menu={{id:menu.id,start_date:menu.start_date,days:menu.days,
          plan:menu.plan,budget_eur:menu.budget_eur,total_cost_eur:total,
          price_data_stale:menu.price_data_stale,safety_check_passed:menu.safety_check_passed}}
          groceries={items ?? []}/> }
      {notice && NOTICES[notice] && <p role={notice === "pinned" ? "status" : "alert"} className={notice === "pinned" ? "note" : "alert"}>{NOTICES[notice]}</p>}
      <p>Период: {menu.days} дни · Бюджет: {eur(menu.budget_eur)} · {coverage.hasUnverified ? "Прогнозна кошница" : "Изчислена кошница"}: {total === null ? "Няма надеждна обща сума" : eur(total)}</p>
      <p className="note">Провери етикетите на конкретните опаковки и актуалните ограничения на домакинството. Запазеното меню може да е създадено с предишни настройки.</p>
      {coverage.hasUnverified && <p className="alert" role="status">Кошницата включва {coverage.estimatedCount} прогнозни и {coverage.unknownCount} непотвърдени цени. Общата стойност не е гарантирана цена на касата.</p>}
      {(!menu.safety_check_passed || menu.price_data_stale) &&
        <p className="alert" role="status">Провери актуалните цени и всички алергени. Менюто няма потвърдена безопасност или съдържа остарели цени.</p>}
      <p className="note">Запазеното меню не потвърждава състава на всяка опаковка. Провери етикета и предупрежденията за алергени преди покупка.</p>
      {purchaseReview && <p role="alert" className="alert">{basketWarning}</p>}
      <nav className="no-print" aria-label="Експорт на меню">
        {!purchaseReview && <>
        <a href={`/app/menus/${id}/export`} className="btn secondary">Изтегли покупки за Excel (.xlsx)</a>
        <details className="no-print"><summary>Други формати за изтегляне</summary>
          <p><a href={`/app/menus/${id}/export?format=csv`}>CSV (UTF-8, запетая)</a></p>
          <p><a href={`/app/menus/${id}/export?format=csv&delimiter=semicolon`}>CSV (UTF-8, точка и запетая)</a></p>
        </details>
        </>}
        <PrintMenuButton />
      </nav>
      <section className="block" id="week-details">
        {days.length > 0 && <WeekAtGlance days={days} startDate={menu.start_date} today={todayInSofia()} />}
        <h2>Рецепти и стъпки за готвене</h2>
        {days.length === 0 ? <p>Няма готови детайли за преглед. Провери отново след генерирането.</p>
          : <div className="recipe-days">
            {days.map(day => <section className="card recipe-day" id={`day-${day.day}`} key={day.day}>
              <h3>Ден {day.day + 1} · {formatMenuDay(menu.start_date, day.day)}</h3>
              {day.meals.map((meal, i) => <details className="recipe-meal" key={i}>
                <summary><span className="recipe-meal-kind">{mealName[meal.kind] ?? meal.kind}</span><strong>{meal.title}</strong>{meal.minutes !== null && <time className="recipe-meal-duration" dateTime={`PT${meal.minutes}M`} aria-label={`Приготвяне за ${meal.minutes} минути`}>{meal.minutes} мин</time>}</summary>
                <div className="recipe-meal-body">
                {meal.ingredients && <div>
                  <p><strong>Необходими продукти за домакинството</strong></p>
                  {meal.ingredients.length > 0
                    ? <ul>{meal.ingredients.map((ingredient, j) =>
                        <li key={j}>{ingredient.name} — {ingredient.amount}</li>)}</ul>
                    : <p className="note">Няма записани количества за тази рецепта.</p>}
                </div>}
                {meal.addOns?.map((addon, j) => <div key={j}>
                  <p><strong>Допълнение за {dietName[addon.diet] ?? addon.diet}</strong>{addon.note ? ` — ${addon.note}` : ""}</p>
                  <ul>{addon.ingredients.map((ingredient, k) =>
                    <li key={k}>{ingredient.name} — {ingredient.amount}</li>)}</ul>
                </div>)}
                {meal.steps.length > 0 && <ol>{meal.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>}
                {meal.culinaryReference && <p><a href={meal.culinaryReference} rel="noreferrer">Кулинарен източник</a></p>}
                {meal.recipeId && <div className="account-actions no-print">
                  {owner && <MealSwap key={`${user.id}:${menu.id}`} userId={user.id} menuId={menu.id} recipeId={meal.recipeId} day={day.day} mealIndex={i} title={meal.title} book={book} />}
                  <form action={pinMealToBook}><input type="hidden" name="menu_id" value={menu.id} /><input type="hidden" name="recipe_id" value={meal.recipeId} /><button type="submit" className="btn secondary">Запази в книгата</button></form>
                </div>}
                </div>
              </details>)}
            </section>)}
          </div>}
      </section>
      {little.map((group) => <section className="block" id={`little-${group.stage}`} key={group.stage}>
        <h2>{group.stage === "baby" ? "Бебешко меню (6–11 месеца)" : "Меню за малки деца (1–2 години)"}</h2>
        <p>Отделни рецепти за {group.children === 1 ? "едно дете" : `${group.children} деца`}. Продуктите са включени в списъка за пазаруване по-долу.</p>
        {group.notes.map((note, i) => <p className="alert" role="note" key={i}>{note}</p>)}
        <div className="recipe-days">
          {group.days.map(day => <section className="card recipe-day" key={day.day}>
            <h3>Ден {day.day + 1} · {formatMenuDay(menu.start_date, day.day)}</h3>
            {day.meals.length === 0 && <p className="note">Няма подходяща рецепта за този ден при избраните магазини и ограничения.</p>}
            {day.meals.map((meal, i) => <details className="recipe-meal" key={i}>
              <summary><span className="recipe-meal-kind">{mealName[meal.kind] ?? meal.kind}</span><strong>{meal.title}</strong>{meal.minutes !== null && <time className="recipe-meal-duration" dateTime={`PT${meal.minutes}M`} aria-label={`Приготвяне за ${meal.minutes} минути`}>{meal.minutes} мин</time>}</summary>
              <div className="recipe-meal-body">
                {meal.ingredients && meal.ingredients.length > 0 && <div>
                  <p><strong>Продукти за {group.children === 1 ? "едно дете" : `${group.children} деца`}</strong></p>
                  <ul>{meal.ingredients.map((ingredient, j) => <li key={j}>{ingredient.name} — {ingredient.amount}</li>)}</ul>
                </div>}
                {meal.steps.length > 0 && <ol>{meal.steps.map((s, j) => <li key={j}>{s}</li>)}</ol>}
              </div>
            </details>)}
          </section>)}
        </div>
      </section>)}
      {notes.length > 0 && <section className="block" id="menu-notes">
        <h2>Бележки към менюто</h2>
        <ul>{notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
      </section>}
      <p className="note">Когато стара рецепта съдържа картофи или други поддържани плодове и зеленчуци на брой, екранът показва приблизително тегло със знака ≈. Яйцата остават на брой. Това е само помощ за готвене: не променя запазените количества, цените или списъка за покупки.</p>
      <section className="block">
        <h2>Списък за пазаруване</h2>
        {(items ?? []).length === 0 ? <p>Няма записани покупки.</p>
          : <GroceryReviewList items={items ?? []} title={`Покупки за меню от ${formatMenuDay(menu.start_date)}`} />}
        {(items ?? []).length > 500 && <p role="alert">Списъкът е по-дълъг от 500 позиции. Експортът отказва непълни данни.</p>}
        <p className="note">Ориентировъчните цени не са гарантирани. Провери разфасовките и количествата преди покупка.</p>
      </section>
    </div>
  </AppShell>;
}
