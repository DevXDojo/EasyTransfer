// Only cache immutable application assets. Never cache signaling or user data.
const cacheName = 'easytransfer-assets-v1'
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || !/^\/assets\/[\w-]+\.(css|js)$/.test(url.pathname)) return
  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(event.request)
    if (cached) return cached
    const response = await fetch(event.request)
    if (response.ok) await cache.put(event.request, response.clone())
    return response
  }))
})
