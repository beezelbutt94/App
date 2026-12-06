/* Offline document is static and contains no personalised HTML. Private data stays in IndexedDB. */
const CACHE="koshiyam-offline-shell-v7";
const STATIC="koshiyam-static-v2";
self.addEventListener("install",event=>event.waitUntil(
 caches.open(CACHE).then(cache=>cache.add(new Request("/offline.html",{cache:"reload"}))).then(()=>self.skipWaiting())));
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
   const res=await fetch(r);if(res.ok)await cache.put(r,res.clone());return res;
  }));
 }
});
