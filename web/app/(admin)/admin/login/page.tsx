"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { authIssueMessage, classifyAuthFailure, queryLoginIssue, type LoginIssue } from "@/lib/authFeedback";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"google" | "password" | "magic" | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [issue, setIssue] = useState<LoginIssue | null>(null);
  const supabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const callback = () => `${window.location.origin}/admin/auth/callback`;

  async function google() {
    setIssue(null);
    setBusy("google");
    try {
      // Supabase returns an opaque 400 page when a disabled provider is invoked.
      // Check the public provider status first and keep the user on the login screen instead.
      const availability = await fetch("/admin/auth/provider", { cache: "no-store" });
      if (!availability.ok) throw new Error("Cannot check Google provider");
      const { enabled } = await availability.json() as { enabled: boolean };
      if (!enabled) {
        setIssue("provider_disabled");
        return;
      }
      const { error } = await supabase().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback() },
      });
      if (error) setIssue(classifyAuthFailure(error.message));
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(null);
    }
  }

  async function passwordLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIssue(null);
    setBusy("password");
    try {
      const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setIssue(classifyAuthFailure(error.message));
      } else {
        // Browser client stores the session cookies; the protected dashboard rechecks the user.
        window.location.assign("/admin/entry");
      }
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(null);
    }
  }

  async function magicLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIssue(null);
    setEmailSent(false);
    setBusy("magic");
    try {
      const { error } = await supabase().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: callback(), shouldCreateUser: false },
      });
      if (error) setIssue(classifyAuthFailure(error.message));
      else setEmailSent(true);
    } catch {
      setIssue("login_failed");
    } finally {
      setBusy(null);
    }
  }

  const callbackIssue = queryLoginIssue(params.get("error"));
  return (
    <div className="wrap admin">
      <h1>КоШиЯм admin</h1>
      <p className="note">Only verified administrator accounts can enter this dashboard.</p>
      {params.has("denied") && <p className="alert" role="alert">This account is not an administrator.</p>}
      {(issue || callbackIssue) && <p className="alert" role="alert">{authIssueMessage(issue ?? callbackIssue!)}</p>}

      <div className="form">
        <button type="button" onClick={google} disabled={busy !== null}>
          {busy === "google" ? "Connecting to Google…" : "Continue with Google"}
        </button>
        <p className="note">If Google is not yet enabled in Supabase, use your existing password below.</p>

        <form className="form" onSubmit={passwordLogin}>
          <label htmlFor="admin-email">Email</label>
          <input id="admin-email" type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} />
          <label htmlFor="admin-password">Password</label>
          <input id="admin-password" type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
          <button type="submit" disabled={busy !== null}>
            {busy === "password" ? "Signing in…" : "Sign in with email and password"}
          </button>
        </form>

        <details>
          <summary>Use a one-time email link instead</summary>
          <p className="note">Email links may be temporarily rate-limited and work only once. Open the newest link in the same browser.</p>
          <form className="form" onSubmit={magicLink}>
            <label htmlFor="admin-link-email">Email</label>
            <input id="admin-link-email" type="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} />
            <button className="secondary" type="submit" disabled={busy !== null || emailSent}>
              {busy === "magic" ? "Sending…" : emailSent ? "Link requested" : "Send one-time sign-in link"}
            </button>
          </form>
          {emailSent && <p role="status">Check your inbox and use the newest link. Do not request another immediately.</p>}
        </details>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
