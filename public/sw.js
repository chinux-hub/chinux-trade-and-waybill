const CACHE_NAME = 'chinux-tradebill-v4';
const PRECACHE_ROUTES = [
  '/',
  '/welcome',
  '/dashboard',
  '/waybill',
  '/new',
  '/catalog',
  '/catalog/new',
  '/logbook',
  '/ugwo',
  '/store',
  '/settings',
  '/manifest.json',
  '/chinux-logo.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

async function warmLatestRoutes() {
  try {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(
      PRECACHE_ROUTES.map(async (route) => {
        try {
          const fresh = await fetch(route, { cache: 'reload' });
          if (fresh && fresh.status === 200) {
            await cache.put(route, fresh.clone());
          }
        } catch {}
      })
    );
  } catch {}
}

self.addEventListener('install', (event) => {
  event.waitUntil(warmLatestRoutes());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'CHINUX_SW_ACTIVATED', cacheName: CACHE_NAME });
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'REFRESH_OFFLINE_CACHE') {
    event.waitUntil(warmLatestRoutes());
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Skip extensions, non-http(s), cross-origin requests, and all API calls
  if (!url.protocol.startsWith('http')) return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/sw.js') return;

  // Content-hashed Next.js build chunks are immutable per deployment
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const clone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return networkResponse;
          })
          .catch(() => cached || Response.error());
      })
    );
    return;
  }

  // Images/icons/fonts: stale-while-revalidate so updates replace old assets automatically
  if (
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.jpg') ||
    url.pathname.endsWith('.jpeg') ||
    url.pathname.endsWith('.webp') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.js')
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(event.request).then((cached) => {
          const networkFetch = fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                cache.put(event.request, networkResponse.clone());
              }
              return networkResponse;
            })
            .catch(() => cached || Response.error());
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // HTML navigations & Next RSC payloads: Network-First (no-store) so online loads never stick to an old build,
  // while updating the offline cache with the newest version automatically.
  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === 'navigate' || event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('/dashboard') || caches.match('/') || Response.error();
          }
          return Response.error();
        });
      })
  );
});

// Redirect user into the application when they click a notification sent by TradeBill
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/catalog?broadcast=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
