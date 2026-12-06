"use client";

import { useCallback, useMemo, useState } from "react";
import TransientToast from "./TransientToast";
import { reviewSource, purchaseWarning, basketWarning } from "@/lib/savedPurchases";
import { quantityReview, filterGroceryItems, type GroceryQuantity } from "@/lib/groceryReview";
import priceStyles from "./GroceryPrice.module.css";
import { priceCoverage, priceTotals } from "@/lib/groceryPriceCoverage";
import {formatPurchaseQuantity,groupByShoppingSection} from "@/lib/groceryPresentation";

export type GroceryReviewItem = GroceryQuantity & {
  id: string;
  cost_eur: number;
  price_source: string;
  checked: boolean;
  category?: string | null;
};

const decimal = (value: number) => Number.isFinite(Number(value))
  ? new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 3 }).format(Number(value)) : "—";
const eur = (value: number) => Number.isFinite(Number(value))
  ? new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(Number(value)) : "—";

/** Source category is not a live freshness check. Never display statistical baseline as a shop price. */
export function shownPrice(item: GroceryReviewItem): string {
  if (!Number.isFinite(item.cost_eur) || item.cost_eur <= 0) return "—";
  return item.price_source === "kzp_open_data" || item.price_source === "scraper"
    ? eur(item.cost_eur) : "—";
}
export function sourceLabel(source: string): string {
  if (source === "kzp_open_data") return "Публични ценови данни";
  if (source === "scraper") return "Записана каталожна цена";
  if (source === "baseline") return "Ориентировъчна оценка — без точна цена";
  return "Непотвърден източник";
}

