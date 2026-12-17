/* Daily Market Checklist — Network-Only Service Worker
   Emergency stale-cache fix
   Build: 2026.12.17-SW-NETWORK-ONLY-02

   Goals:
   - Never serve stale HTML/JS from CacheStorage.
   - Delete legacy Checklist caches automatically.
   - Preserve localStorage/session/auth/snapshots.
   - Force legacy Area Head dashboard navigation onto fresh V61.
*/

const SW_VERSION = '2026.12.17-SW-NETWORK-ONLY-02';
const AREA_HEAD_V61 = './areahead-dashboard-v61.html?v=2026.12.17-AH61';

self.addEventListener('install', event => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    } catch (_) {}

    try {
      await self.clients.claim();
    } catch (_) {}
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;

  if (req.method !== 'GET') return;

  event.respondWith((async () => {
    try {
      const url = new URL(req.url);
      const sameOrigin = url.origin === self.location.origin;

      // Compatibility bridge:
      // even an old cached login page that redirects to the legacy Area Head URL
      // receives the brand-new V61 dashboard.
      if (
        sameOrigin &&
        req.mode === 'navigate' &&
        /\/checklist\/areahead-dashboard\.html$/i.test(url.pathname)
      ) {
        const target = new URL(AREA_HEAD_V61, self.registration.scope);
        return await fetch(new Request(target.toString(), {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          redirect: 'follow'
        }));
      }

      // All Checklist pages/assets: network-authoritative, never CacheStorage.
      if (sameOrigin) {
        return await fetch(new Request(req, { cache: 'no-store' }));
      }

      return await fetch(req);
    } catch (err) {
      // Do not silently fall back to an obsolete application bundle.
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
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});
