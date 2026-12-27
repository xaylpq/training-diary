const cacheName = 'training-diary-offline-v2'
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.add('/offline.html')),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('training-diary-offline-') && key !== cacheName,
            )
            .map((key) => caches.delete(key)),
        ),
      ),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.mode !== 'navigate' ||
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !['/', '/index.html'].includes(url.pathname)
  )
    return
  event.respondWith(
    fetch(request).catch(() => caches.match('/offline.html', { cacheName })),
  )
})
