"use client";

import { createBrowserClient } from "@supabase/ssr";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/config";
import { DELETE_WORD, DISPLAYED_ACCOUNT_HEADER, cancellationOutcome, safeStripeUrl, unconfirmedAction, PLANS, euro, type PlanCode, type SubscriptionView } from "@/lib/billingPlans";
import { isStrongPassword } from "@/lib/passwordPolicy";
import { clearOfflineUser } from "@/lib/offlineDb";
import OfflineSignOut from "./OfflineSignOut";

type Feedback = { kind: "ok" | "error"; text: string } | null;
const date = (iso: string | null) => (iso ? new Intl.DateTimeFormat("bg-BG", { dateStyle: "long", timeZone: "Europe/Sofia" }).format(new Date(iso)) : "—");
const planLabel = (plan: string) => (PLANS as Record<string, { label: string }>)[plan]?.label ?? plan;
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;

function Message({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  return feedback.kind === "ok" ? <p role="status">{feedback.text}</p> : <p role="alert" className="alert">{feedback.text}</p>;
}

async function accountRequest(userId: string, body: Record<string, unknown>) {
  const uncertain = { ok: false, unknown: true, data: { error: unconfirmedAction } as Record<string, unknown> };
  try {
    const response = await fetch("/app/api/account", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { "Content-Type": "application/json", [DISPLAYED_ACCOUNT_HEADER]: userId },
      body: JSON.stringify(body),
    });
    if (response.status >= 500 && (body.action === "delete" || body.action === "cancel")) return uncertain;
    const data = await response.json() as Record<string, unknown> | null;
    if (!data || (response.ok && ((body.action === "delete" && data.deleted !== true) ||
      (body.action === "cancel" && !cancellationOutcome(data.outcome))))) return uncertain;
    return { ok: response.ok, unknown: false, data };
  } catch { return uncertain; }
}

