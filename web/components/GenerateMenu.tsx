"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

const shareUrl = "https://koshiyam.app/?utm_source=member_share&utm_medium=referral";

export default function GenerateMenu({ userId, pendingId = null, freeAvailable = false }: {
  userId: string;
  pendingId?: string | null;
  freeAvailable?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(pendingId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [manual, setManual] = useState(false);
  const started = useRef(false);
  const attempt = useRef<string | null>(null);

  useEffect(() => { setPending(pendingId); }, [pendingId]);
  useEffect(() => {
    if (!pending) return;
    let active = true;
    let inflight = false;
    const controller = new AbortController();
    const deadline = setTimeout(() => {
      stop();
      setError("Генерирането отнема повече време. Обнови историята, преди да опиташ отново.");
    }, 300000);
    const timer = setInterval(async () => {
      if (inflight) return;
      inflight = true;
      try {
        const r = await fetch(`/app/api/generation-status?id=${encodeURIComponent(pending)}`, {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        const body = await r.json();
        if (!active) return;
        if (!r.ok) {
          if ([401, 404].includes(r.status)) { stop(); setError(body.error); }
          return;
        }
        setError("");
        if (["ready", "archived", "failed"].includes(body.status)) {
          stop();
          setPending(null);
          if (body.status === "failed") setError("Не успяхме да създадем меню. Провери настройките и опитай отново.");
          router.refresh();
        }
      } catch {
        if (active) setError("Връзката прекъсна. Проверяваме отново автоматично.");
      } finally { inflight = false; }
    }, 3000);
    function stop() {
      active = false;
      controller.abort();
      clearInterval(timer);
      clearTimeout(deadline);
    }
    return stop;
  }, [pending, router]);

  async function generate(shared = false) {
    if (started.current || pending) return;
    started.current = true;
    setBusy(true);
    setError("");
    try {
      if (shared && !manual) {
        if (!navigator.share) { setManual(true); return; }
        try { await navigator.share({ title: "КоШиЯм", url: shareUrl }); }
        catch (e) {
          if (!(e instanceof Error && e.name === "AbortError")) setManual(true);
          return;
        }
      }
      // Keep the request ID after transport errors so a retry cannot spend another monthly slot.
      attempt.current ??= crypto.randomUUID();
      const headers: Record<string,string> = { "x-koshiyam-user": userId, "x-menu-request": attempt.current };
      if (shared) headers["x-menu-shared"] = "yes";
      const r = await fetch("/app/api/generate", {
        method: "POST", headers, signal: AbortSignal.timeout(25000),
      });
      const body = await r.json();
      if (r.status < 500) {
        attempt.current = null;
        setCanShare(body.code === "share_reward_available");
        setManual(false);
      }
      if (!r.ok) { setError(body.error); return; }
      setPending(body.menu_id);
      router.refresh();
    } catch {
      setError("Връзката прекъсна. Провери историята преди повторен опит.");
    } finally {
      started.current = false;
      setBusy(false);
    }
  }

  const disabled = busy || Boolean(pending);
  return <section className="card generate-card" id="generate-menu">
    <div>
      <h2>{freeAvailable ? "Твоето първо безплатно меню" : "Създай ново меню"}</h2>
      <p>{freeAvailable ? "Стандартното безплатно меню е за до 3 дни." : "Използваме запазените предпочитания и наличните цени."}</p>
    </div>
    <button className="btn" onClick={() => generate()} disabled={disabled}>
      {busy ? "Изпращаме…" : pending ? "Менюто се подготвя…" : freeAvailable ? "Генерирай безплатно меню" : "Генерирай меню"}
    </button>
    {canShare && <>
      <p>С потвърждението ти за споделяне получаваш едно допълнително меню за месеца. Не проверяваме получателя.</p>
      {manual && <label>Копирай и сподели линка
        <input readOnly value={shareUrl} onFocus={e => e.target.select()} />
      </label>}
      <button className="btn secondary" onClick={() => generate(true)} disabled={disabled}>
        {manual ? "Споделих линка. Генерирай меню" : "Сподели и генерирай меню"}
      </button>
    </>}
    {pending && <p role="status">Можеш да останеш тук. Менюто и покупките ще се покажат автоматично, когато са готови.</p>}
    {error && <p role="alert">{error}</p>}
    {error && pending && <button className="btn secondary" onClick={() => window.location.reload()}>Обнови историята</button>}
  </section>;
}
