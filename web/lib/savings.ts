// The landing page's "Calculate your savings" widget. Deliberately conservative: it only counts buying
// on promotion (10–20 % of the grocery bill, the range our generated menus land in), not less waste.

export const SAVINGS_RATE = { low: 0.1, high: 0.2 } as const;
const WEEKS_PER_YEAR = 52;

/** Cheapest plan per week: the yearly plan, €200 / 52 weeks. */
export const PLAN_PER_WEEK = 200 / WEEKS_PER_YEAR;

export interface SavingsEstimate {
  weeklyLow: number; weeklyHigh: number;
  yearlyLow: number; yearlyHigh: number;
  /** Mid-range weekly saving minus the yearly plan's weekly cost; can be negative for small bills. */
  netWeekly: number;
}

export function estimateSavings(weeklySpendEur: number): SavingsEstimate {
  const spend = Math.max(0, Number.isFinite(weeklySpendEur) ? weeklySpendEur : 0);
  const weeklyLow = spend * SAVINGS_RATE.low;
  const weeklyHigh = spend * SAVINGS_RATE.high;
  return {
    weeklyLow, weeklyHigh,
    yearlyLow: weeklyLow * WEEKS_PER_YEAR, yearlyHigh: weeklyHigh * WEEKS_PER_YEAR,
    netWeekly: (weeklyLow + weeklyHigh) / 2 - PLAN_PER_WEEK,
  };
}

export function formatEur(n: number, lang: "bg" | "en", digits = 0): string {
  const v = n.toLocaleString(lang === "bg" ? "bg-BG" : "en-IE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return lang === "bg" ? `${v} €` : `€${v}`;
}
