"use client";

import { useCallback, useMemo, useState } from "react";
import TransientToast from "./TransientToast";
import { quantityReview, filterGroceryItems } from "@/lib/groceryReview";
import { formatAmount, type ListItem } from "@/lib/ingredientList";
import { groupByShoppingSection } from "@/lib/groceryPresentation";

/** Read-only view of the list: each ingredient with the amount the recipes need. Filtering never edits the saved list. */
export default function GroceryReviewList({ items, title }: { items: ListItem[]; title: string }) {
  const [query, setQuery] = useState("");
  const [remainingOnly, setRemainingOnly] = useState(false);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);
  const purchased = items.filter(item => item.checked).length;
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
    {visible.length ? <>
    <div className="table-wrap grocery-table-wrap">
      <table className="data grocery-table">
        <caption>{title}</caption>
        <thead><tr><th scope="col">Продукт</th><th scope="col">Количество</th><th scope="col">Статус</th></tr></thead>
        <tbody>{visible.map(item => {
          const warning = quantityReview(item);
          return <tr key={item.id} className={warning ? "grocery-review-row" : undefined}>
            <td data-label="Продукт"><strong>{item.name}</strong>
              {warning && <span className="grocery-review-text">Провери: {warning}</span>}</td>
            <td data-label="Количество" className="num">{formatAmount(item.quantity_needed, item.unit)}</td>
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
          const warning=quantityReview(item);
          return <li key={item.id} className="grocery-mobile-card">
            <div className="grocery-mobile-heading"><strong>{item.name}</strong>
              <span className={item.checked?"grocery-done":"grocery-pending"}>{item.checked?"Купено":"За купуване"}</span>
            </div>
            <dl>
              <div><dt>Необходимо</dt><dd>{formatAmount(item.quantity_needed, item.unit)}</dd></div>
            </dl>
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
        <thead><tr><th>Продукт</th><th>Количество</th><th>Купено</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.id}>
          <td>{item.name}</td><td>{formatAmount(item.quantity_needed, item.unit)}</td>
          <td>{item.checked ? "Да" : "Не"}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {toast && <TransientToast message={toast} onDismiss={dismissToast} />}
    <p className="note">Количествата са това, което рецептите в менюто изискват, закръглени нагоре. Провери какво вече имаш у дома и етикетите за алергени. Филтрите не променят записания списък.</p>
  </div>;
}
