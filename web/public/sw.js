/* Offline app-shell caching: no authenticated API responses, credentials or prices. */
const CACHE="koshiyam-shell-v1";
const SHELL=["/offline"];
self.addEventListener("install",event=>event.waitUntil(
 caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(
 caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
  .then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET"||new URL(req.url).origin!==self.location.origin)return;
 // Network-first navigation, offline fallback. NEVER cache personalised HTML.
 if(req.mode==="navigate"){
  event.respondWith(fetch(req).catch(()=>caches.match("/offline")));
 }
});
self.addEventListener("message",event=>{
 if(event.data?.type==="SKIP_WAITING")self.skipWaiting();
});
