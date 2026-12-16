(() => {
  'use strict';

  const VERSION = 'REGIONAL-SNAPSHOT-PROD-01';
  const PREFIX = 'dmSnapshot:prod:v1:regional:';
  const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

  const WRITE_ACTIONS = new Set([
    'saveWeekRoutes','areaHeadSaveWeekRoutes','areaHeadSaveWeekRoutesV54',
    'setRoutePlanningMode','setAreaHeadDayStatus','setAreaHeadLeave',
    'reportCannotVisit','regionalResolveCannotVisit',
    'decideLocationApproval','decideLocationCorrection',
    'regionalChecklistQuestionUpsert','regionalChecklistQuestionSetActive'
  ]);

  function uid(){
    try{return String(window.DMAuth?.getUser?.()?.userId||'');}
    catch(_){return '';}
  }

  function key(userId){return PREFIX + String(userId || uid() || 'anon');}

  function clone(v){
    try{return JSON.parse(JSON.stringify(v));}
    catch(_){return v;}
  }

  function read(userId, weekStartIso){
    userId=String(userId||uid()||'');
    if(!userId)return null;

    try{
      const raw=localStorage.getItem(key(userId));
      if(!raw)return null;
      const x=JSON.parse(raw);
      if(!x||x.v!==VERSION||!x.data?.success){
        localStorage.removeItem(key(userId));
        return null;
      }
      if(String(x.weekStartIso||'')!==String(weekStartIso||''))return null;

      const ageMs=Date.now()-Number(x.t||0);
      if(!Number.isFinite(ageMs)||ageMs<0||ageMs>MAX_AGE_MS){
        localStorage.removeItem(key(userId));
        return null;
      }

      return {
        data:x.data,
        ageMs,
        savedAt:Number(x.t||0),
        dirty:!!x.dirty
      };
    }catch(_){return null;}
  }

  function write(data, userId, weekStartIso){
    if(!data?.success)return false;
    userId=String(userId||data?.manager?.userId||uid()||'');
    if(!userId)return false;

    const week=String(weekStartIso||data?.week?.startIso||'');
    if(!week)return false;

    try{
      const payload={
        v:VERSION,
        t:Date.now(),
        weekStartIso:week,
        dirty:false,
        data:clone(data)
      };
      localStorage.setItem(key(userId),JSON.stringify(payload));
      pruneOtherUsers(userId);
      return true;
    }catch(e){
      console.warn('[RegionalSnapshot] write failed',e);
      return false;
    }
  }

  function markDirty(userId){
    userId=String(userId||uid()||'');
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

  function clear(){
    try{
      const userId=uid();
      if(userId)localStorage.removeItem(key(userId));
    }catch(_){}
  }

  function installWriteInvalidation(){
    if(!window.DMAuth||typeof DMAuth.apiPost!=='function'||DMAuth.apiPost.__dmRegionalSnapshotProd1)return false;
    const original=DMAuth.apiPost.bind(DMAuth);
    const wrapped=async function(action,params,timeoutMs){
      const res=await original(action,params,timeoutMs);
      if(res&&res.success!==false&&WRITE_ACTIONS.has(String(action||'')))markDirty();
      return res;
    };
    wrapped.__dmRegionalSnapshotProd1=true;
    DMAuth.apiPost=wrapped;
    return true;
  }

  function status(text,fresh=false){
    let el=document.getElementById('dm-regional-snapshot-status');
    if(!el){
      el=document.createElement('div');
      el.id='dm-regional-snapshot-status';
      el.style.cssText=[
        'position:fixed','left:16px','bottom:18px','z-index:99989',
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
    },fresh?1200:2400);
  }

  window.DMRegionalSnapshot={
    version:VERSION,
    read,write,markDirty,clear,installWriteInvalidation,status
  };
})();