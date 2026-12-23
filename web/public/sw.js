/* Offline document is static and contains no personalised HTML. Private data stays in IndexedDB. */
// v5: the offline page shows the list without prices, packs or shops. A new name makes every installed copy fetch it
// again. Give this a new name whenever public/offline.html changes; test/serviceWorker.test.ts checks the pair.
const CACHE="koshiyam-offline-shell-v5";
// v3: older static caches grew with every release; activate deletes them.
const STATIC="koshiyam-static-v3";
// Hashed build files: the newest few hundred cover the current release; older ones are dropped first.
const STATIC_MAX_ENTRIES=250;
self.addEventListener("install",event=>event.waitUntil(
 caches.open(CACHE).then(cache=>cache.add("/offline.html")).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(
 caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("koshiyam-")&&![CACHE,STATIC].includes(k)).map(k=>caches.delete(k))))
 .then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=="GET"||u.origin!==self.location.origin)return;
 // Do not cache authenticated HTML, personalised APIs, auth redirects or session endpoints.
 if(r.mode==="navigate"){
  event.respondWith(fetch(r).catch(()=>caches.match("/offline.html")));
  return;
 }
 if(u.pathname.startsWith("/_next/static/")){
  event.respondWith(caches.open(STATIC).then(async cache=>{
   const hit=await cache.match(r);if(hit)return hit;
   const res=await fetch(r);
   // Storing is best effort: a full quota or a refused write must never turn a good download into an error.
   if(res.ok)event.waitUntil(cache.put(r,res.clone()).then(()=>trim(cache)).catch(()=>{}));
   return res;
  }));
 }
});
async function trim(cache){
 const keys=await cache.keys();
 await Promise.all(keys.slice(0,Math.max(0,keys.length-STATIC_MAX_ENTRIES)).map(k=>cache.delete(k)));
}
