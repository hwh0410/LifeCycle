import {readJSON} from './network.mjs?v=0.7.1';
const panel=document.getElementById('login-panel'),message=document.getElementById('login-message');
const btn=document.getElementById('google-signin');
const shell=[document.querySelector('main'),document.querySelector('nav')];
const progress=document.getElementById('startup-progress'),retry=document.getElementById('login-retry');
let checking=true;
// Register even on the login page so browser and installed PWA update independently.
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
const startupRetry=()=>{message.textContent=navigator.onLine===false?'目前離線，恢復網路後將重新檢查。':'正在喚醒後端服務，請稍候…';};
async function status(startup=false){
 const a=await readJSON('./api/auth/status',{attempts:startup?3:1,timeout:30000,onRetry:startupRetry});
 if(!['legacy','google'].includes(a.mode)||typeof a.authenticated!=='boolean')throw Error('auth unavailable');
 return a;
}
try{
 message.textContent=navigator.onLine===false?'目前離線，正在檢查連線…':'正在啟動後端服務…';
 const health=await readJSON('./healthz',{attempts:3,timeout:30000,onRetry:startupRetry});
 if(health.ok!==true)throw Error('health unavailable');
 message.textContent='已連線，正在確認登入狀態…';
 const a=await status(true);
 if(a.mode==='legacy'||a.authenticated){
  if(a.mode==='google')document.body.classList.add('google-mode');
  if(a.multi){
   document.documentElement.dataset.account=a.accountId;
   // Only the verified owner may migrate old single-user local data. Do not overwrite existing scoped copies.
   if(a.accountId==='owner'){
    for(const key of ['lifecycle-v01','lifecycle-cloud-meta-v02','lifecycle-local-backup-v02']){
     try{const scoped=key+':owner',old=localStorage.getItem(key);if(localStorage.getItem(scoped)===null&&old!==null)localStorage.setItem(scoped,old);}catch{}
    }
   }
   await import('./shortcut-ui.mjs?v=0.7.1').catch(()=>{});
   if(a.admin){document.getElementById('admin-nav').hidden=false;await import('./admin.mjs?v=0.7.1');}
  }
  await import('./app.mjs?v=0.7.1');
  panel.hidden=true;
  for(const item of shell){item.hidden=false;item.inert=false;}
  document.body.classList.remove('locked');
  if(a.mode==='google'){
   document.getElementById('account-email').textContent=a.email;
   document.getElementById('account-logout').onclick=async()=>{try{
    let endpoint='';
    if(a.multi){
     if(!confirm('登出會停用本裝置的每日提醒，重新登入後可再啟用。其他裝置與雲端資料不受影響。'))return;
     const reg=await navigator.serviceWorker?.getRegistration();
     endpoint=(await reg?.pushManager?.getSubscription())?.endpoint||'';
    }
    const r=await fetch('./api/auth/logout',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json',...(a.multi?{'X-LifeCycle-Account':a.accountId}:{})},body:JSON.stringify({endpoint})});
    if(!r.ok)throw Error();location.replace('/');
   }catch{alert('登出失敗，請稍後重試。');}};
   document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'){try{const s=await status();if(!s.authenticated||s.accountId!==a.accountId)location.replace('/');}catch{}}});
  }
 }else{
  message.textContent=!a.ready?'登入設定尚未完成，請聯絡管理者。':new URLSearchParams(location.search).has('login')?'登入未完成，請確認使用授權的 Google 帳號後重試。':'請使用已授權的 Google 帳號登入。';
  btn.hidden=!a.ready;document.getElementById('login-retry').hidden=false;
 }
}catch{message.textContent=navigator.onLine===false?'目前離線。為保護帳號資料，恢復連線並驗證身分後才能開啟待辦。':'後端尚未能完成連線。既有本機資料仍保留，請稍後重新檢查。';retry.hidden=false;}finally{progress.hidden=true;checking=false;}
window.addEventListener('online',()=>{if(!checking&&!panel.hidden&&!retry.hidden&&btn.hidden)location.reload();});
document.getElementById('login-retry').onclick=()=>location.reload();
