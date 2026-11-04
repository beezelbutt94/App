"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { authIssueMessage, classifyAuthFailure, queryLoginIssue, type LoginIssue } from "@/lib/authFeedback";
import { SiteShell } from "@/components/SiteShell";

function SignInForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<LoginIssue | null>(null);
  const supabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  async function googleSignIn() {
    setIssue(null);
    setBusy(true);
    try {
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
      const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error) setIssue(classifyAuthFailure(error.message));
      else window.location.assign("/app");
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(false);
    }
  }

  const callbackIssue = queryLoginIssue(params.get("error"));
  return (
    <SiteShell lang="bg">
      <div className="wrap" style={{ maxWidth: 530, paddingTop: 48, paddingBottom: 64 }}>
        <h1>Вход в КоШиЯм</h1>
        <p>Използвай същия акаунт като в Android приложението. Менютата и списъците за пазаруване са свързани с твоя профил.</p>
        {(issue || callbackIssue) && <p className="alert" role="alert">{authIssueMessage(issue ?? callbackIssue!)}</p>}
        <div className="card form">
          <button type="button" disabled={busy} onClick={googleSignIn}>
            {busy ? "Свързване…" : "Продължи с Google"}
          </button>
          <p className="note">Или влез с вече съществуващ имейл акаунт.</p>
          <form className="form" onSubmit={passwordSignIn}>
            <label htmlFor="web-email">Имейл</label>
            <input id="web-email" type="email" autoComplete="email" required value={email}
              onChange={(event) => setEmail(event.target.value)} />
            <label htmlFor="web-password">Парола</label>
            <input id="web-password" type="password" autoComplete="current-password" required value={password}
              onChange={(event) => setPassword(event.target.value)} />
            <button type="submit" disabled={busy}>{busy ? "Влизане…" : "Вход с имейл"}</button>
          </form>
        </div>
      </div>
    </SiteShell>
  );
}

export default function LoginPage() {
  return <Suspense><SignInForm /></Suspense>;
}
