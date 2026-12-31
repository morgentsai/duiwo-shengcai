// 簡易離線快取：導覽請求走網路優先，靜態資源走快取優先；/api 一律不快取
const CACHE = 'duiwo-shengcai-v31'
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon-192.png'])))
  self.skipWaiting()
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))))
  self.clients.claim()
})
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(
      // no-cache：每次都跟伺服器確認，不吃 GitHub Pages 的 10 分鐘暫存，更新才會馬上看到
      fetch(e.request, { cache: 'no-cache' })
        .then((r) => {
          const copy = r.clone()
          caches.open(CACHE).then((c) => c.put('./', copy))
          return r
        })
        .catch(() => caches.match('./')),
    )
    return
  }
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((r) => {
          if (r.ok && url.pathname.includes('/assets/')) {
            const copy = r.clone()
            caches.open(CACHE).then((c) => c.put(e.request, copy))
          }
          return r
        }),
    ),
  )
})
