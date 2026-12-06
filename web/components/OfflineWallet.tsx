"use client";

import { useEffect, useRef, useState } from "react";
import { offlineSessionLease } from "@/lib/offlineSession";
import { readOffline, updateWallet, walletRevision, type OfflineLease } from "@/lib/offlineDb";
import { downloadWallet, type WalletCard } from "@/lib/offlineWallet";

export default function OfflineWallet({userId,cards}:{userId:string;cards:WalletCard[]}) {
  const operation=useRef<{lease:OfflineLease;signal:AbortSignal}|null>(null);
  const [busy,setBusy]=useState(true);
  const [message,setMessage]=useState("");
  const failure="Офлайн портфейлът не може да се обнови. Презареди с интернет.";
  const saved="Картите са достъпни офлайн до 24 часа от запазването.";
  useEffect(()=>{
    const controller=new AbortController(), signal=controller.signal;
    setBusy(true);
    void (async()=>{
      const lease=await offlineSessionLease(userId,()=>!signal.aborted);
      if (!lease) throw Error("Session unavailable");
      const revision=await walletRevision(lease);
      const local=await readOffline("meta","wallet",userId);
      if (signal.aborted) return;
      const ids=new Set(cards.map(c=>c.id));
      const matches=local && Array.isArray(local.payload) && local.payload.length===ids.size &&
        local.payload.every(c=>ids.has(c.id));
      if (!matches) await updateWallet(lease,revision,null);
      if (signal.aborted) return;
      operation.current={lease,signal};
      setMessage(matches?saved:"Няма запазени карти на устройството.");
      setBusy(false);
    })().catch(()=>{ if (!signal.aborted) setMessage(failure); });
    return ()=>{operation.current=null;controller.abort();};
  },[userId,cards]);

  async function apply(save:boolean){
    if (!operation.current || busy) return;
    const {lease,signal}=operation.current;
    setBusy(true);
    try {
      if (save) await downloadWallet(lease,cards,signal);
      else await updateWallet(lease,await walletRevision(lease),null);
      if (!signal.aborted) setMessage(save?saved:"Офлайн копията са премахнати.");
    } catch { if (!signal.aborted) setMessage(failure); }
    finally { if (!signal.aborted) setBusy(false); }
  }
  return <section aria-label="Офлайн карти">
    <h2>Карти без интернет</h2>
    <p>Запази криптирани копия само на лично устройство. Всеки с достъп до този браузър може да ги сканира до 24 часа. Изходът ги премахва. Промени от други устройства се отразяват при повторно отваряне на картите с интернет.</p>
    <button type="button" className="btn" disabled={busy||!cards.length} onClick={()=>void apply(true)}>Запази всички за 24 часа</button>{" "}
    <button type="button" className="btn secondary" disabled={busy} onClick={()=>void apply(false)}>Изтрий офлайн копията</button>
    <p role="status">{message}</p>
    <a href="/offline.html#wallet">Отвори офлайн копията</a>
  </section>;
}
