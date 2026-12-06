"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { authIssueMessage, classifyAuthFailure, queryLoginIssue, type LoginIssue } from "@/lib/authFeedback";
import { watchOfflineIdentity } from "@/lib/offlineSession";
import { signupOutcome } from "@/lib/signupOutcome";
import { isStrongPassword } from "@/lib/passwordPolicy";
import { loginCopy, type LoginLang } from "@/lib/loginCopy";
import { registrationProfile } from "@/lib/registrationProfile";
import { normalizedResetEmail } from "@/lib/resetRequest";
import { accountModeFromQuery } from "@/lib/loginRouteMode";

function SignInForm({ lang }: { lang: LoginLang }) {
  useEffect(() => lang === "en" ? watchOfflineIdentity() : undefined, [lang]);
  const t = loginCopy[lang];
  const params = useSearchParams();
  const router = useRouter();
  const loginPath = lang === "en" ? "/en/app/login" : "/app/login";
  const confirmationRequested = params.get("registration") === "accepted";
  const confirmationRef = useRef<HTMLDialogElement>(null);
  const routeMode = accountModeFromQuery(params);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [invalidProfile, setInvalidProfile] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<LoginIssue | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [registering, setRegistering] = useState(routeMode === "register");
  const [registrationAccepted, setRegistrationAccepted] = useState(false);
  const [weakPassword, setWeakPassword] = useState(false);
  const [resetNeedsEmail, setResetNeedsEmail] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  useEffect(() => {
    setRegistering(routeMode === "register");
    setIssue(null);
    setRegistrationAccepted(confirmationRequested);
    setResetSent(false);
  }, [routeMode, confirmationRequested]);
  useEffect(() => {
    const dialog = confirmationRef.current;
    if (registrationAccepted && dialog && !dialog.open) dialog.showModal();
    else if (!registrationAccepted && dialog?.open) dialog.close();
  }, [registrationAccepted]);
  const emailRef = useRef<HTMLInputElement>(null);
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
    setWeakPassword(false);
    setRegistrationAccepted(false);
    setResetSent(false);
    setBusy(true);
    try {
      if (registering) {
        const profile = registrationProfile(name, nickname);
        if (!profile) { setInvalidProfile(true); return; }
        setInvalidProfile(false);
        if (!isStrongPassword(password)) {
          setWeakPassword(true);
          return;
        }
        const { data, error } = await supabase().auth.signUp({
          email: email.trim(), password,
          options: { emailRedirectTo: `${window.location.origin}/app/auth/callback`, data: profile },
        });
        const outcome = signupOutcome(data.session, error);
        if (outcome === "failed") setIssue(classifyAuthFailure(error!.message));
        else if (outcome === "authenticated") window.location.assign("/app");
        else {
          setPassword("");
          setPasswordVisible(false);
          setRegistering(false);
          router.replace(`${loginPath}?registration=accepted`);
        }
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
    const address = normalizedResetEmail(email);
    if (!address) {
      setResetNeedsEmail(true);
      emailRef.current?.focus();
      return;
    }
    setResetNeedsEmail(false);
    setBusy(true);
    setIssue(null);
    setResetSent(false);
    try {
      const callback = new URL("/app/auth/callback", window.location.origin);
      callback.searchParams.set("next", lang === "en" ? "/en/app/password-reset" : "/app/password-reset");
      const { error } = await supabase().auth.resetPasswordForEmail(address, {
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
    <div className="wrap ks-login-page" style={{ maxWidth: 530, paddingTop: 48, paddingBottom: 64 }}>
      <h1>{registering ? t.headingRegister : t.headingLogin}</h1>
      <p>{t.intro}</p>
      <button type="button" className="btn secondary" disabled={busy} onClick={() => {
        setRegistering(value => !value);
        setIssue(null);
        setRegistrationAccepted(false);
        setResetSent(false);
        setWeakPassword(false);
        setInvalidProfile(false);
        setPassword("");
      }}>{registering ? t.loginLink : t.signupLink}</button>
      {(issue || callbackIssue) && <p className="alert" role="alert">{authIssueMessage(issue ?? callbackIssue!, lang)}</p>}
      <dialog ref={confirmationRef} aria-labelledby="registration-confirmation-title"
        aria-describedby="registration-confirmation-description"
        style={{ maxWidth: 460, width: "calc(100% - 32px)", padding: 24, borderRadius: 16, border: "1px solid #DDE8DA" }}
        onClose={() => {
          setRegistrationAccepted(false);
          router.replace(loginPath, { scroll: false });
          emailRef.current?.focus();
        }}>
        <h2 id="registration-confirmation-title">{t.confirmationTitle}</h2>
        <p id="registration-confirmation-description">{t.confirmationInstructions}</p>
        <p className="note">{t.registrationSuccess}</p>
        <button type="button" className="btn" autoFocus onClick={() => confirmationRef.current?.close()}>
          {t.confirmationDismiss}
        </button>
      </dialog>
      {invalidProfile && <p className="alert" role="alert">{t.invalidProfile}</p>}
      {weakPassword && <p className="alert" role="alert">{t.weakPassword}</p>}
      {resetSent && <p role="status">{t.resetSuccess}</p>}
      <div className="card form">
        <button type="button" disabled={busy} onClick={googleSignIn}>
          {busy ? t.connecting : t.google}
        </button>
        <p className="note">{registering ? t.dividerRegister : t.dividerLogin}</p>
        <form className="form" onSubmit={passwordSignIn}>
          {registering && <>
            <label htmlFor="web-name">{t.name}</label>
            <input id="web-name" name="name" autoComplete="name" required maxLength={100} value={name}
              onChange={(event) => { setName(event.target.value); setInvalidProfile(false); }} />
            <label htmlFor="web-nickname">{t.nickname}</label>
            <input id="web-nickname" name="nickname" autoComplete="nickname" required maxLength={40} value={nickname}
              onChange={(event) => { setNickname(event.target.value); setInvalidProfile(false); }} />
          </>}
          <label htmlFor="web-email">{t.email}</label>
          <input id="web-email" name="email" ref={emailRef} type="email" autoComplete="username" required value={email}
            aria-invalid={resetNeedsEmail || undefined}
            aria-describedby={resetNeedsEmail ? "recovery-email-error" : undefined}
            onChange={(event) => { setEmail(event.target.value); setResetNeedsEmail(false); setRegistrationAccepted(false); setResetSent(false); }} />
          {resetNeedsEmail && <p id="recovery-email-error" role="alert">{t.resetEmailRequired}</p>}
          <label htmlFor="web-password">{t.password}</label>
          <input id="web-password" name="password" type={passwordVisible ? "text" : "password"}
            autoComplete={registering ? "new-password" : "current-password"} required value={password}
            minLength={registering ? 8 : undefined} maxLength={registering ? 72 : undefined}
            aria-describedby={registering ? "password-strength-hint" : undefined}
            onChange={(event) => { setPassword(event.target.value); setWeakPassword(false); }} />
          <button type="button" className="btn secondary" aria-pressed={passwordVisible}
            onClick={() => setPasswordVisible(value => !value)}>{passwordVisible ? t.hidePassword : t.showPassword}</button>
          {registering && <p id="password-strength-hint" className="note">{t.weakPassword}</p>}
          <button type="submit" disabled={busy}>{busy ? t.busy : registering ? t.submitRegister : t.submitLogin}</button>
          {!registering && <button type="button" className="btn secondary" onClick={requestPasswordReset} disabled={busy}>
            {t.forgot}
          </button>}
        </form>
      </div>
    </div>
  );
}

export default function UserLoginForm({ lang = "bg" }: { lang?: LoginLang }) {
  return <Suspense><SignInForm lang={lang} /></Suspense>;
}
