import Link from "next/link";
import { focusDay, type FocusDay } from "@/lib/todayOverview";
import styles from "./TodayOverview.module.css";

type Props = {
  menuId: string;
  startDate: string;
  plan: unknown;
  today: string;
  safetyCheckPassed: boolean;
};

const mealNames: Record<string, string> = {
  breakfast: "Закуска",
  lunch: "Обяд",
  dinner: "Вечеря",
  snack: "Междинно хранене",
};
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
export default function TodayOverview({ menuId, startDate, plan, today, safetyCheckPassed }: Props) {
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

    {!safetyCheckPassed &&
      <p role="status" className={styles.warning}>Автоматичната проверка на хранителните ограничения не е потвърдена за това меню.</p>}
    <p className={styles.disclaimer}>Преди готвене и пазаруване винаги проверявай етикетите за алергени.</p>

    <div className={styles.actions}>
      <Link className={styles.primary} href={"/app/menus/" + menuId}>Отвори рецептите</Link>
      <a className={styles.secondary} href="#shopping-list">Към покупките</a>
    </div>
  </section>;
}
