const C='masir-v2';
const FILES=['./','index.html','style.css','app.js','manifest.webmanifest','icon.svg','icon-180.png','icon-512.png','fonts/v400.woff2','fonts/v500.woff2','fonts/v700.woff2','fonts/v800.woff2','fonts/vl400.woff2','fonts/vl500.woff2','fonts/vl700.woff2','fonts/vl800.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(FILES)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(u.origin!==location.origin||e.request.method!=='GET')return;
  e.respondWith(caches.open(C).then(async c=>{const hit=await c.match(e.request,{ignoreSearch:true});
    const net=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(()=>hit);
    return hit||net}))});