/** Read-only browser view. Filtering never edits the shared Android grocery state. */
export default function GroceryReviewList({ items, title }: { items: GroceryReviewItem[]; title: string }) {
  const [query, setQuery] = useState("");
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);
  const actionable = items.filter(item => item.price_source !== reviewSource);
  const purchased = actionable.filter(item => item.checked).length;
  const coverage = useMemo(() => priceCoverage(items), [items]);
  const totals = useMemo(() => priceTotals(items), [items]);
  const unconfirmedPrices = coverage.estimatedCount + coverage.unknownCount;
  const warnings = useMemo(() => items.filter(item => quantityReview(item) !== null).length, [items]);
  const visible = useMemo(() => filterGroceryItems(items, { query, remainingOnly, reviewOnly }),
    [items, query, remainingOnly, reviewOnly]);
  const clear = () => {
    setQuery(""); setRemainingOnly(false); setReviewOnly(false);
    setToast("Филтрите са изчистени.");
  };
  const sections=useMemo(()=>groupByShoppingSection(visible),[visible]);
  return <div className="grocery-workspace">
    <div className="grocery-summary">
      <div>
        <strong className="num">{purchased} / {actionable.length}</strong>
        <span>отбелязани като купени</span>
      </div>
      <p>За заредените продукти · по записани цени {eur(totals.recorded / 100)} · по оценки {eur(totals.estimated / 100)} · без цена {totals.unknown}</p>
      {actionable.length !== items.length && <p className="alert" role="alert">{basketWarning}</p>}
      <progress max={Math.max(actionable.length, 1)} value={purchased} aria-label="Напредък на покупките" />
      {warnings > 0 && <p className="grocery-warning-summary" role="status">
        {warnings} {warnings === 1 ? "продукт изисква" : "продукта изискват"} проверка на съставката или количеството.
      </p>}
      {unconfirmedPrices > 0 && <p className={priceStyles.notice} role="status">
        За {unconfirmedPrices} {unconfirmedPrices === 1 ? "продукт" : "продукта"} няма потвърдена записана каталожна цена ({coverage.estimatedCount} с прогнозна цена, {coverage.unknownCount} без надеждна стойност). Общата изчислена кошница съдържа ориентировъчни стойности и не е гарантирана цена на касата. Показаните спестявания също са само прогноза.
      </p>}
    </div>
    <div className="grocery-controls">
      <label htmlFor="grocery-search">Търси продукт
        <input id="grocery-search" type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Напр. яйца, картофи…" />
      </label>
      <button type="button" aria-pressed={remainingOnly} onClick={() => setRemainingOnly(v => !v)}>
        Само за купуване
      </button>
      <button type="button" aria-pressed={reviewOnly} onClick={() => setReviewOnly(v => !v)}
        disabled={warnings === 0}>За проверка ({warnings})</button>
      <button type="button" className="grocery-clear" onClick={clear}
        disabled={!query && !remainingOnly && !reviewOnly}>Изчисти</button>
    </div>
    <p className="note" role="status" aria-live="polite">Показани {visible.length} от {items.length} продукта.</p>
    {visible.length ? <>
    <div className="table-wrap grocery-table-wrap">
      <table className="data grocery-table">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Продукт</th><th scope="col">Количество</th>
          <th scope="col">Опаковки</th><th scope="col">Цена</th><th scope="col">Статус</th></tr></thead>
        <tbody>{visible.map(item => {
          if (item.price_source === reviewSource) return <tr key={item.id} className="grocery-review-row">
            <td colSpan={5}><strong>{item.display_name}</strong><p className="alert">{purchaseWarning}</p></td>
          </tr>;
          const warning = quantityReview(item);
          return <tr key={item.id} className={warning ? "grocery-review-row" : undefined}>
            <td data-label="Продукт"><strong>{item.display_name}</strong>
              {warning && <span className="grocery-review-text">Провери: {warning}</span>}</td>
            <td data-label="Количество" className="num">{formatPurchaseQuantity(item.quantity_needed,item.unit)}</td>
            <td data-label="Опаковки" className="num">{decimal(item.packs)}</td>
            <td data-label="Цена" className="num">{shownPrice(item)}
              <span className={priceStyles.source}>{sourceLabel(item.price_source)}</span></td>
            <td data-label="Статус"><span className={item.checked ? "grocery-done" : "grocery-pending"}>
              {item.checked ? "Купено" : "За купуване"}</span></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="grocery-mobile-list" aria-label="Покупки по категории">
      {sections.map(section=><section key={section.label} className="grocery-mobile-section">
        <h3>{section.label} <small>({section.items.length})</small></h3>
        <ul>{section.items.map(item=>{
          if (item.price_source === reviewSource) return <li key={item.id} className="grocery-mobile-card">
            <strong>{item.display_name}</strong><p className="alert">{purchaseWarning}</p>
          </li>;
          const warning=quantityReview(item);
          return <li key={item.id} className="grocery-mobile-card">
            <div className="grocery-mobile-heading"><strong>{item.display_name}</strong>
              <span className={item.checked?"grocery-done":"grocery-pending"}>{item.checked?"Купено":"За купуване"}</span>
            </div>
            <dl>
              <div><dt>Необходимо</dt><dd>{formatPurchaseQuantity(item.quantity_needed,item.unit)}</dd></div>
              <div><dt>Опаковки</dt><dd>{decimal(item.packs)} бр.</dd></div>
              <div><dt>Записана цена</dt><dd>{shownPrice(item)}</dd></div>
            </dl>
            <p className="note">{sourceLabel(item.price_source)}</p>
            {warning&&<p className="grocery-warning-summary">Провери: {warning}</p>}
          </li>;
        })}</ul>
      </section>)}
    </div>
    </> : <div className="card grocery-empty">
      Няма продукти, които отговарят на филтрите. <button type="button" onClick={clear}>Покажи всички</button>
    </div>}
    {/* Printing must include every item, even when the on-screen list is filtered. */}
    <div className="grocery-print-only">
      <table className="data">
        <caption>{title} — пълен списък ({items.length} продукта)</caption>
        <thead><tr><th>Продукт</th><th>Количество</th><th>Опаковки</th><th>Цена</th><th>Купено</th></tr></thead>
        <tbody>{items.map(item => item.price_source === reviewSource
          ? <tr key={item.id}><td colSpan={5}><strong>{purchaseWarning}</strong> {item.display_name}</td></tr>
          : <tr key={item.id}>
          <td>{item.display_name}</td><td>{decimal(item.quantity_needed)} {item.unit}</td>
          <td>{decimal(item.packs)}</td><td>{shownPrice(item)} — {sourceLabel(item.price_source)}</td>
          <td>{item.checked ? "Да" : "Не"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {toast && <TransientToast message={toast} onDismiss={dismissToast} />}
    <p className="note">Това е преглед на записаните данни, а не потвърждение на правилни количества, цени или алергени. Записаните каталожни цени може да са остарели; точните стойности от статистическа baseline оценка са скрити. Филтрите не променят записания списък за покупки.</p>
  </div>;
}
