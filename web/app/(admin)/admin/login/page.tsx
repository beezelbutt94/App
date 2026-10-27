"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  const supabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const callback = () => `${window.location.origin}/admin/auth/callback`;

  async function google() {
    const { error } = await supabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback() } });
    if (error) { setStatus("error"); setMessage(error.message); }
  }

  async function magicLink(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    // shouldCreateUser: false — the dashboard never creates accounts.
    const { error } = await supabase().auth.signInWithOtp({
      email, options: { emailRedirectTo: callback(), shouldCreateUser: false },
    });
    if (error) { setStatus("error"); setMessage(error.message); } else setStatus("sent");
  }

  return (
    <div className="wrap admin">
      <h1>КоШиЯм admin</h1>
      <p className="note">Restricted to allow-listed administrator accounts.</p>
      {params.get("denied") && <p className="alert">This account is not an administrator.</p>}
      {params.get("error") && <p className="alert">Sign-in failed. Try again.</p>}
      {status === "error" && <p className="alert">{message}</p>}
      <div className="form">
        <button type="button" onClick={google}>Continue with Google</button>
        <form className="form" onSubmit={magicLink}>
          <input type="email" required placeholder="admin e-mail" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button className="secondary" type="submit" disabled={status === "sending"}>
            {status === "sent" ? "Check your inbox" : "Send sign-in link"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
