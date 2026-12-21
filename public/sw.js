const CACHE='lifecycle-v0.5.5';
const ASSETS=['./','./style.css?v=0.5.5','./app.mjs?v=0.5.5','./login.mjs?v=0.5.5','./admin.mjs?v=0.5.5','./shortcut-ui.mjs?v=0.5.5','./cycles.mjs?v=0.5.5','./cloud-ui.mjs?v=0.5.5','./manifest.webmanifest','./brand-logo.png','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(a=>new Request(new URL(a,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lifecycle-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/api/')||u.pathname.startsWith('/auth/')||u.pathname.endsWith('/healthz'))return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>caches.match('./')));return;}
 if(ASSETS.some(a=>new URL(a,self.registration.scope).href===u.href)){e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request)));}
});
self.addEventListener('push',e=>{
 let d={};try{d=e.data?.json()||{};}catch{}
 e.waitUntil(self.registration.showNotification(d.title||'LifeCycle 提醒',{body:d.body||'請查看今日任務。',icon:'./icon-192.png',tag:d.tag||'lifecycle',data:{url:self.registration.scope}}));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const c=list.find(c=>c.url.startsWith(self.registration.scope));return c?c.focus():clients.openWindow(self.registration.scope);}));});
