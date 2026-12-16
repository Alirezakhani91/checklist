(() => {
  'use strict';
  const KEY='dmPassport:prod:v1';
  const TTL_MS=10*60*1000;

  function parseDateMs(v){
    const n=Date.parse(String(v||''));
    return Number.isFinite(n)?n:0;
  }
  function user(){
    try{return window.DMAuth?.getUser?.()||null;}catch(_){return null;}
  }
  function read(expectedRole){
    try{
      const raw=localStorage.getItem(KEY);
      if(!raw)return null;
      const x=JSON.parse(raw);
      const u=user();
      if(!x||!x.userId||!u||String(u.userId)!==String(x.userId))return null;
      if(expectedRole&&String(u.role)!==String(expectedRole))return null;
      const now=Date.now();
      if(now-Number(x.validatedAt||0)>TTL_MS)return null;
      const exp=parseDateMs(x.expiresAt);
      if(exp&&exp<=now+30000)return null;
      return x;
    }catch(_){return null;}
  }
  function mark(data){
    try{
      const u=data?.user||user();
      if(!u?.userId)return false;
      const expiresAt=data?.expiresAt||'';
      localStorage.setItem(KEY,JSON.stringify({
        v:4,
        userId:String(u.userId),
        role:String(u.role||''),
        validatedAt:Date.now(),
        expiresAt:String(expiresAt||'')
      }));
      return true;
    }catch(_){return false;}
  }
  function clear(){try{localStorage.removeItem(KEY);}catch(_){}}
  window.DMPassportV4={read,mark,clear,ttlMs:TTL_MS};
})();