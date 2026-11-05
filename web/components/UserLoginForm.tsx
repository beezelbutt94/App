"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { authIssueMessage, classifyAuthFailure, queryLoginIssue, type LoginIssue } from "@/lib/authFeedback";

function SignInForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<LoginIssue | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [registrationSent, setRegistrationSent] = useState(false);
  const supabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  async function googleSignIn() {
    setIssue(null);
    setBusy(true);
    try {
      // Match the working admin flow: check provider availability before redirect.
      const availability = await fetch("/app/auth/provider", { cache: "no-store" });
      if (!availability.ok) throw new Error("Cannot check Google provider");
      const { enabled } = await availability.json() as { enabled: boolean };
      if (!enabled) {
        setIssue("provider_disabled");
        return;
      }
      const { error } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/app/auth/callback` },
      });
      if (error) setIssue(classifyAuthFailure(error.message));
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(false);
    }
  }

  async function passwordSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIssue(null);
    setBusy(true);
    try {
      if (registering) {
        const { data, error } = await supabase().auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: `${window.location.origin}/app/auth/callback` },
        });
        if (error) setIssue(classifyAuthFailure(error.message));
        else if (data.session) window.location.assign("/app");
        else setRegistrationSent(true);
      } else {
        const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
        if (error) setIssue(classifyAuthFailure(error.message));
        else window.location.assign("/app");
      }
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(false);
    }
  }

  async function requestPasswordReset() {
    if (!email.trim() || !email.includes("@")) {
      setIssue("login_failed");
      return;
    }
    setBusy(true);
    setIssue(null);
    setResetSent(false);
    try {
      const callback = new URL("/app/auth/callback", window.location.origin);
      callback.searchParams.set("next", "/app/password-reset");
      const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: callback.toString(),
      });
      if (error) setIssue(classifyAuthFailure(error.message));
      else setResetSent(true);
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(false);
    }
  }

  const callbackIssue = queryLoginIssue(params.get("error"));
  return (
    <div className="wrap" style={{ maxWidth: 530, paddingTop: 48, paddingBottom: 64 }}>
      <h1>{registering ? "Създай профил в КоШиЯм" : "Вход в КоШиЯм"}</h1>
      <p>Използвай същия акаунт като в Android приложението. Менютата и списъците за пазаруване са свързани с твоя профил.</p>
      {!registering && <p><button type="button" className="btn secondary" disabled={busy} onClick={() => {
        setRegistering(true);
        setIssue(null);
        setRegistrationSent(false);
      }}>Нямаш профил? Регистрирай се с имейл</button></p>}
      {(issue || callbackIssue) && <p className="alert" role="alert">{authIssueMessage(issue ?? callbackIssue!)}</p>}
      {registrationSent && <p role="status">Провери имейла си за потвърждение на регистрацията. Ако вече имаш профил, използвай вход.</p>}
      {resetSent && <p role="status">Ако този имейл е регистриран, ще получиш линк за смяна на паролата. Провери и папката за нежелана поща.</p>}
      <div className="card form">
        <button type="button" disabled={busy} onClick={googleSignIn}>
          {busy ? "Свързване…" : "Продължи с Google"}
        </button>
        <p className="note">{registering ? "Или създай профил с имейл и парола." : "Или влез с вече съществуващ имейл акаунт."}</p>
        <form className="form" onSubmit={passwordSignIn}>
          <label htmlFor="web-email">Имейл</label>
          <input id="web-email" type="email" autoComplete="email" required value={email}
            onChange={(event) => setEmail(event.target.value)} />
          <label htmlFor="web-password">Парола</label>
          <input id="web-password" type="password" autoComplete={registering ? "new-password" : "current-password"} required value={password}
            onChange={(event) => setPassword(event.target.value)} />
          <button type="submit" disabled={busy}>{busy ? "Моля, изчакай…" : registering ? "Създай профил" : "Вход с имейл"}</button>
          {!registering && <button type="button" className="btn secondary" onClick={requestPasswordReset} disabled={busy || !email.trim()}>
            Забравена парола? Изпрати линк за възстановяване
          </button>}
          <button type="button" className="btn secondary" disabled={busy} onClick={() => {
            setRegistering(value => !value);
            setIssue(null);
            setRegistrationSent(false);
          }}>{registering ? "Вече имаш профил? Влез" : "Нямаш профил? Регистрирай се"}</button>
        </form>
      </div>
    </div>
  );
}

export default function UserLoginForm() {
  return <Suspense><SignInForm /></Suspense>;
}
