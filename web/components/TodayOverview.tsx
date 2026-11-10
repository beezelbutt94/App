import Link from "next/link";
import { focusDay, type FocusDay } from "@/lib/todayOverview";
import styles from "./TodayOverview.module.css";

type Props = {
  menuId: string;
  startDate: string;
  plan: unknown;
  today: string;
  budgetEur: number;
  totalCostEur: number | null;
  priceDataStale: boolean;
  safetyCheckPassed: boolean;
  hasEstimatedPrices: boolean;
};

const mealNames: Record<string, string> = {
  breakfast: "Закуска",
  lunch: "Обяд",
  dinner: "Вечеря",
  snack: "Междинно хранене",
};
const euro = (value: number | null) =>
  value !== null && Number.isFinite(value)
    ? new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(value)
    : "—";
const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("bg-BG", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })
    .format(new Date(iso + "T12:00:00Z"));

function MealContent({ focus }: { focus: Extract<FocusDay, { kind: "today" | "upcoming" }> }) {
  return <>
    <p className={styles.date}>{dayLabel(focus.date)}</p>
    {focus.meals.length === 0
      ? <p className={styles.empty}>Няма записани хранения за този ден. Отвори пълния план за повече информация.</p>
      : <ol className={styles.meals}>
          {focus.meals.map((meal, index) => <li className={styles.meal} key={index}>
            <div>
              <span className={styles.mealKind}>{mealNames[meal.kind] ?? "Хранене"}</span>
              <strong>{meal.title}</strong>
            </div>
            {meal.minutes !== null && <span className={styles.minutes}>{meal.minutes} мин</span>}
          </li>)}
        </ol>}
  </>;
}

/** Server-rendered summary of the signed-in user's persisted, RLS-authorized plan. */
export default function TodayOverview({
  menuId, startDate, plan, today, budgetEur, totalCostEur, priceDataStale, safetyCheckPassed, hasEstimatedPrices,
}: Props) {
  const focus = focusDay(plan, startDate, today);
  const active = focus.kind === "today" || focus.kind === "upcoming";
  return <section className={styles.overview} aria-labelledby="today-overview-title">
    <div className={styles.topline}>
      <div>
        <p className={styles.eyebrow}>{active ? "План за хранене" : "Последно готово меню"}</p>
        <h2 id="today-overview-title">
          {focus.kind === "today" ? "Какво ще ям днес?" :
            focus.kind === "upcoming" ? "Следващото планирано хранене" :
            focus.kind === "finished" ? "Време е за ново меню" : "Менюто няма налични подробности"}
        </h2>
      </div>
      <Link className={styles.fullPlan} href={"/app/menus/" + menuId}>Цялата седмица</Link>
    </div>

    {active
      ? <MealContent focus={focus} />
      : <p className={styles.empty}>
          {focus.kind === "finished"
            ? "Последният записан план е приключил. Не показваме стари рецепти като днешни."
            : "Записаният план не съдържа достатъчно данни, за да покажем храненията по дни."}
        </p>}

    <dl className={styles.budget}>
      <div><dt>Бюджет</dt><dd>{euro(budgetEur)}</dd></div>
      <div><dt>{hasEstimatedPrices ? "Прогнозна кошница" : "Изчислена кошница"}</dt><dd>{euro(totalCostEur)}</dd></div>
    </dl>
    {totalCostEur !== null && Number.isFinite(totalCostEur) && totalCostEur > budgetEur &&
      <p role="alert" className={styles.warning}>Изчислената кошница надхвърля зададения бюджет. Провери пълния план.</p>}
    {!safetyCheckPassed &&
      <p role="status" className={styles.warning}>Автоматичната проверка на хранителните ограничения не е потвърдена за това меню.</p>}
    {hasEstimatedPrices && <p role="status" className={styles.warning}>Част от цените в тази кошница са ориентировъчни или непотвърдени. Показаната сума не е гарантирана цена на касата.</p>}
    {priceDataStale &&
      <p role="status" className={styles.warning}>Някои цени са ориентировъчни или остарели. Провери ги преди покупка.</p>}
    <p className={styles.disclaimer}>Преди готвене и пазаруване винаги проверявай етикетите за алергени и действителните магазинни цени.</p>

    <div className={styles.actions}>
      <Link className={styles.primary} href={"/app/menus/" + menuId}>Отвори рецептите</Link>
      <a className={styles.secondary} href="#shopping-list">Към покупките</a>
    </div>
  </section>;
}
