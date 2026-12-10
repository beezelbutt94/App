"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { currentOfflineLease, invalidateOfflineLease, pendingChecks, queueCheck } from "@/lib/offlineDb";
import { flushChecks } from "@/lib/shoppingClient";
import { aisleSections, applyPending, shoppingProgress, verifiedSaving, type ShoppingItem } from "@/lib/shoppingSync";
import { formatPurchaseQuantity } from "@/lib/groceryPresentation";
import { purchaseWarning, basketWarning, reviewSource } from "@/lib/savedPurchases";
import { shownPrice } from "./GroceryReviewList";

const eur = (value: number) => new Intl.NumberFormat("bg-BG", { style: "currency", currency: "EUR" }).format(value);
type SyncState = "synced" | "pending" | "sending" | "signed_out";

/**
 * In-store shopping list. Every tick is written to this device first and shown at once; it reaches the account
 * when there is a connection (now, on reconnect, or the next time the app is opened). Aisles follow the walk
 * through a shop, and what is already in the basket sinks to the bottom of its aisle.
 */
export default function ShoppingMode({ userId, menuId, items, stores }: {
  userId: string; menuId: string; items: ShoppingItem[]; stores: Record<string, string>;
}) {
  const [list, setList] = useState(items);
  const [waiting, setWaiting] = useState(0);
  const [state, setState] = useState<SyncState>("synced");
  const [online, setOnline] = useState(true);
  const [hideDone, setHideDone] = useState(false);
  const [storage, setStorage] = useState(true);
  const alive = useRef(true);

  const sync = useCallback(async () => {
    if (!navigator.onLine) return;
    setState("sending");
    const result = await flushChecks(userId);
    // Count what is really still queued: ticks made while the request was in flight are not in `result`.
    const left = await pendingChecks(userId).then((pending) => pending.length, () => result.left);
    if (!alive.current) return;
    setWaiting(left);
    setState(result.signedOut ? "signed_out" : left ? "pending" : "synced");
  }, [userId]);

  useEffect(() => {
    alive.current = true;
    setOnline(navigator.onLine);
    // Ticks made earlier without a connection are shown on top of the list the server sent with this page.
    pendingChecks(userId).then((pending) => {
      if (!alive.current) return;
      const mine = pending.filter((p) => p.menuId === menuId);
      if (mine.length) setList((current) => applyPending(current, mine));
      setWaiting(pending.length);
      if (pending.length) { setState("pending"); void sync(); }
    }).catch(() => setStorage(false));
    const goOnline = () => { setOnline(true); void sync(); };
    const goOffline = () => setOnline(false);
    const onVisible = () => { if (document.visibilityState === "visible") void sync(); };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive.current = false;
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, menuId, sync]);

  async function toggle(item: ShoppingItem) {
    const checked = !item.checked;
    setList((current) => current.map((x) => (x.id === item.id ? { ...x, checked } : x)));
    try {
      await queueCheck({ id: item.id, menuId, userId, checked, at: Date.now() });
      // One queued record per item, so ticking and unticking the same product still counts once.
      setWaiting(await pendingChecks(userId).then((pending) => pending.length));
      setState("pending");
      void sync();
    } catch {
      // No local storage (private browsing): the tick can only be kept if it reaches the server right now.
      setStorage(false);
      const lease = await currentOfflineLease(userId).catch(() => null);
      const saved = await fetch("/app/api/grocery-check", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedUser: userId, changes: [{ id: item.id, checked }] }),
      }).then(async (r) => {
        if (r.status === 401 || r.status === 409) {
          if (lease) await invalidateOfflineLease(lease).catch(() => undefined);
          if (alive.current) setState("signed_out");
        }
        return r.ok;
      }, () => false);
      if (!saved && alive.current) setList((current) => current.map((x) => (x.id === item.id ? { ...x, checked: !checked } : x)));
    }
  }

  const purchaseReview = list.some(item => item.price_source === reviewSource);
  const progress = useMemo(() => shoppingProgress(list.filter(item => item.price_source !== reviewSource)), [list]);
  const sections = useMemo(() => aisleSections(hideDone ? list.filter((item) => !item.checked || item.price_source === reviewSource) : list), [list, hideDone]);
  const status = !online ? `Без връзка — ${waiting ? `${waiting} отметки чакат` : "отметките се пазят на това устройство"}`
    : state === "signed_out" ? "Влез отново, за да запишем отметките в профила"
    : state === "sending" ? "Записваме отметките…"
    : waiting ? `${waiting} отметки чакат запис` : "Всичко е записано";

  return <div className="shop">
    <div className="shop-bar" data-online={online}>
      <div className="shop-bar-row">
        <strong className="num">{progress.done} / {progress.total}</strong>
        <span className="shop-status" role="status" aria-live="polite">{status}</span>
      </div>
      <progress max={Math.max(progress.total, 1)} value={progress.done} aria-label="Напредък на покупките" />
      <div className="shop-bar-row">
        <span className="note">Остава по записани цени: <strong className="num">{eur(progress.remainingVerifiedEur)}</strong>
          {progress.remainingUnpriced > 0 && ` + ${progress.remainingUnpriced} без потвърдена цена`}</span>
        <button type="button" className="shop-filter" aria-pressed={hideDone} onClick={() => setHideDone((v) => !v)}>
          {hideDone ? "Покажи купените" : "Скрий купените"}</button>
      </div>
    </div>
    {!storage && <p className="alert" role="status">Това устройство не позволява локално запазване. Отметките се записват само при връзка с интернет.</p>}
    {purchaseReview && <p className="alert" role="alert">{basketWarning}</p>}
    {!purchaseReview && progress.total > 0 && progress.done === progress.total &&
      <p className="card shop-done" role="status">Всичко е в кошницата. Приятно готвене!</p>}
    {sections.map((section) => <section key={section.code} className="shop-aisle" aria-labelledby={`aisle-${section.code}`}>
      <h2 id={`aisle-${section.code}`}>{section.label}
        <small>{section.items.some(i => i.price_source === reviewSource) ? "за проверка" : section.remaining ? `остават ${section.remaining}` : "готово"}</small></h2>
      <ul>{section.items.map((item) => {
        if (item.price_source === reviewSource) return <li className="alert" key={item.id}>
          <strong>{item.display_name}</strong>
          <p>{purchaseWarning}</p>
          {item.checked && <p>Има запазена отметка. Провери опаковката преди употреба.</p>}
        </li>;
        const saving = verifiedSaving(item);
        const store = item.store_id ? stores[item.store_id] : undefined;
        return <li key={item.id}>
          <label className="shop-item" data-checked={item.checked}>
            <input type="checkbox" checked={item.checked} onChange={() => void toggle(item)} />
            <span className="shop-item-main">
              <span className="shop-item-name">{item.display_name}</span>
              <span className="shop-item-meta">
                {formatPurchaseQuantity(item.quantity_needed, item.unit)} · {new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 3 }).format(item.packs)} оп.
                {store && <> · {store}</>}
              </span>
            </span>
            <span className="shop-item-price">
              <span className="num">{shownPrice(item)}</span>
              {saving > 0 && <span className="shop-promo">промо −{eur(saving)}</span>}
            </span>
          </label>
        </li>;
      })}</ul>
    </section>)}
  </div>;
}
