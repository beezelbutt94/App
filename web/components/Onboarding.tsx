"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CHILD_FOODS, childStage, diets, directionsUrl, goals, stageHints, styles, type ChildStage } from "@/lib/onboarding";

type Store = { id: string; name: string; city: string | null; chain_code: string; address?: string | null; lat?: number | null; lng?: number | null; distance_km?: number | null };

export type PreferenceChoices = {
  diet: string; budget_eur: number; timeframe_days: number; household_adults: number; household_children: number;
  children_ages: number[]; allergies: string[]; preferred_store_ids: string[]; excluded_ingredients: string[]; preferred_ingredients: string[]; meals_per_day: number;
  menu_goal: string; menu_style: string; allow_tofu: boolean; children_months: number[]; child_dislikes: string[];
  updated_at?: string;
};

const defaults: PreferenceChoices = {
  diet: "omnivore", budget_eur: 60, timeframe_days: 3, household_adults: 1, household_children: 0, children_ages: [], allergies: [],
  preferred_store_ids: [], excluded_ingredients: [], preferred_ingredients: [], meals_per_day: 3,
  menu_goal: "balanced", menu_style: "balanced", allow_tofu: false, children_months: [], child_dislikes: [],
};

const STEPS = ["Домакинство", "Цел и хранене", "Алергии и изключения", "Магазини и бюджет"];
const isTofu = (text: string) => ["тофу", "tofu"].includes(text.trim().toLowerCase());

