const panel=document.getElementById('login-panel'),message=document.getElementById('login-message');
const btn=document.getElementById('google-signin');
async function status(){const r=await fetch('./api/auth/status',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('auth unavailable');return r.json();}
try{
 const a=await status();
 if(a.mode==='legacy'||a.authenticated){
  if(a.mode==='google')document.body.classList.add('google-mode');
  await import('./app.mjs');
  document.body.classList.remove('locked');panel.hidden=true;
  if(a.mode==='google'){
   document.getElementById('account-email').textContent=a.email;
   document.getElementById('account-logout').onclick=async()=>{try{const r=await fetch('./api/auth/logout',{method:'POST',credentials:'same-origin'});if(!r.ok)throw Error();location.replace('/');}catch{alert('登出失敗，請稍後重試。');}};
   document.addEventListener('visibilitychange',async()=>{if(document.visibilityState==='visible'){try{const s=await status();if(!s.authenticated)location.replace('/');}catch{}}});
  }
 }else{
  message.textContent=!a.ready?'登入設定尚未完成，請聯絡管理者。':new URLSearchParams(location.search).has('login')?'登入未完成，請確認使用授權的 Google 帳號後重試。':'請使用已授權的 Google 帳號登入。';
  btn.hidden=!a.ready;document.getElementById('login-retry').hidden=false;
 }
}catch{message.textContent='無法連接登入服務，請確認網路後重試。';document.getElementById('login-retry').hidden=false;}
document.getElementById('login-retry').onclick=()=>location.reload();
