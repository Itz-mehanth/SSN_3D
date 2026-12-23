const CACHE='ssn-world-pwa-v2';
self.addEventListener('install',event=>{event.waitUntil(self.skipWaiting())});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{for(const key of await caches.keys())if(key.startsWith('ssn-world-pwa-')&&key!==CACHE)await caches.delete(key);await self.clients.claim()})())});
// The network's answer goes to the page at once and is stored afterwards. A full or slow disk must never hold up a visitor.
const store=(event,key,response)=>event.waitUntil((async()=>{try{await (await caches.open(CACHE)).put(key,response)}catch{/* No room: the site works without it. */}})());
const find=(key,patience)=>Promise.race([caches.open(CACHE).then(cache=>cache.match(key)),new Promise(done=>setTimeout(done,patience))]).catch(()=>undefined);
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url);
 if(url.pathname.startsWith('/capture/'))return;
 if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range'))return;
 if(req.mode==='navigate'){
  const shell=/^\/ar(\/|$)/.test(url.pathname)?'/__ar_shell__':'/__app_shell__';
  event.respondWith((async()=>{try{const response=await fetch(req);if(response.ok)store(event,shell,response.clone());return response}catch{return await find(shell,3000)||await find('/__app_shell__',3000)||new Response('SSN World is offline. Connect to the internet for your first visit.',{headers:{'Content-Type':'text/plain'}})}})());return;
 }
 if(!/^\/(assets|world|world-art|vehicles|characters|brand|splash|voices)\//.test(url.pathname)&&!/^\/ar\/(campus\.glb|life\.json|night\.webp)$/.test(url.pathname))return;
 event.respondWith((async()=>{
  // Files in /assets/ have their content in their name, so a stored one is always right.
  if(url.pathname.startsWith('/assets/')){const cached=await find(req,700);if(cached)return cached}
  try{const response=await fetch(req);if(response.ok&&!response.headers.get('content-type')?.includes('text/html'))store(event,req,response.clone());return response}
  catch{return await find(req,3000)||Response.error()}
 })());
});

// Notifications. What arrives was written by the team or says that a friend came in; either way it only ever opens this site.
const own=link=>{try{const url=new URL(typeof link==='string'?link:'/',self.location.origin);return url.origin===self.location.origin?url.href:self.location.origin+'/'}catch{return self.location.origin+'/'}};
self.addEventListener('push',event=>{
 let told={};try{told=event.data?.json()??{}}catch{/* An empty message still has to show something. */}
 const words=(value,longest,otherwise)=>typeof value==='string'&&value?value.slice(0,longest):otherwise,tag=words(told.tag,40,'news');
 event.waitUntil(self.registration.showNotification(words(told.title,80,'SSN World'),{body:words(told.body,240,'There is something new on the campus.'),icon:'/brand/icon-192.png',badge:'/brand/badge-96.png',tag,renotify:true,data:{link:own(told.link)}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const open=(await self.clients.matchAll({type:'window',includeUncontrolled:true})).find(page=>new URL(page.url).origin===self.location.origin&&!/^\/(ar|capture)\//.test(new URL(page.url).pathname));
  // Somebody in the middle of exploring keeps their place; the news opens beside them.
  if(open){await open.focus();open.postMessage({ssnNews:true});return}
  await self.clients.openWindow(own(event.notification.data?.link));
 })());
});
