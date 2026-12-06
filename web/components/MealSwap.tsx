"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export type BookOption = { id: string; title: string };

export default function MealSwap({ userId, menuId, recipeId, day, mealIndex, title, book }: { userId: string; menuId: string; recipeId: string; day: number; mealIndex: number; title: string; book: BookOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("dislike_taste");
  const [source, setSource] = useState<"generated" | "book">("generated");
  const [draft, setDraft] = useState(book[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string; problems?: string[] } | null>(null);
  // Keep the exact command after a lost reply. Nothing private is persisted on the device.
  const [pending, setPending] = useState<string | null>(null);
  const sending = useRef(false);
  const id = `swap-${day}-${mealIndex}`;

  async function swap() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true); setMessage(null);
    try {
      const body = pending ?? JSON.stringify({
        request_id: crypto.randomUUID(), menu_id: menuId, expected_recipe_id: recipeId,
        day, meal_index: mealIndex, reason, source, ...(source === "book" ? { draft_id: draft } : {}),
      });
      setPending(body);
      const r = await fetch("/app/api/swap", {
        method: pending ? "PUT" : "POST", headers: { "Content-Type": "application/json", "x-koshiyam-user": userId },
        signal: AbortSignal.timeout(120000), redirect: "error", body,
      });
      const b = await r.json();
      if (!r.ok) {
        if (!pending && r.status < 500 && r.status !== 408) setPending(null);
        setMessage({ ok: false, text: b.error ?? "Неуспешна смяна.", problems: b.problems });
        return;
      }
      if (b.replayed !== true && (typeof b.name !== "string" || !b.name.trim())) throw new Error();
      setMessage({ ok: true, text: b.replayed
        ? "Тази смяна вече е записана. Не е изразходвана допълнителна смяна. Обновяваме менюто."
        : `Сменено с „${b.name}“. Списъкът за пазаруване е обновен.` });
      setPending(null); setOpen(false);
      router.refresh();
    } catch { setMessage({ ok: false, text: "Няма потвърждение за смяната. Провери текущото меню." }); }
    finally { sending.current = false; setBusy(false); }
  }

  return <div className="meal-swap no-print">
    {!open && <button type="button" className="btn secondary" aria-expanded={false} aria-controls={id} onClick={() => setOpen(true)}>Смени</button>}
    {open && pending && !busy && <div className="account-actions">
      <button type="button" className="btn secondary" onClick={() => window.location.reload()}>Обнови менюто</button>
      <button type="button" className="btn" onClick={swap}>Повтори същата заявка</button>
    </div>}
    {open && (!pending || busy) && <fieldset id={id} className="swap-box" disabled={busy}>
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
