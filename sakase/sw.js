// 家事🌸咲かせ Service Worker
// 方針: 同一オリジンの静的アセットのみ stale-while-revalidate（キャッシュを返しつつ裏で更新）。
// Supabase など他オリジンへのリクエストは一切キャッシュせず素通りする。
const CACHE_NAME = 'kaji-sakase-v4';

// アプリシェルの静的アセット（同一オリジン）
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './config.js',
  './css/styles.css',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 他オリジン（Supabase *.supabase.co / CDN 等）は素通り：キャッシュしない
  if (url.origin !== self.location.origin) return;

  // stale-while-revalidate: キャッシュがあれば即返し、裏でネットワークから更新
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
