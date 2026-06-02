const CACHE = 'myclass-v1'
self.addEventListener('install', () => { self.skipWaiting() })
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()) })
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request)
      if (cached) return cached
      try {
        const fresh = await fetch(request)
        if (fresh && fresh.status === 200 && new URL(request.url).origin === self.location.origin) {
          cache.put(request, fresh.clone())
        }
        return fresh
      } catch {
        return cached ?? Response.error()
      }
    }),
  )
})
