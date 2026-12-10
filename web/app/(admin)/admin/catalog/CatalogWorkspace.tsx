"use client";
import { API_BASE_URL } from "@/lib/config";
import { useEffect, useMemo, useState } from "react";
import type { CatalogSnapshot } from "@/lib/catalogData";
import { SPECIALS, matchesSpecial, type CatalogProduct, type Confidence, type Special } from "@/lib/catalogModel";
import type { CatalogOperations } from "./page";

type Tab = "catalog" | "favorites" | "compare" | "planning" | "readiness";
type PlanStatus = "backlog" | "review" | "ready";
interface PlanEntry { product: CatalogProduct; status: PlanStatus; addedAt: string }
const FAVORITES = "koshiyam:catalog:favorites:v1";
const COMPARE = "koshiyam:catalog:compare:v1";
const PLANS = "koshiyam:catalog:plan:v1";
const price = (n: number | null) => n === null ? "—" : n.toLocaleString("bg-BG", { style: "currency", currency: "EUR" });
const date = (v: string | null) => v && Number.isFinite(Date.parse(v))
  ? new Date(v).toLocaleDateString("bg-BG") : "—";
const STATUS: Record<Confidence, { label: string; desc: string }> = {
  confirmed: { label: "Потвърдено", desc: "Картографиран продукт, актуален валиден ценови запис. Не доказва наличност." },
  tentative: { label: "Tentative", desc: "Има ограничени данни, непотвърдено съответствие или остаряла цена." },
  missing: { label: "Липсващо", desc: "Липсва годна цена. Наличността остава неизвестна." },
};
function unique<T extends { id: string }>(value: T[], limit: number): T[] {
  return [...new Map(value.filter((v) => typeof v?.id === "string")
    .slice(0, limit).map((v) => [v.id, v])).values()];
}
function savedProducts(key: string, limit: number): CatalogProduct[] {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? unique(data.filter((v) =>
      typeof v === "object" && v !== null && typeof v.id === "string" &&
      typeof v.raw_name === "string") as CatalogProduct[], limit) : [];
  } catch { return []; }
}
function savedPlan(): PlanEntry[] {
  try {
    const data: unknown = JSON.parse(window.localStorage.getItem(PLANS) ?? "[]");
    return Array.isArray(data) ? data.filter((entry) => entry && typeof entry === "object" &&
      entry.product && typeof entry.product.id === "string" &&
      ["backlog", "review", "ready"].includes(entry.status)).slice(0, 150) as PlanEntry[] : [];
  } catch { return []; }
}
const message = (n: number | null, label: string) => n === null ? label + ": непроверено" : label + ": " + n;
const confidenceBadge = (p: CatalogProduct) => <span className={"catalog-status " + p.confidence}
  title={STATUS[p.confidence].desc}>{STATUS[p.confidence].label}</span>;

