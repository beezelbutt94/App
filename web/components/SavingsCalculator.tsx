"use client";

import { useState } from "react";
import type { Lang } from "@/lib/legal";
import { estimateSavings, formatEur } from "@/lib/savings";

const COPY = {
  bg: {
    title: "Пресметни спестяванията си",
    spend: "Колко харчите за храна на седмица?",
    perWeek: "на седмица", perYear: "на година",
    could: "Можете да спестите",
    note: "Оценка: броим само покупките на промоция (10–20 % от сметката) — толкова спестяват менютата ни. Точната сума за всеки продукт виждате в приложението.",
  },
  en: {
    title: "Calculate your savings",
    spend: "How much do you spend on groceries per week?",
    perWeek: "per week", perYear: "per year",
    could: "You could save",
    note: "Estimate: we only count buying on promotion (10–20% of the bill), which is what our menus save. The app shows the exact amount for every product.",
  },
} as const;

export function SavingsCalculator({ lang }: { lang: Lang }) {
  const c = COPY[lang];
  const [raw, setRaw] = useState("80");
  const parsed = Number(raw.replace(",", "."));
  const spend = Number.isFinite(parsed) ? Math.min(Math.max(parsed, 0), 5000) : 0;
  const s = estimateSavings(spend);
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
        </div>
        <p className="note">{c.note}</p>
      </div>
    </section>
  );
}
