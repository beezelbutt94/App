import { invalidateOfflineLease, updateWallet, walletRevision, type OfflineLease } from "./offlineDb";

export type WalletCard = {id:string;chain:string};
const pngHeader = [137,80,78,71,13,10,26,10];

/** No SVG, hyperlinks or card numbers in the offline payload. */
export async function downloadWallet(lease:OfflineLease,cards:WalletCard[],signal:AbortSignal,fetcher:typeof fetch=fetch) {
  if (!cards.length || cards.length>20) throw Error("Invalid wallet");
  const revision=await walletRevision(lease);
  const copies=[];
  for (const {id,chain} of cards) {
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw Error("Invalid card");
    const response=await fetcher(`/app/cards/${id}/barcode?offline=1`, {
      credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"X-Wallet-Owner":lease.userId},
      signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
    });
    if (response.status===401||response.status===409) await invalidateOfflineLease(lease);
    if (response.status===404) await updateWallet(lease,revision,null);
    if (!response.ok||response.headers.get("content-type")!=="image/png") throw Error("Not a barcode raster");
    const bytes=new Uint8Array(await response.arrayBuffer());
    if (bytes.length>262144||bytes.length<33||pngHeader.some((b,i)=>bytes[i]!==b)) throw Error("Invalid PNG");
    const png=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(""));
    copies.push({id,chain,png});
  }
  signal.throwIfAborted();
  await updateWallet(lease,revision,copies);
}
