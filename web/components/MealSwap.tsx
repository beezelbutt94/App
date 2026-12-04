"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type BookOption = { id: string; title: string };

export default function MealSwap({ menuId, day, mealIndex, title, book }: { menuId: string; day: number; mealIndex: number; title: string; book: BookOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("dislike_taste");
  const [source, setSource] = useState<"generated" | "book">("generated");
  const [draft, setDraft] = useState(book[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; problems?: string[] } | null>(null);
  const id = `swap-${day}-${mealIndex}`;

  async function swap() {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch("/app/api/swap", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ menu_id: menuId, day, meal_index: mealIndex, reason, source, ...(source === "book" ? { draft_id: draft } : {}) }) });
      const b = await r.json();
      if (!r.ok) { setMessage({ ok: false, text: b.error ?? "Неуспешна смяна.", problems: b.problems }); return; }
      setMessage({ ok: true, text: `Сменено с „${b.name}“. Списъкът за пазаруване е обновен. ${typeof b.total_cost_eur === "number" ? (b.estimated ? "Прогнозна кошница" : "Изчислена кошница") + " " + new Intl.NumberFormat("bg-BG", {style:"currency", currency:"EUR"}).format(b.total_cost_eur) : "Липсват данни за пълната сума."}` });
      setOpen(false);
      router.refresh();
    } catch { setMessage({ ok: false, text: "Няма връзка. Опитай отново." }); } finally { setBusy(false); }
  }

  return <div className="meal-swap no-print">
    {!open && <button type="button" className="btn secondary" aria-expanded={false} aria-controls={id} onClick={() => setOpen(true)}>Смени</button>}
    {open && <fieldset id={id} className="swap-box" disabled={busy}>
      <legend>Смени „{title}“</legend>
      <label>Защо?<select value={reason} onChange={(e) => setReason(e.target.value)}>
        <option value="dislike_taste">Не ни харесва</option><option value="too_difficult">Твърде сложно</option><option value="too_expensive">Твърде скъпо</option>
      </select></label>
      <label className="radio"><input type="radio" name={`${id}-source`} checked={source === "generated"} onChange={() => setSource("generated")} /> Подбери друго ястие</label>
      <label className="radio"><input type="radio" name={`${id}-source`} checked={source === "book"} disabled={!book.length} onChange={() => setSource("book")} /> От моята книга с рецепти{!book.length && " (няма готови рецепти)"}</label>
      {source === "book" && <label>Рецепта<select value={draft} onChange={(e) => setDraft(e.target.value)}>{book.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>}
      <div className="account-actions">
        <button type="button" className="btn" onClick={swap} disabled={busy || (source === "book" && !draft)}>{busy ? "Сменяме…" : "Смени ястието"}</button>
        <button type="button" className="btn secondary" onClick={() => { setOpen(false); setMessage(null); }}>Отказ</button>
      </div>
    </fieldset>}
    {message && <div role={message.ok ? "status" : "alert"} className={message.ok ? "note" : "alert"}>{message.text}
      {message.problems?.length ? <ul>{message.problems.map((p, i) => <li key={i}>{p}</li>)}</ul> : null}</div>}
  </div>;
}
