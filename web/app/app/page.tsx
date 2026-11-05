"use client";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

type Menu = { id: string; status: string; start_date: string | null; days: number | null; budget_eur: number | null; created_at: string };
export default function UserApp() {
  const supabase = useMemo(() => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY), []);
  const [user, setUser] = useState<User | null>(null);
  const [menus, setMenus] = useState<Menu[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      const {data:{user},error:authError} = await supabase.auth.getUser();
      if (!active) return;
      if (authError || !user) { window.location.replace("/app/login"); return; }
      setUser(user);
      // RLS restricts this query to menus visible to the signed-in user.
      const result = await supabase.from("menus").select("id,status,start_date,days,budget_eur,created_at")
        .order("created_at",{ascending:false}).limit(30);
      if (!active) return;
      if (result.error) setError("Неуспешно зареждане на менютата: " + result.error.message);
      else setMenus(result.data ?? []);
      setBusy(false);
    }
    void load();
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,session) => {
      if (!session) window.location.replace("/app/login");
    });
    return () => { active = false; subscription.unsubscribe(); };
  },[supabase]);
  async function signOut() {
    await supabase.auth.signOut();
    window.location.replace("/app/login");
  }
  const firstName = user?.user_metadata?.full_name?.split(" ")?.[0] || "отново";
  const readyCount = menus.filter(m => m.status === "ready").length;
  const latest = menus[0];
  return <main className="wrap kosh-workspace">
    <a className="skip-link" href="#my-menus">Към менютата</a>
    <header className="kosh-topbar">
      <Link className="logo" href="/">КоШиЯм<span className="kosh-logo-dot">.</span></Link>
      <nav aria-label="Навигация на приложението" className="kosh-nav">
        <a href="#my-menus" aria-current="page">Менюта</a>
        <Link href="/app/preferences">Домакинство</Link>
      </nav>
      <div className="kosh-user-actions">
        {user && <span className="kosh-user-label" title={user.email ?? ""}>{user.email ?? "Потребител"}</span>}
        {user && <button className="kosh-ghost-btn" onClick={signOut} type="button">Изход</button>}
      </div>
    </header>
    <section className="kosh-welcome" aria-labelledby="kosh-title">
      <div className="kosh-welcome-content">
        <span className="kosh-eyebrow">Твоят хранителен план, на едно място</span>
        <h1 id="kosh-title">Здравей, {firstName}.</h1>
        <p>Планирай спокойно, следи бюджета си и намери всичко необходимо за следващото пазаруване.</p>
        <div className="kosh-welcome-actions">
          <a className="btn" href="#my-menus">Преглед на менютата</a>
          <Link className="btn secondary" href="/app/preferences">Настройки на домакинството</Link>
        </div>
      </div>
      <div className="kosh-welcome-art" aria-hidden="true"><span>🥬</span><span>🥕</span><span>🍋</span></div>
    </section>
    <section className="kosh-stats" aria-label="Обобщение">
      <div className="kosh-stat"><span>Налични менюта</span><strong className="num">{busy ? "—" : menus.length}</strong><small>в твоя профил</small></div>
      <div className="kosh-stat"><span>Готови менюта</span><strong className="num">{busy ? "—" : readyCount}</strong><small>за преглед</small></div>
      <div className="kosh-stat"><span>Последен план</span><strong className="kosh-stat-date">{busy ? "—" : latest?.start_date ?? "Няма"}</strong><small>{latest ? latest.status : "Създай първото меню в Android"}</small></div>
    </section>
    <section id="my-menus" className="kosh-menus" aria-labelledby="menus-title">
      <div className="kosh-section-head"><div><span className="kosh-eyebrow">Планиране</span><h2 id="menus-title">Моите менюта</h2></div><Link href="/app/preferences" className="kosh-text-link">Промени предпочитанията</Link></div>
      {busy && <div role="status" aria-live="polite" className="kosh-menu-grid">{[1,2,3].map(i=><div key={i} className="kosh-skeleton-card"><div className="kosh-skeleton-line"/><div className="kosh-skeleton-line short"/></div>)}</div>}
      {error && <div className="kosh-feedback error" role="alert"><strong>Не успяхме да заредим менютата.</strong><p>{error}</p><button className="kosh-ghost-btn" type="button" onClick={()=>window.location.reload()}>Опитай отново</button></div>}
      {!busy && !error && (menus.length ? <div className="kosh-menu-grid">
        {menus.map(menu => <article key={menu.id} className="kosh-menu-card">
          <div className="kosh-card-top"><span className="kosh-menu-icon" aria-hidden="true">🍽️</span><span className={`kosh-status ${menu.status === "ready" ? "ready" : "pending"}`}>{menu.status === "ready" ? "Готово" : menu.status}</span></div>
          <h3><Link href={`/app/menus/${menu.id}`}>Меню от {menu.start_date ?? "неизвестна дата"}</Link></h3>
          <p className="kosh-menu-meta">{menu.days ?? "—"} дни <span aria-hidden="true">·</span> Бюджет: <strong className="num">{menu.budget_eur ?? "—"} €</strong></p>
          <Link className="kosh-card-link" href={`/app/menus/${menu.id}`}>Отвори менюто <span aria-hidden="true">→</span></Link>
        </article>)}
      </div> : <div className="kosh-empty"><span aria-hidden="true" className="kosh-empty-illustration">🥗</span><h3>Тук ще се появят твоите менюта</h3><p>Менютата, създадени през Android приложението, се показват тук след синхронизация. Можеш да настроиш домакинството си още сега.</p><Link className="btn" href="/app/preferences">Настрой домакинството</Link></div>)}
    </section>
    <p className="note kosh-footnote">Данните се синхронизират чрез твоя профил. Цените и наличностите трябва да се потвърдят преди покупка.</p>
  </main>;
}
