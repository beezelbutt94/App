"use client";

import { useState } from "react";
import type { Lang } from "@/lib/legal";
import { estimateSavings, formatEur, PLAN_PER_WEEK } from "@/lib/savings";

const COPY = {
  bg: {
    title: "Какво би означавало да спестяваш?",
    spend: "Колко харчите за храна на седмица?",
    perWeek: "на седмица", perYear: "на година",
    could: "Хипотетично спестяване",
    net: (n: string, plan: string) => `След годишния абонамент (${plan} на седмица) остават около ${n} на седмица в джоба ви.`,
    notWorth: (plan: string) => `При тази сметка абонаментът (${plan} на седмица) може да струва колкото спестява — пробвайте безплатното първо меню и вижте сами.`,
    note: "Сценарий, не обещание: допуснати са 10–20% спестявания върху седмичния бюджет. Това не са измерени резултати на КоШиЯм. Реалните цени и спестявания зависят от магазините, офертите и покупките.",
  },
  en: {
    title: "What could saving look like?",
    spend: "How much do you spend on groceries per week?",
    perWeek: "per week", perYear: "per year",
    could: "Hypothetical savings",
    net: (n: string, plan: string) => `After the yearly plan (${plan} a week) that leaves about ${n} a week in your pocket.`,
    notWorth: (plan: string) => `At this spend the plan (${plan} a week) may cost about what it saves — try the free first menu and see for yourself.`,
    note: "Illustrative scenario, not a promise: assumes 10–20% savings on weekly spending. These are not measured KoShiYam outcomes. Real savings depend on shops, offers and what you buy.",
  },
} as const;

export function SavingsCalculator({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const [raw, setRaw] = useState("80");
  const parsed = Number(raw.replace(",", "."));
  const spend = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 5000) : 0;
  const s = estimateSavings(spend);
  const plan = formatEur(PLAN_PER_WEEK, lang, 2);
  return (
    <section className="block" id="savings">
      <h2>{c.title}</h2>
      <div className="card calc">
        <label htmlFor="spend">{c.spend}</label>
        <div className="calc-input">
          <input id="spend" type="number" inputMode="decimal" min={0} max={5000} step={1} value={raw}
            onChange={(e) => setRaw(e.target.value)} className="num" />
          <span className="unit">€</span>
        </div>
        <div className="calc-result" aria-live="polite">
          <div>
            <div className="note">{c.could}</div>
            <div className="price num">{formatEur(s.weeklyLow, lang)}–{formatEur(s.weeklyHigh, lang)} <small>{c.perWeek}</small></div>
            <div className="num">{formatEur(s.yearlyLow, lang)}–{formatEur(s.yearlyHigh, lang)} {c.perYear}</div>
          </div>
          <p>{s.netWeekly > 0.5 ? c.net(formatEur(s.netWeekly, lang, 2), plan) : c.notWorth(plan)}</p>
        </div>
        <p className="note">{c.note}</p>
      </div>
    </section>
  );
}
