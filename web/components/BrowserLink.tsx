"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

type Link = {
  phase: "closed" | "pending" | "claimed" | "linked";
  ticket?: string;
  side?: "issuer" | "receiver" | "other";
  expires?: string;
  code?: string;
  image?: string;
};

export default function BrowserLink() {
  const [link, setLink] = useState<Link | null>(null);
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!link?.expires) return;
    const timeout = setTimeout(() => {
      setLink(null);
      setValue("");
      setError("Провери дали връзката още е активна.");
    }, Math.max(0, Date.parse(link.expires) - Date.now()));
    return () => clearTimeout(timeout);
  }, [link]);

  async function send(op: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/app/api/browser-link", {
        method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op,
          ticket: op === "confirm" || op === "cancel" ? link?.ticket : undefined,
          code: op === "confirm" || op === "claim" ? value.trim() : undefined,
        }),
      });
      if (!response.ok) {
        setLink(null);
        setError(response.status === 409
          ? "Кодът е невалиден, изтекъл или вече има заявка. Провери състоянието. Между две заявки са нужни 30 секунди."
          : "Провери входа и връзката на двете устройства и опитай отново.");
        return;
      }
      const next: Link = await response.json();
      if (op === "create" && next.code) {
        next.image = await QRCode.toDataURL(next.code, { width: 220, margin: 4 });
      }
      if (op === "status" && link && next.ticket === link.ticket && next.phase === link.phase && next.side === link.side) {
        next.code = link.code;
        next.image = link.image;
      }
      setLink(next);
    } catch {
      setLink(null);
      setError("Не получихме отговор. Провери състоянието преди нов опит.");
    } finally {
      setValue("");
      setBusy(false);
    }
  }

  return <section className="card" aria-labelledby="browser-link">
    <h2 id="browser-link">Свързване на два браузъра · тест</h2>
    <p>Влез отделно със същия профил в двата браузъра. Можеш да потвърдиш една двойка за 24 часа.
      Свързването не дава права, не прехвърля данни от устройството и не замества входа.</p>
    <p>Използвай само собствени устройства. Не споделяй кодовете. За потвърждение имаш 5 минути.</p>
    <fieldset disabled={busy} style={{ minWidth: 0, padding: 0, border: 0 }}>
      <button className="btn secondary" onClick={() => void send("status")}>Провери състоянието</button>
      {link?.phase === "closed" && <>
        <p role="status">Няма активна връзка. Покажи QR на първото устройство, после провери състоянието на второто.</p>
        <button className="btn" onClick={() => void send("create")}>Покажи QR</button>
      </>}
      {link?.phase === "pending" && link.side === "issuer" && (link.image ? <>
        <p>На второто устройство отвори този раздел и провери състоянието. След сканиране обнови състоянието и тук.</p>
        <img src={link.image} width={220} height={220} style={{ maxWidth: "100%", height: "auto" }} alt="Еднократен QR за второто устройство" />
        <p><code style={{ overflowWrap: "anywhere" }}>{link.code}</code></p>
      </> : <p>QR се показва само веднъж. Върни се в първия раздел или отмени заявката.</p>)}
      {link?.phase === "pending" && link.side === "other" && <div className="form">
        <p>Сканирай QR с камерата на телефона и копирай текста тук. Можеш и да препишеш кода под QR.</p>
        <label htmlFor="pair-qr">Еднократен код от първия браузър</label>
        <input id="pair-qr" autoCapitalize="none" autoComplete="off" spellCheck={false}
          maxLength={32} value={value} onChange={e => setValue(e.target.value.toLowerCase())} />
        <button className="btn" disabled={!/^[a-f0-9]{32}$/.test(value)} onClick={() => void send("claim")}>Заяви свързване</button>
      </div>}
      {link?.phase === "claimed" && (link.side === "issuer" ? <div className="form">
        <p>Грешен код отменя заявката.</p>
        <label htmlFor="pair-pin">Шестте цифри от втория браузър</label>
        <input id="pair-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={value}
          onChange={e => setValue(e.target.value)} />
        <button className="btn" disabled={!/^[0-9]{6}$/.test(value)} onClick={() => void send("confirm")}>Потвърди връзката</button>
      </div> : link.side === "receiver" && link.code ?
        <p role="status">Въведи <strong>{link.code}</strong> в първия браузър. После провери състоянието тук.</p>
        : <p>Потвърждението се показва само веднъж на второто устройство. Ако кодът е изгубен, отмени заявката.</p>)}
      {link?.phase === "linked" && <p role="status">{link.side === "other" ?
        "Два други браузъра са свързани." : "Този браузър е свързан."}</p>}
      {link?.expires && <p>Валидно до {new Date(link.expires).toLocaleString("bg-BG")} или докато двата входа са активни.</p>}
      {link?.ticket && <button className="btn secondary" onClick={() => void send("cancel")}>
        {link.phase === "linked" ? "Прекрати връзката" : "Отмени заявката"}
      </button>}
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </section>;
}
