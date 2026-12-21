const panel=document.getElementById('login-panel'),message=document.getElementById('login-message');
const btn=document.getElementById('google-signin');
const shell=[document.querySelector('main'),document.querySelector('nav')];
// Register even on the login page so browser and installed PWA update independently.
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
async function status(){const r=await fetch('./api/auth/status',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('auth unavailable');return r.json();}
try{
 const a=await status();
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
   await import('./shortcut-ui.mjs?v=0.5.4').catch(()=>{});
   if(a.admin){document.getElementById('admin-nav').hidden=false;await import('./admin.mjs?v=0.5.4');}
  }
  await import('./app.mjs?v=0.5.4');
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
}catch{message.textContent='無法連接登入服務，請確認網路後重試。';document.getElementById('login-retry').hidden=false;}
document.getElementById('login-retry').onclick=()=>location.reload();
