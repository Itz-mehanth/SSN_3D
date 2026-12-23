const CACHE='ssn-world-pwa-v2';
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting())});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('ssn-world-pwa-')&&key!==CACHE)await caches.delete(key);await self.clients.claim()})())});
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(url.pathname.startsWith('/capture/'))return;
 if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range'))return;
 if(req.mode==='navigate'){
  const shell=/^\/ar(\/|$)/.test(url.pathname)?'/__ar_shell__':'/__app_shell__';
  event.respondWith((async()=>{const cache=await caches.open(CACHE);try{const response=await fetch(req);if(response.ok)await cache.put(shell,response.clone());return response}catch{return await cache.match(shell)||await cache.match('/__app_shell__')||new Response('SSN World is offline. Connect to the internet for your first visit.',{headers:{'Content-Type':'text/plain'}})}})());return;
 }
 if(!/^\/(assets|world|world-art|vehicles|characters|brand|splash|voices)\//.test(url.pathname)&&!/^\/ar\/(campus\.glb|life\.json|night\.webp)$/.test(url.pathname))return;
 event.respondWith((async()=>{const cache=await caches.open(CACHE);const cached=await cache.match(req);if(cached&&url.pathname.startsWith('/assets/'))return cached;try{const response=await fetch(req);if(response.ok&&!response.headers.get('content-type')?.includes('text/html')){try{await cache.put(req,response.clone())}catch{}}return response}catch{return cached||Response.error()}})());
});

