/**
 * PrepFlow v14 — Service Worker (sw.js)
 * Cache-first for app shell, network-first for navigation,
 * network-only for Gemini API. POST share target → GET redirect.
 */
const CACHE_VERSION = 'prepflow-v14-1';

const PRECACHE_URLS = [
  './index.html',
  './manifest.json',
  'https://fonts.googleapis.com/css2?family=Syne:wght@400;600;700;800&family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;1,9..40,300&family=DM+Mono:wght@400;500&display=swap',
  'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap'
];

const NETWORK_ONLY_HOSTS = ['generativelanguage.googleapis.com'];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_VERSION).then(cache =>
      Promise.allSettled(PRECACHE_URLS.map(url => cache.add(url).catch(() => {})))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(n => n !== CACHE_VERSION).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Share target POST → redirect to GET with query params
  if (request.method === 'POST' && url.pathname.includes('index.html')) {
    event.respondWith((async () => {
      const fd = await request.formData();
      const text = fd.get('text') || fd.get('title') || fd.get('url') || '';
      return Response.redirect(`${url.pathname}?text=${encodeURIComponent(text)}`, 303);
    })());
    return;
  }

  // Gemini API — always network
  if (NETWORK_ONLY_HOSTS.some(h => url.hostname.includes(h))) {
    event.respondWith(fetch(request));
    return;
  }

  // Non-GET → network
  if (request.method !== 'GET') {
    event.respondWith(fetch(request).catch(() => new Response('Offline', { status: 503 })));
    return;
  }

  // Navigation → network-first, fallback to cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(res => {
        caches.open(CACHE_VERSION).then(c => c.put(request, res.clone()));
        return res;
      }).catch(() =>
        caches.match('./index.html') ||
        new Response('<h1>Offline</h1><p>PrepFlow needs a connection for AI features. Your data is safe locally.</p>', { headers: { 'Content-Type': 'text/html' } })
      )
    );
    return;
  }

  // Fonts — cache-first
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(res => {
        caches.open(CACHE_VERSION).then(c => c.put(request, res.clone()));
        return res;
      }))
    );
    return;
  }

  // Everything else — stale-while-revalidate
  event.respondWith(
    caches.match(request).then(cached => {
      const fresh = fetch(request).then(res => {
        if (res && res.status === 200 && res.type !== 'opaque')
          caches.open(CACHE_VERSION).then(c => c.put(request, res.clone()));
        return res;
      }).catch(() => null);
      return cached || fresh;
    })
  );
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

console.log(`[SW] PrepFlow v14 Service Worker ${CACHE_VERSION} ready.`);