export default function AccountSettings({ userId, email, pendingEmail, hasPassword, usesGoogle, subscription, subscriptionUnavailable, premium, roles, billing }: {
  userId: string;
  email: string; pendingEmail: string | null; hasPassword: boolean; usesGoogle: boolean; subscription: SubscriptionView;
  subscriptionUnavailable: boolean; premium: boolean; roles: string[]; billing: "success" | "cancelled" | "portal" | null;
}) {
  const supabase = useMemo(() => createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY), []);
  const [busy, setBusy] = useState<string | null>(null);

  // ---- e-mail
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailFeedback, setEmailFeedback] = useState<Feedback>(null);
  async function changeEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = newEmail.trim().toLowerCase();
    if (!validEmail(address)) return setEmailFeedback({ kind: "error", text: "Въведи валиден имейл адрес." });
    if (address === email.toLowerCase()) return setEmailFeedback({ kind: "error", text: "Това е текущият ти имейл." });
    setBusy("email"); setEmailFeedback(null);
    try {
      // Changing where the account's mail goes is sensitive: ask for the password again first.
      const check = await supabase.auth.signInWithPassword({ email, password: emailPassword });
      if (check.error) return setEmailFeedback({ kind: "error", text: "Текущата парола не е вярна." });
      const { error } = await supabase.auth.updateUser({ email: address }, { emailRedirectTo: `${window.location.origin}/app/auth/callback` });
      if (error) return setEmailFeedback({ kind: "error", text: /rate|too many/i.test(error.message) ? "Твърде много опити. Изчакай малко и опитай отново." : "Имейлът не може да бъде сменен. Възможно е адресът вече да се използва." });
      setNewEmail(""); setEmailPassword("");
      setEmailFeedback({ kind: "ok", text: `Изпратихме линк за потвърждение на ${address}. Имейлът се сменя едва след като го потвърдиш; дотогава влизаш със стария.` });
    } catch { setEmailFeedback({ kind: "error", text: "Няма връзка. Опитай отново." }); } finally { setBusy(null); }
  }

  // ---- password
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);
  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isStrongPassword(next)) return setPasswordFeedback({ kind: "error", text: "Новата парола трябва да е 8–72 знака с малка и главна буква, цифра и специален символ." });
    if (next !== confirm) return setPasswordFeedback({ kind: "error", text: "Двете нови пароли не съвпадат." });
    if (next === current) return setPasswordFeedback({ kind: "error", text: "Новата парола трябва да е различна от текущата." });
    setBusy("password"); setPasswordFeedback(null);
    try {
      const check = await supabase.auth.signInWithPassword({ email, password: current });
      if (check.error) return setPasswordFeedback({ kind: "error", text: "Текущата парола не е вярна." });
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) return setPasswordFeedback({ kind: "error", text: "Паролата не може да бъде сменена. Опитай отново." });
      // Whoever knew the old password is signed out everywhere else.
      await supabase.auth.signOut({ scope: "others" });
      setCurrent(""); setNext(""); setConfirm("");
      setPasswordFeedback({ kind: "ok", text: "Паролата е сменена. Другите устройства са отписани." });
    } catch { setPasswordFeedback({ kind: "error", text: "Няма връзка. Опитай отново." }); } finally { setBusy(null); }
  }
  async function sendPasswordLink() {
    setBusy("password"); setPasswordFeedback(null);
    try {
      const callback = new URL("/app/auth/callback", window.location.origin);
      callback.searchParams.set("next", "/app/password-reset");
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: callback.toString() });
      setPasswordFeedback(error ? { kind: "error", text: "Линкът не може да бъде изпратен. Опитай по-късно." }
        : { kind: "ok", text: `Изпратихме линк за създаване на парола на ${email}.` });
    } catch { setPasswordFeedback({ kind: "error", text: "Няма връзка. Опитай отново." }); } finally { setBusy(null); }
  }

  // ---- subscription
  const [plan, setPlan] = useState<PlanCode>("monthly");
  const [startNow, setStartNow] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [billingFeedback, setBillingFeedback] = useState<Feedback>(
    billing === "success" || billing === "cancelled"
      ? { kind: "ok", text: "Върна се от страницата за плащане. Провери статуса на абонамента по-долу или презареди след минута." } : null);
  async function openStripe(action: "checkout" | "portal") {
    setBusy(action); setBillingFeedback(null);
    const { ok, data } = await accountRequest(userId, action === "checkout" ? { action, plan, immediate_start_consent: startNow } : { action });
    const target = safeStripeUrl(data.url, action);
    if (ok && target) {
      // The customer portal URL is private even if the browser changed accounts mid-request.
      const auth = await supabase.auth.getUser().catch(() => null);
      if (auth && !auth.error && auth.data.user?.id === userId) { window.location.assign(target); return; }
      setBillingFeedback({ kind: "error", text: unconfirmedAction });
      setBusy(null);
      return;
    }
    setBillingFeedback({ kind: "error", text: typeof data.error === "string" ? data.error : "Опитай отново." });
    setBusy(null);
  }
  async function cancelSubscription() {
    setBusy("cancel"); setBillingFeedback(null);
    const { ok, data } = await accountRequest(userId, { action: "cancel" });
    setBusy(null); setConfirmCancel(false);
    if (!ok) return setBillingFeedback({ kind: "error", text: typeof data.error === "string" ? data.error : "Опитай отново." });
    const until = typeof data.access_until === "string" ? date(data.access_until) : null;
    setBillingFeedback({ kind: "ok", text: data.outcome === "refund_pending"
      ? "Абонаментът е отказан в рамките на 48 часа от плащането. Сумата се възстановява изцяло и достъпът приключва."
      : data.outcome === "trial_cancelled" ? `Пробният период е отказан. Няма да бъдеш таксуван${until ? `; достъпът остава до ${until}` : ""}.`
      : `Абонаментът няма да се поднови${until ? `. Достъпът остава до ${until}` : ""}.` });
  }

  // ---- delete
  const [word, setWord] = useState("");
  const [deleteFeedback, setDeleteFeedback] = useState<Feedback>(null);
  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || word.trim() !== DELETE_WORD) return;
    setBusy("delete"); setDeleteFeedback(null);
    const { ok, data, unknown } = await accountRequest(userId, { action: "delete", confirm: word.trim() });
    if (ok || unknown) {
      // A lost reply may follow a committed deletion. Erase only this account's
      // cached data, lock this form and never re-send the destructive request.
      setWord("");
      setBusy("check-account");
      await clearOfflineUser(userId).catch(() => undefined);
      if (ok) { window.location.assign("/"); return; }
      setDeleteFeedback({ kind: "error", text: "Не знаем дали профилът е изтрит. Не повтаряй заявката. Влез отново и провери профила си." });
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user.id === userId) await supabase.auth.signOut({ scope: "local" });
      } catch { /* Remain locked while disconnected. */ }
      return;
    }
    setDeleteFeedback({ kind: "error", text: typeof data.error === "string" ? data.error : "Профилът не може да бъде изтрит в момента." });
    setBusy(null);
  }

  const live = subscription.kind === "trial" || subscription.kind === "active";
  return <div className="account">
    <section className="card account-card" aria-labelledby="account-profile">
      <h2 id="account-profile">Профил</h2>
      <p>Имейл: <strong>{email}</strong></p>
      <p className="note">Вход: {[hasPassword && "имейл и парола", usesGoogle && "Google"].filter(Boolean).join(" · ") || "имейл линк"}</p>
      {pendingEmail && <p role="status">Очаква потвърждение: {pendingEmail}. Отвори линка, който изпратихме на този адрес.</p>}
      {roles.includes("tester") && <p className="note">Имаш достъп като тестер.</p>}
      {roles.includes("moderator") && <p className="note">Имаш права на модератор във форума.</p>}
    </section>

    <section className="card account-card" aria-labelledby="account-email">
      <h2 id="account-email">Смяна на имейл</h2>
      {hasPassword ? <form className="form" onSubmit={changeEmail}>
        <label htmlFor="new-email">Нов имейл</label>
        <input id="new-email" type="email" autoComplete="email" required maxLength={254} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
        <label htmlFor="email-password">Текуща парола</label>
        <input id="email-password" type="password" autoComplete="current-password" required value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} />
        <button type="submit" disabled={busy !== null}>{busy === "email" ? "Изпращаме…" : "Смени имейла"}</button>
      </form> : <p>Влизаш с Google, затова имейлът се управлява от твоя Google профил. За да го смениш тук, първо си създай парола по-долу.</p>}
      <Message feedback={emailFeedback} />
    </section>

    <section className="card account-card" aria-labelledby="account-password">
      <h2 id="account-password">{hasPassword ? "Смяна на парола" : "Създаване на парола"}</h2>
      {hasPassword ? <form className="form" onSubmit={changePassword}>
        <label htmlFor="current-password">Текуща парола</label>
        <input id="current-password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <label htmlFor="next-password">Нова парола</label>
        <input id="next-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} aria-describedby="password-rules" value={next} onChange={(e) => setNext(e.target.value)} />
        <label htmlFor="confirm-password">Повтори новата парола</label>
        <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <p className="note" id="password-rules">8–72 знака, малка и главна буква, цифра и специален символ.</p>
        <button type="submit" disabled={busy !== null}>{busy === "password" ? "Запазваме…" : "Смени паролата"}</button>
      </form> : <>
        <p>Нямаш парола, защото влизаш с Google. Ще ти изпратим линк, с който да си създадеш.</p>
        <button type="button" className="btn secondary" disabled={busy !== null} onClick={sendPasswordLink}>{busy === "password" ? "Изпращаме…" : "Изпрати ми линк"}</button>
      </>}
      <Message feedback={passwordFeedback} />
    </section>

    <section className="card account-card" aria-labelledby="account-subscription">
      <h2 id="account-subscription">Абонамент</h2>
      {subscriptionUnavailable && <p role="alert" className="alert">Данните за абонамента не могат да се заредят. Презареди страницата.</p>}
      {subscription.kind === "trial" && <p>Пробен период на план „{planLabel(subscription.plan)}“ до {date(subscription.until)}. {subscription.cancelling ? "Отказан е и няма да бъдеш таксуван." : "След това планът се таксува автоматично."}</p>}
      {subscription.kind === "active" && <p>Активен план „{planLabel(subscription.plan)}“. {subscription.cancelling ? `Няма да се поднови; достъпът остава до ${date(subscription.until)}.` : `Подновява се на ${date(subscription.until)}.`}</p>}
      {subscription.kind === "past_due" && <p role="alert" className="alert">Последното плащане за план „{planLabel(subscription.plan)}“ не е минало. Обнови начина на плащане.</p>}
      {subscription.kind === "none" && premium && <p>Имаш пълен достъп без абонамент{roles.includes("tester") ? " (тестер)" : ""}.</p>}

      {subscription.kind === "none" && !premium && !subscriptionUnavailable && <>
        <p>С абонамент създаваш менюта за до 31 дни, без ограничение на броя. Първите 7 дни са безплатни за нови абонати.</p>
        <fieldset className="plan-choice">
          <legend>Избери план</legend>
          {(Object.entries(PLANS) as [PlanCode, (typeof PLANS)[PlanCode]][]).map(([code, info]) => <label key={code}>
            <input type="radio" name="plan" value={code} checked={plan === code} onChange={() => setPlan(code)} />
            <span><strong>{info.label}</strong> · {euro(info.amountCents)} {info.period}</span>
          </label>)}
        </fieldset>
        <label className="consent"><input type="checkbox" checked={startNow} onChange={(e) => setStartNow(e.target.checked)} />
          <span>Съгласен съм услугата да започне веднага. Мога да се откажа до 48 часа след първото плащане с пълно възстановяване на сумата (<Link href="/refund">условия за отказ</Link>).</span></label>
        <button type="button" className="btn" disabled={busy !== null || !startNow} onClick={() => void openStripe("checkout")}>{busy === "checkout" ? "Отваряме плащането…" : "Абонирай се"}</button>
        <p className="note">Плащането се извършва на защитена страница на Stripe. Не съхраняваме данни за карти.</p>
      </>}

      {(live || subscription.kind === "past_due") && <div className="account-actions">
        <button type="button" className="btn secondary" disabled={busy !== null} onClick={() => void openStripe("portal")}>{busy === "portal" ? "Отваряме…" : "Управление на плащанията"}</button>
        {live && !subscription.cancelling && !confirmCancel && <button type="button" className="btn secondary" disabled={busy !== null} onClick={() => setConfirmCancel(true)}>Откажи абонамента</button>}
      </div>}
      {live && confirmCancel && <div className="notice-box" role="group" aria-label="Потвърждение за отказ">
        <p>{subscription.kind === "trial" ? "Ако откажеш сега, няма да бъдеш таксуван, а достъпът остава до края на пробния период."
          : subscription.kind === "active" && subscription.refundable ? "Плащането е отпреди по-малко от 48 часа: ако откажеш сега, сумата се възстановява изцяло и достъпът приключва веднага."
          : `Ако откажеш сега, абонаментът няма да се поднови, а достъпът остава до ${date(subscription.until)}.`}</p>
        <div className="account-actions">
          <button type="button" className="btn" disabled={busy !== null} onClick={() => void cancelSubscription()}>{busy === "cancel" ? "Отказваме…" : "Да, откажи"}</button>
          <button type="button" className="btn secondary" disabled={busy !== null} onClick={() => setConfirmCancel(false)}>Запази абонамента</button>
        </div>
      </div>}
      <Message feedback={billingFeedback} />
    </section>

    <section className="card account-card" aria-labelledby="account-signout">
      <h2 id="account-signout">Изход</h2>
      <OfflineSignOut userId={userId} label="Излез от този браузър" />
    </section>

    <section className="card account-card danger-zone" aria-labelledby="account-delete">
      <h2 id="account-delete">Изтриване на профила</h2>
      <p>Изтриват се профилът, настройките, менютата, списъците и клиентските карти. Активен абонамент се прекратява веднага. Действието е необратимо.</p>
      <form className="form" onSubmit={deleteAccount}>
        <label htmlFor="delete-word">Напиши {DELETE_WORD}, за да потвърдиш</label>
        <input id="delete-word" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
        <button type="submit" className="danger" disabled={busy !== null || word.trim() !== DELETE_WORD}>{busy === "delete" ? "Изтриваме…" : "Изтрий профила завинаги"}</button>
      </form>
      <Message feedback={deleteFeedback} />
    </section>
  </div>;
}