export default function Onboarding({ userId, initial, allergens, selectedStores, foods, first }: {
  userId: string;
  initial: Partial<PreferenceChoices> | null; allergens: { code: string; name_bg: string }[]; selectedStores: Store[]; foods: {id: string; name_bg: string}[] | null; first: boolean;
}) {
  const router = useRouter();
  const attempt = useRef<string | null>(null);
  const [values, setValues] = useState<PreferenceChoices>(() => {
    const known = Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== null && v !== undefined));
    const v = { ...defaults, ...known } as PreferenceChoices;
    const ages = Array.from({ length: v.household_children }, (_, i) => v.children_ages[i] ?? NaN);
    return {
      ...v,
      preferred_ingredients: Array.isArray(v.preferred_ingredients)
        ? [...new Set(v.preferred_ingredients.filter((id) => typeof id === "string"))] : [],
      timeframe_days: first ? Math.min(3, v.timeframe_days) : v.timeframe_days, children_ages: ages,
      // A baby saved before months existed has none: the form asks for them instead of assuming.
      children_months: ages.map((age, i) => (age === 0 ? (Array.isArray(initial?.children_months) && typeof initial.children_months[i] === "number" ? initial.children_months[i]! : NaN) : 0)),
    };
  });
  const [favoritesEdited, setFavoritesEdited] = useState(false);
  const [step, setStep] = useState(0);
  const [consent, setConsent] = useState(false);
  const [childNotice, setChildNotice] = useState(false);
  const [city, setCity] = useState("");
  const [stores, setStores] = useState(selectedStores);
  const [more, setMore] = useState<{city: string; page: number} | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");

  function set<K extends keyof PreferenceChoices>(key: K, value: PreferenceChoices[K]) { setValues((v) => ({ ...v, [key]: value })); }
  function chooseFavorite(id: string, add: boolean) {
    if (!id) return;
    setFavoritesEdited(true);
    setValues((v) => ({ ...v, preferred_ingredients: add ? [...new Set([...v.preferred_ingredients, id])] : v.preferred_ingredients.filter((x) => x !== id) }));
  }
  function toggle(key: "allergies" | "preferred_store_ids", id: string) {
    setValues((v) => ({ ...v, [key]: v[key].includes(id) ? v[key].filter((x) => x !== id) : [...v[key], id] }));
  }

  const stages: (ChildStage | null)[] = values.children_ages.map((age, i) => (Number.isFinite(age) ? childStage(age, values.children_months[i]) : null));
  const hasLittle = stages.some((s) => s === "baby" || s === "toddler");
  const hasChild = stages.includes("child");
  const agesComplete = values.children_ages.every((age, i) => Number.isFinite(age) && (age !== 0 || Number.isFinite(values.children_months[i])));

  function setChildren(count: number) {
    setValues((v) => ({
      ...v, household_children: count,
      children_ages: Array.from({ length: count }, (_, i) => v.children_ages[i] ?? NaN),
      children_months: Array.from({ length: count }, (_, i) => v.children_months[i] ?? NaN),
    }));
  }
  function setAge(index: number, text: string) {
    const age = text === "" ? NaN : Number(text);
    setValues((v) => ({
      ...v, children_ages: v.children_ages.map((a, j) => (j === index ? age : a)),
      children_months: v.children_months.map((m, j) => (j === index ? (age === 0 ? NaN : 0) : m)),
    }));
  }
  function setFood(ids: string[], eats: boolean) {
    setValues((v) => ({ ...v, child_dislikes: eats ? v.child_dislikes.filter((id) => !ids.includes(id)) : [...new Set([...v.child_dislikes, ...ids])] }));
  }
  function setTofu(allow: boolean) {
    // Opting in would be pointless while "тофу" is still on the household's own exclusion list.
    setValues((v) => ({ ...v, allow_tofu: allow, excluded_ingredients: allow ? v.excluded_ingredients.filter((x) => !isTofu(x)) : v.excluded_ingredients }));
  }

  function mergeStores(found: Store[], append: boolean) {
    setStores((old) => [...new Map([...old.filter((s) => append || values.preferred_store_ids.includes(s.id)), ...found].map((s) => [s.id, s])).values()]);
  }
  async function loadStores(filter: string | { lat: number; lng: number }, page = 0) {
    setSearching(true); setError(""); setNotice("");
    try {
      const r = typeof filter === "string"
        ? await fetch(`/app/api/stores?city=${encodeURIComponent(filter)}&page=${page}`, { cache: "no-store" })
        : await fetch("/app/api/stores", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(filter), cache: "no-store",
          });
      const b = await r.json();
      if (!r.ok) throw Error(b.error);
      mergeStores(b.stores as Store[], page > 0);
      setMore(typeof filter === "string" && b.nextPage === page + 1
        ? { city: filter, page: b.nextPage } : null);
      if (!(b.stores as Store[]).length) setNotice("Не намерихме магазини. Опитай с името на града.");
    } catch { setError("Магазините не могат да се заредят. Опитай отново."); } finally { setSearching(false); }
  }
  function nearMe() {
    if (!("geolocation" in navigator)) { setNotice("Браузърът не поддържа местоположение. Потърси по град."); return; }
    setSearching(true); setNotice("");
    navigator.geolocation.getCurrentPosition(
      ({coords}) => void loadStores({ lat: Number(coords.latitude.toFixed(2)), lng: Number(coords.longitude.toFixed(2)) }),
      () => { setSearching(false); setNotice("Нямаме достъп до местоположението. Потърси по град."); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  }

  async function finish() {
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (!saved) {
        const r = await fetch("/app/api/preferences", {
          method: "POST", headers: { "Content-Type": "application/json", "x-koshiyam-user": userId },
          body: JSON.stringify({ ...values, preferred_ingredients: favoritesEdited ? values.preferred_ingredients : undefined, health_consent: consent, child_menu_notice: childNotice, expected_updated_at: values.updated_at }),
        });
        const b = await r.json();
        if (!r.ok) throw Error(b.error);
        setValues((v) => ({ ...v, updated_at: b.updated_at }));
        setSaved(true);
        if (b.personalisation_saved === false) setNotice("Основните настройки са запазени. Целта, видът меню и детските настройки ще се включат след обновяване на системата.");
      }
      if (first) {
        // Keep the account displayed before the save even if the browser session changed.
        attempt.current ??= crypto.randomUUID();
        const r = await fetch("/app/api/generate", {
          method: "POST", headers: { "x-koshiyam-user": userId, "x-menu-request": attempt.current },
        });
        if (!r.ok && r.status < 500 && r.status !== 408) attempt.current = null;
        const b = await r.json();
        if (!r.ok) throw Error(b.error);
      }
      router.push("/app"); router.refresh();
    } catch (e) { setSaved(false); setError(e instanceof Error ? e.message : "Неуспешен запис."); } finally { setBusy(false); }
  }

  const canNext = step === 0 ? agesComplete && (!hasLittle || childNotice)
    : step === 2 ? values.allergies.length === 0 || consent
    : step === 3 ? values.preferred_store_ids.length > 0 : true;
  const last = step === STEPS.length - 1;
  const locked = busy || saved;

  return <section className="card onboarding">
    <p className="note">{first ? "Добре дошъл · 4 лесни стъпки" : "Настройки на менюто"}</p>
    <h1>{first ? "Да подготвим първото ти меню" : "Твоето домакинство, твоите предпочитания"}</h1>
    <p>{first ? "Кажи ни за кого готвим, каква е целта, как се храните и откъде пазарувате. Първото меню е безплатно, за до 3 дни."
      : "Следващото ти меню ще използва тези настройки."}</p>
    <ol className="stepper">{STEPS.map((label, i) => <li key={label} aria-current={step === i ? "step" : undefined}>{i + 1}. {label}</li>)}</ol>
    <progress value={step + 1} max={STEPS.length} aria-label="Напредък" />
    <form onSubmit={(e) => { e.preventDefault(); if (!last) { setStep(step + 1); setError(""); } else void finish(); }}>

      {step === 0 && <fieldset disabled={locked}>
        <legend>За кого готвим?</legend>
        <div className="form-row">
          <label>Възрастни<input type="number" min={1} max={12} required value={values.household_adults} onChange={(e) => set("household_adults", Number(e.target.value))} /></label>
          <label>Деца<input type="number" min={0} max={12} required value={values.household_children} onChange={(e) => setChildren(Math.min(12, Math.max(0, Number(e.target.value))))} /></label>
          <label>Хранения на ден<select value={values.meals_per_day} onChange={(e) => set("meals_per_day", Number(e.target.value))}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></label>
        </div>
        {values.children_ages.map((age, i) => <div className="child-row" key={i}>
          <div className="form-row">
            <label>Възраст на дете {i + 1} (години)
              <input type="number" min={0} max={17} required value={Number.isFinite(age) ? age : ""} aria-describedby={`child-${i}-hint`} onChange={(e) => setAge(i, e.target.value)} />
            </label>
            {age === 0 && <label>Навършени месеци
              <select required value={Number.isFinite(values.children_months[i]) ? values.children_months[i] : ""} aria-describedby={`child-${i}-hint`}
                onChange={(e) => set("children_months", values.children_months.map((m, j) => (j === i ? (e.target.value === "" ? NaN : Number(e.target.value)) : m)))}>
                <option value="">Избери</option>{Array.from({ length: 12 }, (_, m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>}
          </div>
          <p className="note" id={`child-${i}-hint`}>{stages[i] ? stageHints[stages[i]!] : age === 0 ? "Посочи месеците, за да знаем дали бебето вече яде твърда храна." : "Въведи възрастта на детето."}</p>
        </div>)}

        {hasLittle && <div className="notice-box">
          <h2>Меню за най-малките</h2>
          <p>За бебетата от 6 до 11 месеца и за децата на 1 и 2 години съставяме отделно меню с рецепти за тяхната възраст и добавяме продуктите към общия списък за пазаруване.</p>
          <p>Това меню е ориентировъчно и не замества съвета на педиатъра. До 1 година основната храна остава кърмата или адаптираното мляко. Въвеждайте новите храни една по една.</p>
          <label><input type="checkbox" checked={childNotice} onChange={(e) => setChildNotice(e.target.checked)} /> Прочетох и разбирам, че менюто за най-малките е общ ориентир, а не медицински съвет.</label>
        </div>}

        {hasChild && <div>
          <h2>Какво ядат децата?</h2>
          <p>Махни отметката от храните, които децата не ядат. Няма да ги включваме в семейните ястия. Колкото повече храни махнеш, толкова по-малко рецепти остават за избор.</p>
          <div className="choice-grid compact">{CHILD_FOODS.map((food) => <label key={food.key}>
            <input type="checkbox" checked={!food.ids.some((id) => values.child_dislikes.includes(id))} onChange={(e) => setFood(food.ids, e.target.checked)} />{food.label}
          </label>)}</div>
        </div>}
      </fieldset>}

      {step === 1 && <fieldset disabled={locked}>
        <legend>Каква е целта на менюто?</legend>
        <div className="choice-grid" role="radiogroup" aria-label="Цел на менюто">{Object.entries(goals).map(([id, goal]) => <label key={id}>
          <input type="radio" name="menu_goal" value={id} checked={values.menu_goal === id} onChange={() => set("menu_goal", id)} />
          <span><strong>{goal.label}</strong><small>{goal.hint}</small></span>
        </label>)}</div>
        {(values.menu_goal === "lose_weight" || values.menu_goal === "gain_weight") && <p className="note">Това е общ ориентир за порциите, не медицински режим. При заболяване, бременност или кърмене се консултирай с лекар.</p>}

        <h2>Как се храните?</h2>
        <label>Хранителен режим<select value={values.diet} onChange={(e) => set("diet", e.target.value)}>{Object.entries(diets).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label><input type="checkbox" checked={values.allow_tofu} onChange={(e) => setTofu(e.target.checked)} /> Включвай и ястия с тофу</label>
        <p className="note">По подразбиране тофу е изключено при всеки режим. Отметката го премахва от списъка с нежелани продукти. Алергиите остават в сила.</p>

        <h2>Любими продукти</h2>
        <p className="note">Ще предпочитаме ястия с тези продукти, ако отговарят на бюджета, режима и ограниченията ти. За тофу е нужна и отметката по-горе.</p>
        {foods === null ? <p role="status">Списъкът с продукти временно е недостъпен.</p> : <>
          <label>Добави любим продукт<select value="" onChange={(e) => chooseFavorite(e.target.value, true)}>
            <option value="">Избери продукт</option>
            {foods.filter((food) => (food.id !== "tofu" || values.allow_tofu) && !values.preferred_ingredients.includes(food.id)).map((food) => <option key={food.id} value={food.id}>{food.name_bg}</option>)}
          </select></label>
          {values.preferred_ingredients.length > 0 && <div className="pantry-chips" role="group" aria-label="Избрани любими продукти">{values.preferred_ingredients.map((id) => {
            const name = foods.find((food) => food.id === id)?.name_bg ?? id;
            return <button key={id} type="button" className="pantry-chip is-home" aria-label={`Премахни ${name} от любимите продукти`} onClick={() => chooseFavorite(id, false)}>
              {name}<span aria-hidden="true" className="pantry-chip-x">×</span>
            </button>;
          })}</div>}
        </>}

        <h2>Какво меню предпочитате?</h2>
        <div className="choice-grid" role="radiogroup" aria-label="Вид меню">{Object.entries(styles).map(([id, style]) => <label key={id}>
          <input type="radio" name="menu_style" value={id} checked={values.menu_style === id} onChange={() => set("menu_style", id)} />
          <span><strong>{style.label}</strong><small>{style.hint}</small></span>
        </label>)}</div>
      </fieldset>}

      {step === 2 && <fieldset disabled={locked}>
        <legend>Алергии и продукти, които не искате</legend>
        <p>Отбележи всички приложими алергени. В момента нямаме достатъчно проверени етикети, за да създадем меню при посочена алергия. Запази ограниченията си. Отказът не изразходва меню или смяна на ястие.</p>
        <div className="choice-grid">{allergens.map((a) => <label key={a.code}><input type="checkbox" checked={values.allergies.includes(a.code)} onChange={() => toggle("allergies", a.code)} />{a.name_bg}</label>)}</div>
        {values.allergies.length > 0 && <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Изрично се съгласявам алергиите да се запазят в профила ми за филтриране на менюто. Мога да ги премахна от настройките.</label>}
        <label>Продукти, които да не включваме (един на ред)<textarea value={values.excluded_ingredients.join("\n")} maxLength={4000} rows={3} onChange={(e) => set("excluded_ingredients", e.target.value.split("\n"))} /></label>
        <p className="note">Подбираме български ястия. Неизвестни алергени не се приемат за безопасни. Алергиите важат и за менюто на най-малките.</p>
      </fieldset>}

      {step === 3 && <fieldset disabled={locked}>
        <legend>Бюджет и магазини</legend>
        <div className="form-row">
          <label>Общ бюджет за периода (€)<input type="number" min={1} max={10000} step="0.01" required value={values.budget_eur} onChange={(e) => set("budget_eur", Number(e.target.value))} /></label>
          <label>Дни<select value={values.timeframe_days} onChange={(e) => set("timeframe_days", Number(e.target.value))}>{(first ? [1, 2, 3] : [1, 2, 3, 4, 5, 6, 7, 14, 31]).map((n) => <option key={n}>{n}</option>)}</select></label>
        </div>
        <p>Бюджетът е общ за цялото домакинство и избрания период. При промяна на магазините може да се променят и ястията. За сравнение на цените използвай едни и същи продукти и количества.</p>
        <h2>Магазини близо до теб</h2>
        <div className="actions-inline">
          <button type="button" className="btn secondary" disabled={searching} onClick={nearMe}>{searching ? "Търсим…" : "Намери магазини близо до мен"}</button>
        </div>
        <p className="note">Търсенето по местоположение е по избор. Изпращаме приблизителни координати и не ги запазваме в профила ти. Разстоянията са ориентировъчни.</p>
        <label>Или потърси по град<input value={city} maxLength={70} onChange={(e) => setCity(e.target.value)} placeholder="Напр. Варна" /></label>
        <button type="button" className="btn secondary" disabled={city.trim().length < 2 || searching} onClick={() => void loadStores(city.trim())}>{searching ? "Търсим…" : "Намери магазини"}</button>
        <p>Избери от 1 до 3 конкретни магазина ({values.preferred_store_ids.length}/3).</p>
        <ul className="store-list">{stores.map((s) => <li key={s.id}>
          <label>
            <input type="checkbox" checked={values.preferred_store_ids.includes(s.id)} disabled={searching || (!values.preferred_store_ids.includes(s.id) && values.preferred_store_ids.length >= 3)} onChange={() => toggle("preferred_store_ids", s.id)} />
            <span><strong>{s.chain_code}</strong> · {s.name}
              <small>{[s.address, s.city].filter(Boolean).join(", ")}{typeof s.distance_km === "number" ? ` · ${s.distance_km.toFixed(1).replace(".", ",")} км` : ""}</small>
            </span>
          </label>
          <a className="btn secondary" href={directionsUrl(s)} target="_blank" rel="noopener noreferrer">Упътване<span className="sr-only"> до {s.name} в Google Maps (отваря се в нов прозорец)</span></a>
        </li>)}</ul>
        {more && city.trim() === more.city && <button type="button" className="btn secondary"
          disabled={searching} onClick={() => void loadStores(more.city, more.page)}>
          Покажи още магазини
        </button>}
      </fieldset>}

      {notice && <p role="status" className="note">{notice}</p>}
      {saved && <p role="status">Предпочитанията са запазени. Можеш да повториш генерирането или да се върнеш към менюта.</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <div className="actions">
        {step > 0 ? <button type="button" className="btn secondary" disabled={locked} onClick={() => setStep(step - 1)}>Назад</button> : <span />}
        <button className="btn" type="submit" disabled={busy || !canNext}>{busy ? "Подготвяме…" : !last ? "Продължи" : first ? "Генерирай първото безплатно меню" : "Запази настройките"}</button>
      </div>
      {saved && <a href="/app">Към моите менюта</a>}
    </form>
  </section>;
}
