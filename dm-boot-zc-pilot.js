(() => {
  'use strict';

  const ROOT_PATH = '/checklist/';
  const BUILD_URL = 'build-zc-pilot.json';
  const BUILD_KEY = 'dmzc:build';
  const REPAIR_KEY = 'dmzc:lastRepair';
  const READY_KEY = 'dmzc:lastReady';
  const REPAIR_COOLDOWN_MS = 60 * 1000;
  const FETCH_TIMEOUT_MS = 3500;

  let build = '';
  let checking = false;
  let repairing = false;
  let ready = false;

  function now() { return Date.now(); }

  function safeGet(storage, key) {
    try { return storage.getItem(key) || ''; } catch (_) { return ''; }
  }

  function safeSet(storage, key, value) {
    try { storage.setItem(key, String(value)); } catch (_) {}
  }

  function currentPage() {
    return (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  }

  function isOurUrl(url) {
    try {
      return new URL(url, location.href).pathname.indexOf(ROOT_PATH) === 0;
    } catch (_) {
      return false;
    }
  }

  function removeSessionCaches() {
    const prefixes = ['dmInstant:', 'dmCache:', 'dmBootstrap:', 'dmDisplay:', 'dmPrefetch:'];
    let removed = 0;
    try {
      const keys = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && prefixes.some(p => k.indexOf(p) === 0)) keys.push(k);
      }
      keys.forEach(k => { sessionStorage.removeItem(k); removed++; });
    } catch (_) {}
    return removed;
  }

  async function unregisterWorkers() {
    if (!('serviceWorker' in navigator)) return 0;
    let removed = 0;
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        try {
          const scopePath = new URL(reg.scope).pathname;
          if (scopePath.indexOf(ROOT_PATH) !== 0) continue;
          if (await reg.unregister()) removed++;
        } catch (_) {}
      }
    } catch (_) {}
    return removed;
  }

  async function clearCacheStorage() {
    if (!('caches' in window)) return 0;
    let removed = 0;
    try {
      const names = await caches.keys();
      for (const name of names) {
        try {
          const cache = await caches.open(name);
          const reqs = await cache.keys();
          for (const req of reqs) {
            if (!isOurUrl(req.url)) continue;
            if (await cache.delete(req)) removed++;
          }
        } catch (_) {}
      }
    } catch (_) {}
    return removed;
  }

  function overlay(text) {
    let el = document.getElementById('dmzc-overlay');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dmzc-overlay';
      el.setAttribute('dir', 'rtl');
      el.style.cssText = [
        'position:fixed','inset:0','z-index:2147483647','display:flex','align-items:center','justify-content:center',
        'background:rgba(245,247,251,.96)','backdrop-filter:blur(8px)','font-family:Tahoma,Arial,sans-serif'
      ].join(';');
      const card = document.createElement('div');
      card.style.cssText = 'background:#fff;border:1px solid #e6e9ef;border-radius:22px;padding:24px 28px;box-shadow:0 20px 60px rgba(20,30,50,.14);min-width:280px;text-align:center;color:#111827;font-weight:800';
      card.innerHTML = '<div style="font-size:18px;margin-bottom:8px">⚡ دیلی مارکت</div><div id="dmzc-overlay-text" style="font-size:13px;color:#667085">در حال آماده‌سازی آخرین نسخه…</div>';
      el.appendChild(card);
      (document.body || document.documentElement).appendChild(el);
    }
    const t = document.getElementById('dmzc-overlay-text');
    if (t) t.textContent = text || 'در حال آماده‌سازی آخرین نسخه…';
    return el;
  }

  function hideOverlay() {
    const el = document.getElementById('dmzc-overlay');
    if (el) el.remove();
  }

  function reloadUrl(targetBuild, reason) {
    const u = new URL(location.href);
    if (targetBuild) u.searchParams.set('dmv', targetBuild);
    u.searchParams.set('dmr', String(now()));
    if (reason) u.searchParams.set('dmreason', String(reason).slice(0, 40));
    return u.pathname + '?' + u.searchParams.toString() + u.hash;
  }

  async function repair(reason, targetBuild, force) {
    if (repairing) return false;
    const lastRepair = Number(safeGet(localStorage, REPAIR_KEY) || 0);
    if (!force && now() - lastRepair < REPAIR_COOLDOWN_MS) return false;

    repairing = true;
    safeSet(localStorage, REPAIR_KEY, now());
    overlay('در حال تازه‌سازی هوشمند؛ اطلاعات ورود شما حفظ می‌شود…');

    removeSessionCaches();
    await Promise.all([unregisterWorkers(), clearCacheStorage()]);

    if (targetBuild) safeSet(localStorage, BUILD_KEY, targetBuild);
    location.replace(reloadUrl(targetBuild || build || safeGet(localStorage, BUILD_KEY), reason || 'repair'));
    return true;
  }

  async function fetchBuild() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const url = BUILD_URL + '?_=' + now();
      const res = await fetch(url, { cache: 'no-store', signal: controller.signal, credentials: 'same-origin' });
      if (!res.ok) throw new Error('BUILD_HTTP_' + res.status);
      const data = await res.json();
      return String(data && data.build || '').trim();
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkBuild() {
    if (checking) return;
    checking = true;
    try {
      const remoteBuild = await fetchBuild();
      if (!remoteBuild) return;
      build = remoteBuild;

      const previous = safeGet(localStorage, BUILD_KEY);
      const pageBuild = new URLSearchParams(location.search).get('dmv') || '';

      if (!previous) {
        // First migration into Zero-Cache: perform one automatic clean reload so
        // an old controlling Service Worker cannot keep serving stale assets.
        await repair('first-zero-cache-install', remoteBuild, true);
        return;
      }

      if (previous !== remoteBuild || (pageBuild && pageBuild !== remoteBuild)) {
        await repair('build-change', remoteBuild, true);
        return;
      }

      unregisterWorkers();
    } catch (err) {
      // Network/backend slowness is NOT a cache failure. Continue normally.
      console.warn('[DM ZeroCache] build check skipped:', err && err.message || err);
    } finally {
      checking = false;
    }
  }

  function markReady(meta) {
    ready = true;
    safeSet(localStorage, READY_KEY, JSON.stringify({
      t: now(), build: build || safeGet(localStorage, BUILD_KEY), page: currentPage(), meta: meta || ''
    }));
    hideOverlay();
  }

  function installSmartRefreshButton() {
    if (document.getElementById('dmzc-refresh')) return;
    const btn = document.createElement('button');
    btn.id = 'dmzc-refresh';
    btn.type = 'button';
    btn.textContent = '⚡ تازه‌سازی هوشمند';
    btn.title = 'فقط Cache دیلی مارکت تازه می‌شود؛ ورود شما حفظ می‌شود.';
    btn.style.cssText = [
      'position:fixed','left:14px','bottom:14px','z-index:99990','border:1px solid rgba(17,24,39,.10)',
      'border-radius:999px','padding:9px 13px','background:rgba(255,255,255,.94)','color:#111827',
      'box-shadow:0 8px 26px rgba(15,23,42,.13)','font-family:inherit','font-size:11px','font-weight:800','cursor:pointer'
    ].join(';');
    btn.onclick = () => repair('manual-smart-refresh', build || safeGet(localStorage, BUILD_KEY), true);
    (document.body || document.documentElement).appendChild(btn);
  }

  // Self-heal only for obvious static frontend loading failures, never for API timeouts.
  window.addEventListener('error', event => {
    if (ready || repairing) return;
    const src = String(event && event.filename || '');
    const msg = String(event && event.message || '');
    const staticFailure = /\.js(?:\?|$)/i.test(src) || /DMAuth|DMLoading|DMInstant|is not defined/i.test(msg);
    if (!staticFailure) return;
    setTimeout(() => repair('static-js-failure', build || safeGet(localStorage, BUILD_KEY), false), 250);
  }, true);

  window.DMZeroCache = {
    version: 'ZC-PILOT-01',
    get build() { return build || safeGet(localStorage, BUILD_KEY); },
    checkBuild,
    markReady,
    smartRefresh: () => repair('manual-smart-refresh', build || safeGet(localStorage, BUILD_KEY), true),
    installSmartRefreshButton,
    status: () => ({
      version: 'ZC-PILOT-01',
      build: build || safeGet(localStorage, BUILD_KEY),
      ready,
      page: currentPage(),
      lastRepair: safeGet(localStorage, REPAIR_KEY),
      lastReady: safeGet(localStorage, READY_KEY)
    })
  };

  // Start immediately but never block the application for network slowness.
  checkBuild();
})();
