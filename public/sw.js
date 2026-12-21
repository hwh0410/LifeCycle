const CACHE='lifecycle-v0.7.2';
const ASSETS=['./','./style.css?v=0.7.2','./app.mjs?v=0.7.2','./login.mjs?v=0.7.2','./admin.mjs?v=0.7.2','./shortcut-ui.mjs?v=0.7.2','./cycles.mjs?v=0.7.2','./cloud-ui.mjs?v=0.7.2','./network.mjs?v=0.7.2','./manifest.webmanifest','./brand-logo.png','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(a=>new Request(new URL(a,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('lifecycle-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// Use the versioned, already installed app shell before touching the backend.
// Only shell routes and exact static assets are intercepted; auth/API never are.
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||u.origin!==scope.origin)return;
 const shell=[new URL('./',scope).pathname,new URL('./index.html',scope).pathname].includes(u.pathname);
 const asset=ASSETS.some(a=>new URL(a,scope).href===u.href);
 if(e.request.mode==='navigate'&&shell){
  e.respondWith(caches.open(CACHE).then(async c=>(await c.match(new URL('./',scope)))||fetch(e.request)));
 }else if(asset){
  e.respondWith(caches.open(CACHE).then(async c=>(await c.match(e.request))||fetch(e.request)));
 }
});
self.addEventListener('push',e=>{
 let d={};try{d=e.data?.json()||{};}catch{}
 e.waitUntil(self.registration.showNotification(d.title||'LifeCycle 提醒',{body:d.body||'請查看今日任務。',icon:'./icon-192.png',tag:d.tag||'lifecycle',data:{url:self.registration.scope}}));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const c=list.find(c=>c.url.startsWith(self.registration.scope));return c?c.focus():clients.openWindow(self.registration.scope);}));});
