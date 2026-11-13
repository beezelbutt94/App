"use client";
import { useMemo, useState } from "react";
import { parseIngredients, type CatalogItem } from "@/lib/recipeParse";
import { savePersonalRecipeDraft } from "@/app/(bg)/app/recipes/actions";

export default function RecipeBookForm({ catalog }: { catalog: CatalogItem[] }) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [servings, setServings] = useState("4");
  const [ingredients, setIngredients] = useState("");
  const [steps, setSteps] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const parsed = useMemo(() => parseIngredients(ingredients, catalog), [ingredients, catalog]);
  const understood = parsed.lines.filter((l) => l.status !== "unmapped").length;

  async function importLink() {
    setBusy(true); setMessage(null);
    try {
      const r = await fetch("/app/api/recipes/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url.trim() }) });
      const b = await r.json();
      if (!r.ok) { setMessage({ ok: false, text: b.error ?? "Неуспешно извличане." }); return; }
      setTitle(b.recipe.title); setIngredients(b.recipe.ingredients.join("\n")); setSteps(b.recipe.steps.join("\n"));
      if (b.recipe.servings) setServings(String(b.recipe.servings));
      setUrl(b.recipe.source_url);
      setMessage({ ok: true, text: "Рецептата е попълнена. Прегледай и коригирай редовете, преди да я запазиш." });
    } catch { setMessage({ ok: false, text: "Няма връзка. Опитай отново." }); } finally { setBusy(false); }
  }

  return <form action={savePersonalRecipeDraft} className="form recipe-form">
    <label htmlFor="recipe-url">Линк към рецепта</label>
    <div className="inline-field">
      <input id="recipe-url" name="source_url" type="url" maxLength={2048} placeholder="https://..." value={url} onChange={(e) => setUrl(e.target.value)} />
      <button type="button" className="btn secondary" disabled={busy || !/^https:\/\/\S+\.\S+/.test(url.trim())} onClick={importLink}>{busy ? "Четем…" : "Попълни от линка"}</button>
    </div>
    {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "note" : "alert"}>{message.text}</p>}
    <label htmlFor="recipe-name">Име на рецептата</label>
    <input id="recipe-name" name="title" minLength={2} maxLength={240} required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Напр. Печено пиле с картофи" />
    <label htmlFor="recipe-servings">Порции</label>
    <input id="recipe-servings" name="servings" type="number" min={1} max={20} required value={servings} onChange={(e) => setServings(e.target.value)} />
    <label htmlFor="recipe-ingredients">Съставки (по един на ред, с количество: „500 г пилешко филе“, „3 бр. яйца“)</label>
    <textarea id="recipe-ingredients" name="ingredients_text" maxLength={12000} rows={7} value={ingredients} onChange={(e) => setIngredients(e.target.value)} aria-describedby="recipe-parse" />
    <div id="recipe-parse" aria-live="polite">
      {parsed.lines.length > 0 && <p className={parsed.ingredients ? "note" : "alert"}>
        {parsed.ingredients ? `Разпознати са всички ${understood} реда. Рецептата може да се избира при смяна на ястие в менюто.`
          : `Разпознати ${understood} от ${parsed.lines.length} реда. Рецептата ще се запази, но няма да се предлага в менюто, докато не коригираш редовете по-долу.`}
      </p>}
      <ul className="parse-list">{parsed.lines.filter((l) => l.status === "unmapped").map((l, i) =>
        <li key={i}><strong>{l.raw}</strong> — {l.status === "unmapped" ? l.reason : ""}</li>)}</ul>
    </div>
    <label htmlFor="recipe-steps">Начин на приготвяне (по една стъпка на ред)</label>
    <textarea id="recipe-steps" name="instructions_text" maxLength={12000} rows={6} value={steps} onChange={(e) => setSteps(e.target.value)} />
    <button type="submit">Запази в моята книга</button>
  </form>;
}
