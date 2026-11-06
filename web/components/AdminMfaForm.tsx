"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useState } from "react";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "@/lib/config";

type PendingFactor = { id: string; qr: string | null };
const supabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/** One second factor per privileged session. No secret or OTP is sent to the application backend. */
export default function AdminMfaForm() {
  const [factor, setFactor] = useState<PendingFactor | null>(null);
  const [verified, setVerified] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    (async () => {
      const client = supabase();
      const [{ data: assurance, error: aError }, { data: factors, error: fError }] = await Promise.all([
        client.auth.mfa.getAuthenticatorAssuranceLevel(),
        client.auth.mfa.listFactors(),
      ]);
      if (disposed) return;
      if (aError || fError) { setError("Неуспешна проверка на MFA. Опитайте отново."); return; }
      if (assurance?.currentLevel === "aal2") {
        setVerified(true); return;
      }
      const enrolled = factors?.totp?.find((f) => f.status === "verified");
      if (enrolled) setFactor({ id: enrolled.id, qr: null });
    })().catch(() => { if (!disposed) setError("Неуспешна проверка на MFA."); });
    return () => { disposed = true; };
  }, []);

  async function enroll() {
    setBusy(true); setError("");
    try {
      const { data, error: issue } = await supabase().auth.mfa.enroll({
        factorType: "totp", friendlyName: "KoShiYam privileged portal",
      });
      if (issue || !data?.id || !data.totp?.qr_code) throw new Error("MFA enrollment failed");
      setFactor({ id: data.id, qr: data.totp.qr_code });
    } catch {
      setError("Неуспешно създаване на втори фактор. Проверете настройките на Supabase.");
    } finally { setBusy(false); }
  }
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factor || !/^\d{6}$/.test(code)) { setError("Въведете шестцифрен код."); return; }
    setBusy(true); setError("");
    try {
      const client = supabase();
      const challenge = await client.auth.mfa.challenge({ factorId: factor.id });
      if (challenge.error || !challenge.data?.id) throw new Error("MFA challenge failed");
      const result = await client.auth.mfa.verify({
        factorId: factor.id, challengeId: challenge.data.id, code,
      });
      if (result.error) throw result.error;
      setCode("");
      window.location.assign("/admin/staff");
    } catch {
      setError("Невалиден или изтекъл код. Опитайте отново.");
    } finally { setBusy(false); }
  }
  return <section className="card" style={{ maxWidth: 520, padding: 24 }}>
    {verified ? <p role="status">Вторият фактор е потвърден. <a href="/admin/staff">Отвори служебния портал</a></p> : <>
      <h2>Защита на административната сесия</h2>
      <p>Необходим е код от приложение за двуфакторна автентикация. Не споделяйте QR кода с никого.</p>
      {!factor && <button type="button" disabled={busy} onClick={enroll}>Свържи приложение за MFA</button>}
      {factor?.qr && <>
        <p>Сканирайте QR кода със своето приложение за удостоверяване.</p>
        <img width="220" height="220" alt="Личен QR код за добавяне на двуфакторна автентикация" src={factor.qr} />
      </>}
      {factor && <form className="form" onSubmit={verify}>
        <label htmlFor="staff-otp">Еднократен код (6 цифри)</label>
        <input id="staff-otp" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} />
        <button type="submit" disabled={busy}>Потвърди и продължи</button>
      </form>}
      {error && <p role="alert" className="alert">{error}</p>}
    </>}
  </section>;
}
