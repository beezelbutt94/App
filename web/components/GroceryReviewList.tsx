"use client";

import { useMemo, useState } from "react";
import { quantityReview, filterGroceryItems, type GroceryQuantity } from "@/lib/groceryReview";

export type GroceryReviewItem = GroceryQuantity & {
  id: string;
  cost_eur: number;
  checked: boolean;
};

const decimal = (value: number) => Number.isFinite(Number(value))
  ? new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 3 }).format(Number(value)) : "—";
const eur = (value: number) => Number.isFinite(Number(value))
  ? new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(Number(value)) : "—";

/** Read-only browser view. Filtering never edits the shared Android grocery state. */
export default function GroceryReviewList({ items, title }: { items: GroceryReviewItem[]; title: string }) {
  const [query, setQuery] = useState("");
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const purchased = items.filter(item => item.checked).length;
  const warnings = useMemo(() => items.filter(item => quantityReview(item) !== null).length, [items]);
  const visible = useMemo(() => filterGroceryItems(items, { query, remainingOnly, reviewOnly }),
    [items, query, remainingOnly, reviewOnly]);
  const clear = () => { setQuery(""); setRemainingOnly(false); setReviewOnly(false); };
  return <div className="grocery-workspace">
    <div className="grocery-summary">
      <div>
        <strong className="num">{purchased} / {items.length}</strong>
        <span>отбелязани като купени</span>
      </div>
      <progress max={Math.max(items.length, 1)} value={purchased} aria-label="Напредък на покупките" />
      {warnings > 0 && <p className="grocery-warning-summary" role="status">
        {warnings} {warnings === 1 ? "продукт изисква" : "продукта изискват"} проверка на количеството.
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
    {visible.length ? <div className="table-wrap grocery-table-wrap">
      <table className="data grocery-table">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Продукт</th><th scope="col">Количество</th>
          <th scope="col">Опаковки</th><th scope="col">Цена</th><th scope="col">Статус</th></tr></thead>
        <tbody>{visible.map(item => {
          const warning = quantityReview(item);
          return <tr key={item.id} className={warning ? "grocery-review-row" : undefined}>
            <td data-label="Продукт"><strong>{item.display_name}</strong>
              {warning && <span className="grocery-review-text">Провери: {warning}</span>}</td>
            <td data-label="Количество" className="num">{decimal(item.quantity_needed)} {item.unit}</td>
            <td data-label="Опаковки" className="num">{decimal(item.packs)}</td>
            <td data-label="Цена" className="num">{eur(item.cost_eur)}</td>
            <td data-label="Статус"><span className={item.checked ? "grocery-done" : "grocery-pending"}>
              {item.checked ? "Купено" : "За купуване"}</span></td>
          </tr>;
        })}</tbody>
      </table>
    </div> : <div className="card grocery-empty">
      Няма продукти, които отговарят на филтрите. <button type="button" onClick={clear}>Покажи всички</button>
    </div>}
    {/* Printing must include every item, even when the on-screen list is filtered. */}
    <div className="grocery-print-only">
      <table className="data">
        <caption>{title} — пълен списък ({items.length} продукта)</caption>
        <thead><tr><th>Продукт</th><th>Количество</th><th>Опаковки</th><th>Цена</th><th>Купено</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id}>
          <td>{item.display_name}</td><td>{decimal(item.quantity_needed)} {item.unit}</td>
          <td>{decimal(item.packs)}</td><td>{eur(item.cost_eur)}</td>
          <td>{item.checked ? "Да" : "Не"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="note">Това е преглед на записаните данни, а не потвърждение на правилни количества, цени или алергени. Филтрите не променят Android списъка.</p>
  </div>;
}
