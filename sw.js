/* Daily Market Checklist — Balanced Service Worker
   Production Hotfix
   Build: 2026.12.19-SW-BALANCED-01

   Strategy:
   - HTML/navigation: always revalidate from network (no stale app shell).
   - Critical unversioned JS: network-revalidate.
   - Versioned assets / images / fonts: cache-first for speed.
   - No interception of POST/write requests.
*/

const CACHE_NAME = 'dm-checklist-balanced-v1';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      );
    } catch (_) {}
    await self.clients.claim();
  })());
});

function isHtmlRequest(req) {
  if (req.mode === 'navigate') return true;
  const accept = req.headers.get('accept') || '';
  return accept.includes('text/html');
}

function isCriticalJs(url) {
  const p = url.pathname.toLowerCase();
  return (
    p.endsWith('/app-config.js') ||
    p.endsWith('/auth-client.js') ||
    p.endsWith('/dm-boot.js') ||
    p.endsWith('/dm-passport.js') ||
    p.endsWith('/dm-snapshot.js') ||
    p.endsWith('/dm-regional-snapshot.js') ||
    p.endsWith('/dm-admin-fast.js')
  );
}

function isFastCacheAsset(req, url) {
  if (url.searchParams.has('v')) return true;
  return ['style', 'image', 'font'].includes(req.destination);
}

async function networkRevalidate(req) {
  return fetch(new Request(req, { cache: 'no-cache' }));
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(req);
  if (hit) return hit;

  const res = await fetch(req);
  if (res && res.ok) {
    try { await cache.put(req, res.clone()); } catch (_) {}
  }
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(req);

  const refresh = fetch(req).then(async res => {
    if (res && res.ok) {
      try { await cache.put(req, res.clone()); } catch (_) {}
    }
    return res;
  }).catch(() => null);

  if (hit) {
    refresh.catch(() => {});
    return hit;
  }

  const fresh = await refresh;
  if (fresh) return fresh;
  throw new Error('NETWORK_FAILED');
}

self.addEventListener('fetch', event => {
  const req = event.request;

  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      if (isHtmlRequest(req)) {
        return await networkRevalidate(req);
      }

      if (isCriticalJs(url)) {
        return await networkRevalidate(req);
      }

      if (isFastCacheAsset(req, url)) {
        return await cacheFirst(req);
      }

      return await staleWhileRevalidate(req);

    } catch (_) {
      try {
        const cache = await caches.open(CACHE_NAME);
        const hit = await cache.match(req);
        if (hit) return hit;
      } catch (_) {}

      if (isHtmlRequest(req)) {
        return new Response(
          '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Tahoma,sans-serif;text-align:center;padding:40px">اتصال اینترنت برقرار نیست. لطفاً اتصال را بررسی کنید و دوباره وارد سامانه شوید.</body></html>',
          {
            status: 503,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store'
            }
          }
        );
      }

      return Response.error();
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
