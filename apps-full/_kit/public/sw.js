// Offline support for the phone apps: the screens and the last data seen are
// kept, the network is always tried first, and signing out clears the data.
const SHELL = 'shell-v1', DATA = 'data-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  const name = url.pathname.startsWith('/api/') ? DATA : SHELL
  e.respondWith((async () => {
    const cache = await caches.open(name)
    try {
      const res = await fetch(e.request)
      if (res.ok) await cache.put(e.request, res.clone())
      else if (res.status === 401) await caches.delete(DATA)
      return res
    } catch (err) {
      const kept = await cache.match(e.request)
      if (kept) return kept
      throw err
    }
  })())
})
