const CACHE = 'ssn-capture-v3'
const scope = self.registration.scope
const shell = new URL('index.html', scope).href
const files = new Set([
  'index.html', 'style.css', 'app.mjs', 'core.mjs', 'map.mjs', 'guide.mjs',
  'campus.json', 'manifest.webmanifest', 'icon.svg',
].map(file => new URL(file, scope).href))

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  await cache.addAll([...files].map(url => new Request(url, { cache: 'reload' })))
  await self.skipWaiting()
})()))

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('ssn-capture-') && key !== CACHE) await caches.delete(key)
  }
  await self.clients.claim()
})()))

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return
  const url = new URL(request.url)
  url.search = ''
  const target = request.mode === 'navigate' && (url.href === scope || url.href === shell)
    ? shell : url.href
  if (!files.has(target)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    // These are fixed public assets. A module request can carry an Origin header
    // that the install request omitted, although the response bytes are identical.
    return await cache.match(target, { ignoreVary: true }) || fetch(request)
  })())
})
