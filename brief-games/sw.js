// Fresh from the internet when there is one, from this phone when there isn't.
const C="bg-92e4eb3ab3",F=["./","app.js?v=92e4eb3ab3","later.js?v=7defcc8097","fonts/archivo-latin-400-normal.woff2","fonts/archivo-latin-500-normal.woff2","fonts/archivo-latin-600-normal.woff2","fonts/gloock-latin-400-normal.woff2","fonts/newsreader-latin-400-normal.woff2","fonts/newsreader-latin-500-normal.woff2"];
addEventListener("install",e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:"reload"})))).then(()=>skipWaiting())));
addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("bg-")&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener("fetch",e=>{const r=e.request,u=new URL(r.url);if(r.method!=="GET"||u.origin!==location.origin)return;
  if(r.mode!=="navigate")return e.respondWith(caches.match(r).then(m=>m||fetch(r)));
  e.respondWith((async()=>{const slow=new Promise(z=>setTimeout(z,3500)),net=fetch(r,{cache:"no-cache"}).then(a=>a.ok?a:null).catch(()=>null);const a=await Promise.race([net,slow]);return a||(u.pathname===new URL(registration.scope).pathname?await caches.match("./"):Response.redirect(registration.scope))||(await net)||Response.error()})())});
