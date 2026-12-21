const CACHE='ssn-capture-v2', files=['./index.html','./style.css','./app.mjs','./core.mjs','./map.mjs','./guide.mjs','./campus.json','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('ssn-capture-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith('/capture/'))return;e.respondWith((async()=>{const c=await caches.open(CACHE);if(e.request.mode==='navigate')return await c.match('./index.html');return await c.match(e.request)||fetch(e.request)})())});

