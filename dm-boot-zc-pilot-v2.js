(() => {
  'use strict';

  const ROOT_PATH = '/checklist/';
  const BUILD_URL = 'build-zc-pilot-v2.json';
  const BUILD_KEY = 'dmzc2:build';
  const MIGRATED_KEY = 'dmzc2:migrated';
  const LAST_REFRESH_KEY = 'dmzc2:lastRefresh';
  const FETCH_TIMEOUT_MS = 3500;

  let build = '';
  let busy = false;

  function now(){ return Date.now(); }
  function safeGet(s,k){ try{return s.getItem(k)||'';}catch(_){return '';} }
  function safeSet(s,k,v){ try{s.setItem(k,String(v));}catch(_){} }

  function isOurUrl(url){
    try { return new URL(url, location.href).pathname.indexOf(ROOT_PATH) === 0; }
    catch (_) { return false; }
  }

  function clearSessionCaches(){
    const prefixes=['dmInstant:','dmCache:','dmBootstrap:','dmDisplay:','dmPrefetch:'];
    let removed=0;
    try{
      const keys=[];
      for(let i=0;i<sessionStorage.length;i++){
        const k=sessionStorage.key(i);
        if(k && prefixes.some(p=>k.indexOf(p)===0)) keys.push(k);
      }
      keys.forEach(k=>{ sessionStorage.removeItem(k); removed++; });
    }catch(_){}
    return removed;
  }

  async function unregisterWorkers(){
    if(!('serviceWorker' in navigator)) return 0;
    let removed=0;
    try{
      const regs=await navigator.serviceWorker.getRegistrations();
      for(const reg of regs){
        try{
          const p=new URL(reg.scope).pathname;
          if(p.indexOf(ROOT_PATH)!==0) continue;
          if(await reg.unregister()) removed++;
        }catch(_){}
      }
    }catch(_){}
    return removed;
  }

  async function clearCacheStorage(){
    if(!('caches' in window)) return 0;
    let removed=0;
    try{
      const names=await caches.keys();
      for(const name of names){
        try{
          const cache=await caches.open(name);
          const reqs=await cache.keys();
          for(const req of reqs){
            if(!isOurUrl(req.url)) continue;
            if(await cache.delete(req)) removed++;
          }
        }catch(_){}
      }
    }catch(_){}
    return removed;
  }

  async function fetchBuild(){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),FETCH_TIMEOUT_MS);
    try{
      const res=await fetch(BUILD_URL+'?_='+now(),{
        cache:'no-store', credentials:'same-origin', signal:controller.signal
      });
      if(!res.ok) throw new Error('BUILD_HTTP_'+res.status);
      const data=await res.json();
      return String(data&&data.build||'').trim();
    } finally { clearTimeout(timer); }
  }

  async function cleanDailyMarket(){
    clearSessionCaches();
    await Promise.all([unregisterWorkers(),clearCacheStorage()]);
  }

  async function prepareForApp(){
    if(busy) return build || safeGet(localStorage,BUILD_KEY);
    busy=true;
    try{
      let remote='';
      try{ remote=await fetchBuild(); }catch(e){ console.warn('[DMZC2] build check skipped',e&&e.message||e); }
      const previous=safeGet(localStorage,BUILD_KEY);
      const migrated=safeGet(localStorage,MIGRATED_KEY)==='1';
      const target=remote||previous||'2026.12.16-ZC-PILOT-02';
      build=target;

      if(!migrated || (remote && previous && remote!==previous)){
        await cleanDailyMarket();
        safeSet(localStorage,MIGRATED_KEY,'1');
      }
      safeSet(localStorage,BUILD_KEY,target);
      return target;
    } finally { busy=false; }
  }

  async function smartRefresh(){
    if(busy) return;
    busy=true;
    try{
      let remote='';
      try{ remote=await fetchBuild(); }catch(_){}
      const target=remote||safeGet(localStorage,BUILD_KEY)||'2026.12.16-ZC-PILOT-02';
      await cleanDailyMarket();
      safeSet(localStorage,BUILD_KEY,target);
      safeSet(localStorage,MIGRATED_KEY,'1');
      safeSet(localStorage,LAST_REFRESH_KEY,now());
      const u=new URL(location.href);
      u.searchParams.set('dmv',target);
      u.searchParams.set('dmr',String(now()));
      location.replace(u.pathname+'?'+u.searchParams.toString()+u.hash);
    } finally { busy=false; }
  }

  function versioned(url){
    const b=new URLSearchParams(location.search).get('dmv') || safeGet(localStorage,BUILD_KEY) || '2026.12.16-ZC-PILOT-02';
    const sep=String(url).includes('?')?'&':'?';
    return String(url)+sep+'v='+encodeURIComponent(b);
  }

  function installSmartRefreshButton(){
    if(document.getElementById('dmzc2-refresh')) return;
    const btn=document.createElement('button');
    btn.id='dmzc2-refresh';
    btn.type='button';
    btn.textContent='⚡ تازه‌سازی هوشمند';
    btn.title='نسخه دیلی مارکت تازه می‌شود؛ ورود شما حفظ می‌شود.';
    btn.style.cssText=[
      'position:fixed','left:14px','bottom:14px','z-index:99990',
      'border:1px solid rgba(17,24,39,.10)','border-radius:999px','padding:9px 13px',
      'background:rgba(255,255,255,.95)','color:#111827','box-shadow:0 8px 26px rgba(15,23,42,.13)',
      'font-family:inherit','font-size:11px','font-weight:800','cursor:pointer'
    ].join(';');
    btn.onclick=smartRefresh;
    (document.body||document.documentElement).appendChild(btn);
  }

  function markReady(meta){
    try{
      sessionStorage.setItem('dmzc2:lastReady',JSON.stringify({t:now(),build:safeGet(localStorage,BUILD_KEY),meta:meta||''}));
    }catch(_){}
  }

  window.DMZeroCacheV2={
    version:'ZC-PILOT-02',
    prepareForApp,
    smartRefresh,
    versioned,
    installSmartRefreshButton,
    markReady,
    status:()=>({
      version:'ZC-PILOT-02',
      build:safeGet(localStorage,BUILD_KEY),
      migrated:safeGet(localStorage,MIGRATED_KEY),
      lastRefresh:safeGet(localStorage,LAST_REFRESH_KEY)
    })
  };
})();
