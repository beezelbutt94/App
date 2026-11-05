"use client";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isStrongPassword } from "@/lib/passwordPolicy";

export default function PasswordResetForm() {
  const supabase = useMemo(() => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY), []);
  const [ready, setReady] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getUser().then(({ data, error: authError }) => {
      if (!mounted) return;
      setEligible(!authError && !!data.user);
      setReady(true);
    }).catch(() => {
      if (mounted) setReady(true);
    });
    return () => { mounted = false; };
  }, [supabase]);

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible || !isStrongPassword(password) || password !== confirmation) {
      setError(true);
      return;
    }
    setSaving(true);
    setError(false);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(true);
        return;
      }
      setFinished(true);
      setPassword("");
      setConfirmation("");
      // End the recovery session so the changed password must be used to sign in again.
      await supabase.auth.signOut();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return <div className="wrap" style={{maxWidth:530,paddingTop:48,paddingBottom:64}}>
    <h1>Нова парола</h1>
    {!ready && <p role="status">Проверяваме линка за възстановяване…</p>}
    {ready && !eligible && <p className="alert" role="alert">
      Линкът е невалиден или е изтекъл. <Link href="/app/login">Върни се към входа</Link>, за да поискаш нов.
    </p>}
    {finished && <p role="status">
      Паролата е променена. <Link href="/app/login">Влез отново</Link> с новата парола.
    </p>}
    {eligible && !finished && <form className="card form" onSubmit={updatePassword}>
      <label htmlFor="reset-password">Нова парола</label>
      <input id="reset-password" type="password" required minLength={8} maxLength={72}
        autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      <label htmlFor="reset-confirm">Повтори паролата</label>
      <input id="reset-confirm" type="password" required minLength={8} maxLength={72}
        autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      <p className="note">8–72 знака, малка и главна буква, цифра и специален символ.</p>
      {error && <p role="alert" className="alert">
        Неуспешна промяна. Провери изискванията за паролата и дали линкът още е валиден.
      </p>}
      <button type="submit" disabled={saving || !isStrongPassword(password) || password !== confirmation}>
        {saving ? "Запазване…" : "Смени паролата"}
      </button>
    </form>}
  </div>;
}
