import { dateForDay, projectWeek, type MealView } from "./mealPlanView";

/** Always calculate the household day in Bulgaria rather than relying on a UTC server date. */
export function todayInSofia(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Sofia", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const value = (name: string) => parts.find(part => part.type === name)?.value ?? "";
  return [value("year"), value("month"), value("day")].join("-");
}

const validDay = (date: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date + "T12:00:00Z");
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
};

export type FocusDay =
  | { kind: "today" | "upcoming"; date: string; meals: MealView[] }
  | { kind: "finished" | "unavailable" };

/** Display-only: never moves or generates a meal, and never assumes an old plan is current. */
export function focusDay(plan: unknown, startDate: string, today: string): FocusDay {
  if (!validDay(startDate) || !validDay(today)) return { kind: "unavailable" };
  const days = projectWeek(plan)
    .map(day => ({ ...day, date: dateForDay(startDate, day.day) }))
    .filter(day => validDay(day.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (days.length === 0) return { kind: "unavailable" };
  const current = days.find(day => day.date === today);
  if (current) return { kind: "today", date: current.date, meals: current.meals };
  const next = days.find(day => day.date > today);
  if (next) return { kind: "upcoming", date: next.date, meals: next.meals };
  return { kind: "finished" };
}

/** Prefer the menu covering today, then the nearest upcoming plan, then recent history.
 * Keep the existing input order (newest-created first) when two active plans overlap.
 */
export function chooseRelevantMenu<T extends { status: string; start_date: string; days: number }>(
  menus: readonly T[], today: string,
): T | undefined {
  const ready = menus.filter(menu => menu.status === "ready");
  if (!validDay(today)) return ready[0];
  const coversToday = (menu: T) => validDay(menu.start_date)
    && Number.isInteger(menu.days) && menu.days >= 1 && menu.days <= 31
    && menu.start_date <= today && dateForDay(menu.start_date, menu.days - 1) >= today;
  const current = ready.find(coversToday);
  if (current) return current;
  const upcoming = ready.filter(menu => validDay(menu.start_date) && menu.start_date > today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  return upcoming[0] ?? ready[0];
}