export default function CatalogWorkspace({ snapshot, operations }: {
  snapshot: CatalogSnapshot; operations: CatalogOperations;
}) {
  const [tab, setTab] = useState<Tab>("catalog");
  const [favorites, setFavorites] = useState<CatalogProduct[]>([]);
  const [comparison, setComparison] = useState<CatalogProduct[]>([]);
  const [plan, setPlan] = useState<PlanEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<"all" | Confidence>("all");
  const [specialOnly, setSpecialOnly] = useState(false);
  useEffect(() => {
    setFavorites(savedProducts(FAVORITES, 200));
    setComparison(savedProducts(COMPARE, 4));
    setPlan(savedPlan());
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    window.localStorage.setItem(FAVORITES, JSON.stringify(favorites.slice(0, 200)));
    window.localStorage.setItem(COMPARE, JSON.stringify(comparison.slice(0, 4)));
    window.localStorage.setItem(PLANS, JSON.stringify(plan.slice(0, 150)));
  }, [favorites, comparison, plan, hydrated]);
  const ids = useMemo(() => new Set(favorites.map((p) => p.id)), [favorites]);
  const compared = useMemo(() => new Set(comparison.map((p) => p.id)), [comparison]);
  const planned = useMemo(() => new Set(plan.map((e) => e.product.id)), [plan]);
  const shown = snapshot.items.filter((p) => (status === "all" || p.confidence === status) &&
    (!specialOnly || p.specialTags.length > 0) &&
    (snapshot.filters.special === "all" || matchesSpecial(p, snapshot.filters.special as Special)));
  const favoritesList = favorites;
  const total = snapshot.stats.reduce((sum, x) => sum + x.count, 0);
  const unmapped = snapshot.stats.reduce((sum, x) => sum + x.unmapped, 0);
  const prioritized = [...snapshot.stats].sort((a, b) =>
    (b.unmapped + (b.chain === "kaufland" ? 100 : 0)) -
    (a.unmapped + (a.chain === "kaufland" ? 100 : 0)));
  const links = (page: number) => {
    const q = new URLSearchParams({
      q: snapshot.filters.query, chain: snapshot.filters.chain,
      category: snapshot.filters.category, special: snapshot.filters.special, page: String(page),
    });
    return "/admin/catalog?" + q.toString();
  };
  const addFavorite = (p: CatalogProduct) => setFavorites((old) =>
    old.some((x) => x.id === p.id) ? old.filter((x) => x.id !== p.id) : unique([...old, p], 200));
  const addCompare = (p: CatalogProduct) => setComparison((old) =>
    old.some((x) => x.id === p.id) ? old.filter((x) => x.id !== p.id) : old.length >= 4 ? old : [...old, p]);
  const addPlan = (p: CatalogProduct) => setPlan((old) =>
    old.some((x) => x.product.id === p.id) ? old :
      [{ product: p, status: "backlog" as const, addedAt: new Date().toISOString() }, ...old].slice(0, 150));
  const setPlanStatus = (id: string, next: PlanStatus) =>
    setPlan((old) => old.map((x) => x.product.id === id ? { ...x, status: next } : x));

  const productCard = (p: CatalogProduct) => (
    <article className="catalog-item" key={p.id}>
      <div className="catalog-topline">
        <span className="catalog-chain">{p.chain_code}</span>
        {confidenceBadge(p)}
      </div>
      <div className="catalog-product-icon" aria-hidden="true">{p.category === "produce" ? "◎" : p.category === "dairy" ? "◫" : "▦"}</div>
      <h3 title={p.raw_name}>{p.raw_name}</h3>
      <div className="catalog-muted">{p.category ?? "Без категория"} · {p.pack_size ?? "?"} {p.pack_unit ?? ""}</div>
      <div className="catalog-price">{price(p.priceEur)}
        {p.loyaltyEur !== null && <small> Карта: {price(p.loyaltyEur)}</small>}
      </div>
      <div className="catalog-muted">Наличност: <strong>непотвърдена</strong></div>
      <div className="catalog-muted">Цена от {date(p.priceObservedAt)} · {p.priceSource ?? "няма източник"}</div>
      {p.priceChangedEur !== null && p.priceChangedEur !== 0 &&
        <div className="catalog-change">Промяна в същия магазин: {p.priceChangedEur > 0 ? "+" : ""}{price(p.priceChangedEur)}</div>}
      {p.specialTags.length > 0 && <div className="catalog-tags">{p.specialTags.map((s) =>
        <span className="tag" key={s} title="Етикетна индикация от името или валиден ценови запис; изисква проверка">{s}</span>)}</div>}
      {p.missing.length > 0 && <div className="catalog-missing">Липсва: {p.missing.join(", ")}</div>}
      <div className="catalog-actions">
        <button type="button" aria-pressed={ids.has(p.id)} onClick={() => addFavorite(p)}>
          {ids.has(p.id) ? "★ Любим" : "☆ Любим"}
        </button>
        <button type="button" aria-pressed={compared.has(p.id)} onClick={() => addCompare(p)}>
          {compared.has(p.id) ? "✓ Сравни" : "+ Сравни"}
        </button>
        <button type="button" aria-pressed={planned.has(p.id)} onClick={() => addPlan(p)}>
          {planned.has(p.id) ? "✓ В план" : "+ За импорт"}
        </button>
      </div>
    </article>
  );

  return (
    <main className="wrap catalog-app" id="main-content">
      <div className="catalog-header">
        <div><a href="/admin" className="catalog-back">← Admin dashboard</a>
          <h1>KoShiYam <span>Catalog Control</span></h1>
          <p>Продукти, цени и кандидати за интеграция — директно от текущата база данни.</p>
        </div>
        <div className="catalog-head-actions"><span className="catalog-hold">LAUNCH HOLD</span>
          <a className="catalog-outline" href="https://github.com/beezelbutt94/App/blob/main/docs/LAUNCH_CHECKLIST.md"
            target="_blank" rel="noopener noreferrer">Launch checklist</a></div>
      </div>
      <div className="catalog-metrics">
        <div><strong>{total.toLocaleString("bg-BG")}</strong><span>записани продукти</span></div>
        <div><strong>{snapshot.stats.length}</strong><span>вериги</span></div>
        <div><strong>{unmapped.toLocaleString("bg-BG")}</strong><span>без ingredient mapping</span></div>
        <div><strong>{snapshot.count.toLocaleString("bg-BG")}</strong><span>резултата по филтри</span></div>
      </div>
      <nav className="catalog-tabs" aria-label="Работно пространство">
        {([
          ["catalog", "Каталог"], ["favorites", "Любими"], ["compare", "Сравнение"],
          ["planning", "Integration planner"], ["readiness", "Progress & errors"],
        ] as const).map(([value, label]) =>
          <button key={value} type="button" aria-selected={tab === value}
            onClick={() => setTab(value)}>{label}</button>)}
      </nav>
      {tab === "catalog" && <section>
        <form className="catalog-filters" method="GET" action="/admin/catalog">
          <label>Търси продукт<input type="search" name="q" maxLength={75} placeholder="Продукт, марка или ключова дума"
            defaultValue={snapshot.filters.query} /></label>
          <label>Магазин<select name="chain" defaultValue={snapshot.filters.chain}>
            <option value="all">Всички вериги</option>
            {snapshot.chains.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select></label>
          <label>Категория<select name="category" defaultValue={snapshot.filters.category}>
            <option value="all">Всички категории</option>
            {snapshot.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
          <label>Специални категории<select name="special" defaultValue={snapshot.filters.special}>
            {Object.entries(SPECIALS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
          <button type="submit" className="catalog-primary">Търси / Филтрирай</button>
        </form>
        <div className="catalog-toolbar">
          <div><strong>Показани {shown.length} от {snapshot.count.toLocaleString("bg-BG")}</strong>
            <span> · Страница {snapshot.filters.page} / {Math.max(snapshot.pageCount, 1)}</span></div>
          <label>Качество на данните<select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="all">Всички статуси</option>
            <option value="confirmed">Потвърдено</option><option value="tentative">Tentative</option>
            <option value="missing">Липсващо</option></select></label>
          <label className="catalog-checkbox"><input type="checkbox" checked={specialOnly}
            onChange={(e) => setSpecialOnly(e.target.checked)} /> Само специални</label>
        </div>
        <p className="catalog-hint">Статусът и филтърът „само специални“ се прилагат върху текущата страница.
          Промоционалните и лоялните ценови категории също се филтрират в текущата страница.
          Специалните етикети от имена са <strong>tentative</strong>; цената не доказва наличност.
          {snapshot.partialPrices && <strong> Историята на цените е ограничена до 1000 записа;
            показаните стойности са предварителни.</strong>}</p>
        <div className="catalog-product-grid">{shown.length ? shown.map(productCard) :
          <div className="catalog-empty">Няма продукти за този избор. Променете филтрите или проверете други вериги.</div>}</div>
        <div className="catalog-pagination">
          {snapshot.filters.page > 1 && <a href={links(snapshot.filters.page - 1)}>← Предишна</a>}
          {snapshot.filters.page < snapshot.pageCount && <a href={links(snapshot.filters.page + 1)}>Следваща →</a>}
        </div>
      </section>}
      {tab === "favorites" && <section className="catalog-panel">
        <h2>Любими продукти <span>({favoritesList.length})</span></h2>
        <p>Любимите са съхранени само в този браузър, не са общодостъпни и не се синхронизират между устройства.</p>
        <div className="catalog-product-grid">{favoritesList.length ? favoritesList.map(productCard) :
          <div className="catalog-empty">Добавете продукти с ☆ от каталога.</div>}</div>
      </section>}
      {tab === "compare" && <section className="catalog-panel">
        <h2>Сравнение — максимум 4 продукта</h2>
        <p>Цените са от конкретни източници/магазини и може да са от различни дати; наличността не е потвърдена.</p>
        <div className="table-wrap"><table className="data"><thead><tr>
          <th>Показател</th>{comparison.map((p) => <th key={p.id}>{p.raw_name}</th>)}</tr></thead>
          <tbody>
            <tr><td>Верига</td>{comparison.map((p) => <td key={p.id}>{p.chain_code}</td>)}</tr>
            <tr><td>Цена</td>{comparison.map((p) => <td key={p.id}>{price(p.priceEur)}</td>)}</tr>
            <tr><td>Лоялна цена</td>{comparison.map((p) => <td key={p.id}>{price(p.loyaltyEur)}</td>)}</tr>
            <tr><td>Източник и дата</td>{comparison.map((p) => <td key={p.id}>{p.priceSource ?? "—"} · {date(p.priceObservedAt)}</td>)}</tr>
            <tr><td>Доказателства</td>{comparison.map((p) => <td key={p.id}>{confidenceBadge(p)}</td>)}</tr>
            <tr><td>Интеграция</td>{comparison.map((p) => <td key={p.id}>{p.ingredient_id ? "Mapped" : "Missing"}</td>)}</tr>
            <tr><td>Наличност</td>{comparison.map((p) => <td key={p.id}>Непотвърдена</td>)}</tr>
            <tr><td>Действия</td>{comparison.map((p) => <td key={p.id}>
              <button onClick={() => addCompare(p)}>Премахни</button></td>)}</tr>
          </tbody></table></div>
        {!comparison.length && <div className="catalog-empty">Маркирайте до четири продукта от каталога.</div>}
      </section>}
      {tab === "planning" && <section className="catalog-panel">
        <h2>Следващи интеграции</h2>
        <p>Приоритетът е изчислен от реално некартографираните продукти и фокус върху Kaufland.
          Той е препоръка за преглед, не автоматично потвърждение на качество.</p>
        <div className="catalog-priorities">{prioritized.map((c) =>
          <div className="catalog-priority" key={c.chain}>
            <div><strong>{c.chain.toUpperCase()}</strong><span>{c.unmapped.toLocaleString("bg-BG")} за mapping / {c.count.toLocaleString("bg-BG")}</span></div>
            <div className="catalog-progressbar" aria-label={"Покритие " + c.chain}>
              <span style={{ width: (c.count ? Math.round(c.mapped / c.count * 100) : 0) + "%" }} /></div>
            <a href={"/admin/catalog?chain=" + encodeURIComponent(c.chain)}>Разгледай →</a>
          </div>)}</div>
        <h2>Работен списък на кандидати ({plan.length})</h2>
        <p>Съхранява се само локално. „Готово“ означава прегледано за импорт, а не че данните вече са внесени в Supabase.</p>
        <div className="table-wrap"><table className="data"><thead><tr><th>Продукт</th><th>Верига</th><th>Цена</th>
          <th>Данни</th><th>Приоритет</th><th>Действие</th></tr></thead>
          <tbody>{plan.map(({ product: p, status: state }) => <tr key={p.id}>
            <td>{p.raw_name}</td><td>{p.chain_code}</td><td>{price(p.priceEur)}</td><td>{confidenceBadge(p)}</td>
            <td><select aria-label={"Статус на " + p.raw_name} value={state}
              onChange={(e) => setPlanStatus(p.id, e.target.value as PlanStatus)}>
              <option value="backlog">Backlog</option><option value="review">За проверка</option>
              <option value="ready">Готово за импорт</option></select></td>
            <td><button type="button" onClick={() => setPlan((old) => old.filter((x) => x.product.id !== p.id))}>
              Премахни</button></td>
          </tr>)}</tbody></table></div>
        {!plan.length && <div className="catalog-empty">Добавете кандидат с „+ За импорт“ от каталога.</div>}
        <p className="catalog-hint">Преди реален импорт: проверка на източник и права за ползване, нормализация, deduplication,
          цени, дата, магазин, алергени и scraper dry-run. Импортът се изпълнява само от съществуващия защитен pipeline.</p>
      </section>}
      {tab === "readiness" && <section className="catalog-panel">
        <h2>Progress, зависимости и грешки</h2>
        <div className="catalog-readiness">
          <article><span>API</span><strong>{operations.apiReady === true ? "ONLINE" : "UNVERIFIED"}</strong>
            <a href={API_BASE_URL + "/api/health"}>Health endpoint</a></article>
          <article><span>AI Gateway credit</span><strong>{operations.aiGateway}</strong><small>Library fallback ≠ тест на платен AI</small></article>
          <article><span>Грешки</span><strong>{message(operations.openErrors, "Open")}</strong><a href="/admin">Преглед</a></article>
          <article><span>Support</span><strong>{message(operations.openTickets, "Tickets")}</strong><a href="/admin">Преглед</a></article>
          <article><span>Google OAuth</span><strong>{operations.googleEnabled === true ? "ENABLED · untested" :
            operations.googleEnabled === false ? "DISABLED" : "UNKNOWN"}</strong></article>
          <article><span>APK версия</span><strong>{operations.apkVersion ?? "UNKNOWN"}</strong>
            <small>Подписан release и устройство: неприети</small></article>
        </div>
        <h2>Feed freshness по вериги</h2>
        <div className="catalog-freshness">{snapshot.chains.map((c) => <div key={c.code}>
          <span>{c.name}</span><strong className={operations.pricesFresh[c.code] ? "ok" : "bad"}>
            {c.code in operations.pricesFresh ? operations.pricesFresh[c.code] ? "fresh" : "stale" : "unknown"}</strong>
        </div>)}</div>
        <h2>End-to-end readiness: HOLD</h2>
        <p>Достъпният сайт и свежите данни не удостоверяват реална регистрация, Google OAuth, плащане, device upgrade
          или правно одобрение. Тези проверки остават под човешки контрол и изискват доказателства.</p>
        <div className="catalog-links">
          <a href="https://github.com/beezelbutt94/App/blob/main/PROGRESS.md">Progress tracker</a>
          <a href="https://github.com/beezelbutt94/App/blob/main/docs/LAUNCH_CHECKLIST.md">Launch gates</a>
          <a href="https://github.com/beezelbutt94/App/actions/workflows/operations-swarm.yml">Agent reports</a>
          <a href="https://github.com/beezelbutt94/App/actions/workflows/scrapers.yml">Scraper runs</a>
          <a href="https://github.com/beezelbutt94/App/pulls">Open fixes</a>
        </div>
      </section>}
      <footer className="catalog-footer">
        Данните са наблюдения, не гаранция за актуална цена или наличност. Специалните етикети са tentative до проверка.
        <span>Обновено: {date(snapshot.observedAt)} · Read-only products · Local-only favorites/planner</span>
      </footer>
    </main>
  );
}
