import { dateForDay, type DayView } from "@/lib/mealPlanView";
import styles from "./WeekAtGlance.module.css";

const mealNames: Record<string, string> = {
  breakfast: "Закуска",
  lunch: "Обяд",
  dinner: "Вечеря",
  snack: "Междинно",
};
const dateLabel = (iso: string) =>
  new Intl.DateTimeFormat("bg-BG", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(iso + "T12:00:00Z"));

/** Navigation only: every dish shown here already belongs to the RLS-authorized saved plan. */
export default function WeekAtGlance({ days, startDate, today }: {
  days: readonly DayView[];
  startDate: string;
  today: string;
}) {
  if (days.length === 0) return null;
  const ordered = [...days].sort((a, b) => a.day - b.day);
  return <section className={styles.summary + " no-print"} aria-labelledby="week-at-glance-title">
    <div className={styles.heading}>
      <div>
        <p className={styles.kicker}>Седмично меню</p>
        <h2 id="week-at-glance-title">Дните накратко</h2>
      </div>
      <span className={styles.count}>{ordered.length} {ordered.length === 1 ? "ден" : "дни"}</span>
    </div>
    <nav aria-label="Премини към ден от менюто">
      <ol className={styles.grid}>
        {ordered.map(day => {
          const iso = dateForDay(startDate, day.day);
          const isToday = iso === today;
          return <li key={day.day} className={isToday ? styles.current : undefined}>
            <a href={"#day-" + day.day} aria-current={isToday ? "date" : undefined}>
              <span className={styles.dayHeading}>
                <strong>Ден {day.day + 1}</strong>
                {isToday && <span className={styles.today}>Днес</span>}
              </span>
              <time dateTime={iso} className={styles.date}>{dateLabel(iso)}</time>
              {day.meals.length > 0
                ? <ul className={styles.mealList}>{day.meals.map((meal, index) =>
                    <li key={index}><span>{mealNames[meal.kind] ?? "Хранене"}</span><strong>{meal.title}</strong></li>
                  )}</ul>
                : <p className={styles.empty}>Няма записани хранения</p>}
            </a>
          </li>;
        })}
      </ol>
    </nav>
    <p className={styles.note}>Избери ден, за да видиш съставките и стъпките на запазените рецепти по-долу.</p>
  </section>;
}
