"use client";

import { createBrowserClient } from "@supabase/ssr";
import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

function UserLoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const client = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  async function google() {
    setBusy(true); setError("");
    try {
      const check = await fetch("/app/auth/provider", {cache:"no-store"});
      if (!check.ok) {setError("Не можем да проверим Google входа в момента. Използвайте имейл и парола.");return;}
      const provider = await check.json() as {enabled:boolean};
      if (!provider.enabled) {setError("Google входът не е активиран. Използвайте имейл и парола.");return;}
      const { error } = await client().auth.signInWithOAuth({
        provider: "google", options: { redirectTo: window.location.origin + "/app/auth/callback" }
      });
      if (error) setError(error.message);
    } catch { setError("Неуспешна връзка с Google. Опитайте отново."); }
    finally { setBusy(false); }
  }
  async function login(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const { error } = await client().auth.signInWithPassword({ email: email.trim(), password });
      if (error) setError(error.message);
      else window.location.assign("/app");
    } catch { setError("Входът не успя. Проверете връзката си."); }
    finally { setBusy(false); }
  }
  return <main className="wrap kosh-workspace" style={{maxWidth:520}}>
    <Link href="/">← КоШиЯм</Link>
    <h1>Вход в КоШиЯм</h1>
    <p>Използвай същия профил като в Android приложението.</p>
    <section className="card">
      {(error || params.get("error")==="oauth") && <p role="alert" style={{color:"var(--danger)"}}>{error || "Входът през Google не беше завършен. Опитайте отново или използвайте имейл."}</p>}
      <button type="button" disabled={busy} onClick={google} style={{padding:12,width:"100%",marginBottom:16}}>Продължи с Google</button>
      <form onSubmit={login} style={{display:"grid",gap:12}}>
        <label htmlFor="user-email">Имейл</label>
        <input id="user-email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} style={{padding:12}} />
        <label htmlFor="user-password">Парола</label>
        <input id="user-password" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} style={{padding:12}} />
        <button type="submit" disabled={busy} style={{padding:12}}>{busy?"Моля, изчакай…":"Вход"}</button>
      </form>
    </section>
  </main>;
}

export default function UserLogin(){return <Suspense><UserLoginForm /></Suspense>}
