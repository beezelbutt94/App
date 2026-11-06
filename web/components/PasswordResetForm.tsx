"use client";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { isStrongPassword } from "@/lib/passwordPolicy";
import { generateStrongPassword } from "@/lib/passwordGenerator";
import "./PasswordResetForm.css";

export default function PasswordResetForm() {
  const supabase = useMemo(() => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY), []);
  const [ready, setReady] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [generated, setGenerated] = useState(false);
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

  function generatePassword() {
    try {
      setPassword(generateStrongPassword());
      setConfirmation("");
      setVisible(true);
      setGenerated(true);
      setError(false);
    } catch {
      setError(true);
    }
  }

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

  const checks = [
    { text: "8–72 символа", valid: password.length >= 8 && password.length <= 72 },
    { text: "Малка буква", valid: /\p{Ll}/u.test(password) },
    { text: "Главна буква", valid: /\p{Lu}/u.test(password) },
    { text: "Цифра", valid: /\p{Nd}/u.test(password) },
    { text: "Специален знак", valid: /[^\p{L}\p{N}\s]/u.test(password) },
  ];
  const matching = confirmation.length > 0 && confirmation === password;
  return (
    <div className="wrap recovery-screen">
      <div className="recovery-head">
        <img src="/brand/koshiyam-mark.svg" alt="" width="70" height="70" />
        <div>
          <div className="recovery-kicker">Защита на профила</div>
          <h1>Създай нова парола</h1>
        </div>
      </div>
      <p className="recovery-intro">Задай сигурна парола за своя КоШиЯм профил. Ако линкът не работи, заяви нов от страницата за вход.</p>
      {!ready && <p className="recovery-state" role="status">Проверяваме линка за възстановяване…</p>}
      {ready && !eligible && !finished && <div className="recovery-state" role="alert">
        <strong>Линкът не е валиден или е изтекъл.</strong>
        <p className="recovery-note">Възможно е също да е отворен в друг браузър. Върни се към входа и поискай нов линк.</p>
        <Link className="btn secondary recovery-back" href="/app/login">Към входа и възстановяване</Link>
      </div>}
      {finished && <div className="recovery-state" role="status">
        <strong>Паролата е променена.</strong>
        <p className="recovery-note">Можеш да влезеш отново с новата парола.</p>
        <Link className="btn secondary recovery-back" href="/app/login">Влез в профила</Link>
      </div>}
      {eligible && !finished && <div className="recovery-panel">
        <form className="recovery-form" onSubmit={updatePassword}>
          <div className="recovery-field">
            <label htmlFor="reset-password">Нова парола</label>
            <div className="recovery-input-wrap">
              <input id="reset-password" type={visible ? "text" : "password"} required minLength={8} maxLength={72}
                autoComplete="new-password" value={password} onChange={e => {setPassword(e.target.value);setGenerated(false);setError(false);}}
                aria-describedby="recovery-password-rules" />
              <button type="button" aria-label={visible ? "Скрий новата парола" : "Покажи новата парола"}
                aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? "Скрий" : "Покажи"}</button>
            </div>
            <div id="recovery-password-rules" className="recovery-checks">
              {checks.map(check => <span key={check.text} data-passed={check.valid}>
                {check.valid ? "✓" : "○"} {check.text}
              </span>)}
            </div>
          </div>
          <div className="recovery-actions">
            <button type="button" onClick={generatePassword}>Генерирай сигурна парола</button>
          </div>
          {generated && <p className="recovery-note" role="status">
            Генерирахме парола локално на устройството. Запази я в мениджър за пароли и я въведи повторно.
          </p>}
          <div className="recovery-field">
            <label htmlFor="reset-confirm">Повтори паролата</label>
            <div className="recovery-input-wrap">
              <input id="reset-confirm" type={confirmVisible ? "text" : "password"} required minLength={8} maxLength={72}
                autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} />
              <button type="button" aria-label={confirmVisible ? "Скрий потвърждението" : "Покажи потвърждението"}
                aria-pressed={confirmVisible} onClick={() => setConfirmVisible(value => !value)}>{confirmVisible ? "Скрий" : "Покажи"}</button>
            </div>
            <p className="recovery-note" aria-live="polite">
              {confirmation ? (matching ? "Паролите съвпадат." : "Паролите не съвпадат.") : "Повтори паролата за потвърждение."}
            </p>
          </div>
          {error && <p role="alert" className="alert">Неуспешна промяна. Провери правилата за парола и валидността на линка.</p>}
          <button className="recovery-primary" type="submit" disabled={saving || !isStrongPassword(password) || !matching}>
            {saving ? "Запазване…" : "Смени паролата"}
          </button>
          <p className="recovery-note">Новата парола се обработва от защитената система за удостоверяване, не се запазва в тази страница.</p>
        </form>
      </div>}
      <Link className="recovery-back" href="/app/login">← Обратно към входа</Link>
    </div>
  );
}
