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
  return <main className="wrap" style={{paddingTop:32,paddingBottom:64}}>
    <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
      <Link className="logo" href="/">КоШиЯм</Link>
      {user && <button onClick={signOut} type="button">Изход</button>}
    </header>
    <h1>Моите менюта</h1>\n    <p><Link href="/app/preferences">Настройки на домакинството</Link></p>
    <p className="note">Същият профил и база данни като Android. В тази първа версия менютата са само за преглед.</p>
    {user && <p>Профил: {user.email ?? "Потребител"}</p>}
    {busy && <p role="status">Зареждане…</p>}
    {error && <p role="alert" style={{color:"var(--danger)"}}>{error}</p>}
    {!busy && !error && (menus.length ? <div style={{display:"grid",gap:12}}>
      {menus.map(menu => <article key={menu.id} className="card">
        <h2 style={{marginTop:0,fontSize:20}}><Link href={\`/app/menus/\${menu.id}\`}>Меню от {menu.start_date ?? "неизвестна дата"}</Link></h2>
        <p>Статус: {menu.status} · {menu.days ?? "—"} дни · Бюджет: {menu.budget_eur ?? "—"} €</p>
      </article>)}
    </div> : <section className="card"><h2>Все още няма менюта</h2><p>Създадените в Android менюта ще се появяват тук след синхронизация.</p></section>)}
  </main>;
}
