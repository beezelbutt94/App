"use client";
import { purgeOfflineCache } from "@/lib/offlineDb";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isStrongPassword } from "@/lib/passwordPolicy";

const COPY = {
  bg: { title: "Нова парола", checking: "Проверяваме линка за възстановяване…", invalid: "Линкът е невалиден или е изтекъл.", back: "Върни се към входа",
    backAfter: ", за да поискаш нов.", done: "Паролата е променена.", signIn: "Влез отново", signInAfter: " с новата парола.", password: "Нова парола",
    repeat: "Повтори паролата", rule: "8–72 знака, малка и главна буква, цифра и специален символ.",
    failed: "Неуспешна промяна. Провери изискванията за паролата и дали линкът още е валиден.", saving: "Запазване…", save: "Смени паролата", login: "/app/login" },
  en: { title: "New password", checking: "Checking your reset link…", invalid: "This link is invalid or has expired.", back: "Go back to sign in",
    backAfter: " to request a new one.", done: "Your password has been changed.", signIn: "Sign in again", signInAfter: " with your new password.",
    password: "New password", repeat: "Repeat the password", rule: "8–72 characters with a lowercase and an uppercase letter, a digit and a symbol.",
    failed: "The password was not changed. Check the password rules and that the link is still valid.", saving: "Saving…", save: "Change password", login: "/en/app/login" },
} as const;

export default function PasswordResetForm({ lang = "bg" }: { lang?: "bg" | "en" }) {
  const t = COPY[lang];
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
      setPassword("");
      setConfirmation("");
      // End the recovery session so the changed password must be used to sign in again.
      await purgeOfflineCache().catch(() => console.warn("Offline cache unavailable during password reset"));
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;
      setFinished(true);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return <div className="wrap" style={{maxWidth:530,paddingTop:48,paddingBottom:64}}>
    <h1>{t.title}</h1>
    {!ready && <p role="status">{t.checking}</p>}
    {ready && !eligible && <p className="alert" role="alert">
      {t.invalid} <Link href={t.login}>{t.back}</Link>{t.backAfter}
    </p>}
    {finished && <p role="status">
      {t.done} <Link href={t.login}>{t.signIn}</Link>{t.signInAfter}
    </p>}
    {eligible && !finished && <form className="card form" onSubmit={updatePassword}>
      <label htmlFor="reset-password">{t.password}</label>
      <input id="reset-password" type="password" required minLength={8} maxLength={72}
        autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
      <label htmlFor="reset-confirm">{t.repeat}</label>
      <input id="reset-confirm" type="password" required minLength={8} maxLength={72}
        autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} />
      <p className="note">{t.rule}</p>
      {error && <p role="alert" className="alert">{t.failed}</p>}
      <button type="submit" disabled={saving || !isStrongPassword(password) || password !== confirmation}>
        {saving ? t.saving : t.save}
      </button>
    </form>}
  </div>;
}
