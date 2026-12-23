const CACHE_NAME = 'story-pwa-v14';

const PRECACHE_ASSETS = [
  './',
  './style.css',
  './app.js',
  './lib/marked.min.js',
  './manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './data/library.json'
];

/**
 * iOS Safari từ chối phục vụ response có cờ `redirected === true` từ Service Worker
 * cho navigation request. Hàm này tạo bản Response sạch trước khi lưu vào Cache.
 */
async function toCleanResponse(response) {
  if (!response || !response.redirected) {
    return response;
  }
  const body = await response.arrayBuffer();
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: new Headers(response.headers)
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        PRECACHE_ASSETS.map(async (assetUrl) => {
          const req = new Request(assetUrl, { cache: 'reload' });
          const res = await fetch(req);
          if (!res.ok) {
            throw new Error(`Failed to precache ${assetUrl}: ${res.status}`);
          }
          const cleanRes = await toCleanResponse(res);
          await cache.put(assetUrl, cleanRes);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((oldName) => caches.delete(oldName))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.toLowerCase().endsWith('.mp3')) return;

  // Khi app chủ động kiểm tra cập nhật (.json hoặc .md có query ?t=...)
  if ((url.pathname.endsWith('.json') || url.pathname.endsWith('.md')) && url.searchParams.has('t')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).then(async (networkRes) => {
        if (networkRes && networkRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          const cleanUrl = `${url.origin}${url.pathname}`;
          const cleanRes = await toCleanResponse(networkRes.clone());
          await cache.put(cleanUrl, cleanRes);
        }
        return networkRes;
      })
    );
    return;
  }

  // Điều hướng mở app (từ Safari hoặc Home Screen PWA): luôn ưu tiên bản cache './'
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedPage =
          (await cache.match('./')) ||
          (await cache.match(request, { ignoreSearch: true }));
        if (cachedPage) {
          return cachedPage;
        }
        try {
          const networkRes = await fetch(request);
          if (networkRes && networkRes.ok) {
            const cleanRes = await toCleanResponse(networkRes.clone());
            await cache.put('./', cleanRes);
          }
          return networkRes;
        } catch {
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        }
      })()
    );
    return;
  }

  // Chiến lược Cache-First cho toàn bộ tài nguyên tĩnh, .json và .md
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request)
        .then(async (networkResponse) => {
          if (
            networkResponse &&
            networkResponse.status === 200 &&
            networkResponse.type === 'basic'
          ) {
            const cache = await caches.open(CACHE_NAME);
            const cleanRes = await toCleanResponse(networkResponse.clone());
            await cache.put(request, cleanRes);
          }
          return networkResponse;
        })
        .catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }));
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
