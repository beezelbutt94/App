"use client";

import { useState } from "react";
import type { Lang } from "@/lib/legal";
import { estimateSavings, formatEur, PLAN_PER_WEEK } from "@/lib/savings";

const COPY = {
  bg: {
    title: "Пресметни спестяванията си",
    spend: "Колко харчите за храна на седмица?",
    perWeek: "на седмица", perYear: "на година",
    could: "Можете да спестите",
    net: (n: string, plan: string) => `След годишния абонамент (${plan} на седмица) остават около ${n} на седмица в джоба ви.`,
    notWorth: (plan: string) => `При тази сметка абонаментът (${plan} на седмица) може да струва колкото спестява — пробвайте безплатното първо меню и вижте сами.`,
    note: "Оценка: броим само покупките на промоция (10–20 % от сметката) — толкова спестяват менютата ни. Точната сума за всеки продукт виждате в приложението.",
  },
  en: {
    title: "Calculate your savings",
    spend: "How much do you spend on groceries per week?",
    perWeek: "per week", perYear: "per year",
    could: "You could save",
    net: (n: string, plan: string) => `After the yearly plan (${plan} a week) that leaves about ${n} a week in your pocket.`,
    notWorth: (plan: string) => `At this spend the plan (${plan} a week) may cost about what it saves — try the free first menu and see for yourself.`,
    note: "Estimate: we only count buying on promotion (10–20% of the bill), which is what our menus save. The app shows the exact amount for every product.",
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
