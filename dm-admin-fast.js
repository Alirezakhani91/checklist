(() => {
  'use strict';

  const VERSION='ADMIN-OVERVIEW-PROD-01';
  const PREFIX='dmSnapshot:prod:v1:adminOverview:';
  const MAX_AGE_MS=8*60*60*1000;

  function user(){
    try{return window.DMAuth?.getUser?.()||null;}
    catch(_){return null;}
  }

  function key(userId){
    return PREFIX+String(userId||user()?.userId||'anon');
  }

  function safeOverview(data){
    if(!data?.success)return null;
    return {
      success:true,
      version:data.version||'',
      serverTime:data.serverTime||'',
      summary:data.summary||{},
      operations:data.operations||{},
      sessions:data.sessions||{},
      database:data.database||{}
    };
  }

  function read(userId){
    const u=user();
    userId=String(userId||u?.userId||'');
    if(!userId)return null;

    try{
      const raw=localStorage.getItem(key(userId));
      if(!raw)return null;
      const x=JSON.parse(raw);
      if(!x||x.v!==VERSION||!x.data?.success){
        localStorage.removeItem(key(userId));
        return null;
      }
      const ageMs=Date.now()-Number(x.t||0);
      if(!Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_AGE_MS){
        localStorage.removeItem(key(userId));
        return null;
      }
      return {data:x.data,ageMs,dirty:!!x.dirty};
    }catch(_){return null;}
  }

  function write(data,userId){
    const safe=safeOverview(data);
    if(!safe)return false;

    const u=user();
    userId=String(userId||u?.userId||'');
    if(!userId)return false;

    try{
      localStorage.setItem(key(userId),JSON.stringify({
        v:VERSION,t:Date.now(),dirty:false,data:safe
      }));
      pruneOtherUsers(userId);
      return true;
    }catch(_){return false;}
  }

  function markDirty(userId){
    userId=String(userId||user()?.userId||'');
    if(!userId)return;
    try{
      const raw=localStorage.getItem(key(userId));
      if(!raw)return;
      const x=JSON.parse(raw);
      if(!x?.data)return;
      x.dirty=true;
      x.dirtyAt=Date.now();
      localStorage.setItem(key(userId),JSON.stringify(x));
    }catch(_){}
  }

  function pruneOtherUsers(currentUid){
    try{
      const kill=[];
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(k&&k.startsWith(PREFIX)&&k!==key(currentUid))kill.push(k);
      }
      kill.forEach(k=>localStorage.removeItem(k));
    }catch(_){}
  }

  function status(text,fresh=false){
    let el=document.getElementById('dm-admin-fast-status');
    if(!el){
      el=document.createElement('div');
      el.id='dm-admin-fast-status';
      el.style.cssText=[
        'position:fixed','left:18px','bottom:18px','z-index:9999',
        'padding:8px 11px','border-radius:999px','font-family:inherit',
        'font-size:10px','font-weight:800','box-shadow:0 8px 24px rgba(15,23,42,.12)',
        'transition:opacity .2s ease,transform .2s ease','pointer-events:none',
        'opacity:0','transform:translateY(6px)'
      ].join(';');
      (document.body||document.documentElement).appendChild(el);
    }
    el.textContent=String(text||'');
    el.style.background=fresh?'rgba(236,253,245,.97)':'rgba(255,255,255,.97)';
    el.style.color=fresh?'#047857':'#334155';
    el.style.opacity='1';
    el.style.transform='translateY(0)';
    clearTimeout(status._t);
    status._t=setTimeout(()=>{
      el.style.opacity='0';
      el.style.transform='translateY(6px)';
    },fresh?1200:2500);
  }

  window.DMAdminFast={read,write,markDirty,status,safeOverview};
})();