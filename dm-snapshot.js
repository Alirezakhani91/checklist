(() => {
  'use strict';

  const VERSION = 'SNAPSHOT-PROD-01';
  const PREFIX = 'dmSnapshot:prod:v1:areahead:';
  const MAX_AGE_MS = 42 * 60 * 60 * 1000;

  const WRITE_ACTIONS = new Set([
    'saveWeekRoutes','setRoutePlanningMode','setAreaHeadDayStatus','setAreaHeadLeave',
    'areaHeadSaveWeekRoutes','areaHeadSaveWeekRoutesV54',
    'reportCannotVisit','regionalResolveCannotVisit',
    'startVisit','confirmSoftPresence','requestLocationApproval',
    'requestStoreLocationCorrection','cancelPendingLocationCorrection',
    'cancelPendingApproval','cancelVisitStart',
    'decideLocationApproval','decideLocationCorrection',
    'saveChecklistDraft','completeChecklist','createMaintenanceRequest'
  ]);

  function tehranDay(){
    try{
      const parts = new Intl.DateTimeFormat('en-CA',{
        timeZone:'Asia/Tehran', year:'numeric', month:'2-digit', day:'2-digit'
      }).formatToParts(new Date());
      const m = {};
      parts.forEach(p => { if(p.type!=='literal') m[p.type]=p.value; });
      return `${m.year}-${m.month}-${m.day}`;
    }catch(_){
      const d=new Date();
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }
  }

  function userId(){
    try{
      const u = window.DMAuth && DMAuth.getUser ? DMAuth.getUser() : null;
      return String(u?.userId || '');
    }catch(_){ return ''; }
  }

  function key(uid){ return PREFIX + String(uid || userId() || 'anon'); }

  function read(uid){
    uid = String(uid || userId() || '');
    if(!uid) return null;
    try{
      const raw=localStorage.getItem(key(uid));
      if(!raw) return null;
      const x=JSON.parse(raw);
      if(!x || x.v!==VERSION || !x.data || x.data.success!==true){
        localStorage.removeItem(key(uid)); return null;
      }
      const age=Date.now()-Number(x.t||0);
      if(!Number.isFinite(age) || age<0 || age>MAX_AGE_MS){
        localStorage.removeItem(key(uid)); return null;
      }
      const currentDay=tehranDay();
      const snapshotDay=String(x.day||'');
      const crossDay=snapshotDay!==currentDay;
      // IMPORTANT:
      // Do not delete yesterday's last-known-good snapshot at the day boundary.
      // It may be used only as a read-only first paint while today's truth is fetched.
      return {
        data:x.data,
        ageMs:age,
        savedAt:Number(x.t||0),
        dirty:!!x.dirty,
        crossDay:crossDay,
        snapshotDay:snapshotDay,
        currentDay:currentDay
      };
    }catch(_){ return null; }
  }

  function write(data, uid){
    if(!data || data.success!==true) return false;
    uid=String(uid || data?.user?.userId || userId() || '');
    if(!uid) return false;
    try{
      // Keep exactly one snapshot per Area Head.
      const payload={v:VERSION,t:Date.now(),day:String(data.serverDateIso||tehranDay()),dirty:false,data};
      localStorage.setItem(key(uid),JSON.stringify(payload));
      pruneOtherUsers(uid);
      return true;
    }catch(e){
      console.warn('[DMSnapshot] write failed',e);
      return false;
    }
  }

  function pruneOtherUsers(currentUid){
    try{
      const keys=[];
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(k && k.startsWith(PREFIX) && k!==key(currentUid)) keys.push(k);
      }
      keys.forEach(k=>localStorage.removeItem(k));
    }catch(_){}
  }

  function invalidate(uid){
    uid=String(uid || userId() || '');
    if(!uid) return;
    try{
      const raw=localStorage.getItem(key(uid));
      if(!raw)return;
      const x=JSON.parse(raw);
      if(!x||!x.data)return;
      x.dirty=true;
      x.dirtyAt=Date.now();
      localStorage.setItem(key(uid),JSON.stringify(x));
    }catch(_){}
  }

  function clearAll(){
    try{
      const keys=[];
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(k && k.startsWith(PREFIX)) keys.push(k);
      }
      keys.forEach(k=>localStorage.removeItem(k));
    }catch(_){}
  }

  function installWriteInvalidation(){
    if(!window.DMAuth || typeof DMAuth.apiPost!=='function' || DMAuth.apiPost.__dmSnapshotProd1) return false;
    const original=DMAuth.apiPost.bind(DMAuth);
    const wrapped=async function(action,params,timeoutMs){
      const result=await original(action,params,timeoutMs);
      if(result && result.success!==false && WRITE_ACTIONS.has(String(action||''))){
        invalidate();
      }
      return result;
    };
    wrapped.__dmSnapshotProd1=true;
    DMAuth.apiPost=wrapped;
    return true;
  }

  function status(text, good){
    let el=document.getElementById('dm-snapshot-prod-status');
    if(!el){
      el=document.createElement('div');
      el.id='dm-snapshot-prod-status';
      el.style.cssText=[
        'position:fixed','left:16px','bottom:62px','z-index:99989',
        'padding:8px 11px','border-radius:999px','font-family:inherit',
        'font-size:10px','font-weight:800','box-shadow:0 8px 24px rgba(15,23,42,.12)',
        'transition:opacity .2s ease,transform .2s ease','pointer-events:none',
        'opacity:0','transform:translateY(6px)'
      ].join(';');
      (document.body||document.documentElement).appendChild(el);
    }
    el.textContent=text||'';
    el.style.background=good?'rgba(236,253,245,.96)':'rgba(255,255,255,.96)';
    el.style.color=good?'#047857':'#334155';
    el.style.opacity='1';
    el.style.transform='translateY(0)';
    clearTimeout(status._t);
    status._t=setTimeout(()=>{
      el.style.opacity='0';
      el.style.transform='translateY(6px)';
    }, good?1200:2600);
  }

  window.DMSnapshotV4={
    version:VERSION,
    read, write, invalidate, clearAll,
    installWriteInvalidation,
    status,
    day:tehranDay
  };
})();