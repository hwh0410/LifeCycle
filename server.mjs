import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import webpush from 'web-push';
import {cloudConfigured,loadState,saveState,exclusive,publicState,replaceData,deviceId,sessionToken,verifySession,verifyScheduler,runReminder,OWNER_TAB} from './cloud.mjs';

import {googleConfig,cookieValue,loginCookie,stateCookie,cookie as authCookie,googleSession,startGoogle,finishGoogle} from './auth.mjs';
import {getUsers,saveUsers,claimUser,resolveUser,inviteUser,setUserActive,publicUser,runAllReminders} from './users.mjs';
import {issueShortcut,verifyShortcut,matchesShortcut,shortcutToday} from './shortcut.mjs';
const env=process.env;
const google=googleConfig(env);
const session=req=>googleSession(google,cookieValue(req,loginCookie));
const legacyCookie=req=>cookieValue(req,'lc_session');
const authorized=req=>google.enabled?Boolean(session(req)):verifySession(legacyCookie(req),env.TEST_ACCESS_TOKEN);
async function account(req,checkHeader=true){
 if(!authorized(req))return null;
 if(!google.multi)return {id:'legacy',tab:OWNER_TAB,role:'admin'};
 const actor=resolveUser(await getUsers(google.admin),session(req));
 return actor&&(!checkHeader||req.headers['x-lifecycle-account']===actor.id)?actor:null;
}
const sender=(sub,payload)=>webpush.sendNotification(sub,JSON.stringify(payload),{TTL:3600,urgency:'normal',timeout:10000});

const sameOrigin=req=>req.headers.origin==='https://'+req.headers.host||env.NODE_ENV==='test';
function redirect(res,url){res.writeHead(303,{'Location':url,'Cache-Control':'no-store'});res.end();}

const configured=Boolean(env.VAPID_PUBLIC_KEY&&env.VAPID_PRIVATE_KEY&&env.VAPID_SUBJECT&&env.TEST_ACCESS_TOKEN?.length>=24);
if(configured) webpush.setVapidDetails(env.VAPID_SUBJECT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY);
const files={'/':'index.html','/index.html':'index.html','/style.css':'style.css','/app.mjs':'app.mjs','/login.mjs':'login.mjs','/admin.mjs':'admin.mjs','/shortcut-ui.mjs':'shortcut-ui.mjs','/cycles.mjs':'cycles.mjs','/cloud-ui.mjs':'cloud-ui.mjs','/network.mjs':'network.mjs','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/brand-logo.png':'brand-logo.png','/icon-192.png':'icon-192.png','/icon-512.png':'icon-512.png','/apple-touch-icon.png':'apple-touch-icon.png'};
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',webmanifest:'application/manifest+json',png:'image/png'};
const hash=v=>createHash('sha256').update(v).digest();
const auth=v=>configured&&typeof v==='string'&&timingSafeEqual(hash(v),hash(env.TEST_ACCESS_TOKEN));
let windowStart=Date.now(), attempts=0, loginWindow=Date.now(), loginFailures=0;
function json(res,code,data){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req,max=10000){let result='';for await(const chunk of req){result+=chunk;if(Buffer.byteLength(result)>max)throw Error('size');}return JSON.parse(result);}
export function validSubscription(sub){
  try{
    const u=new URL(sub.endpoint);
    const host=u.hostname;
    const permitted=host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com';
    return u.protocol==='https:'&&(!u.port||u.port==='443')&&!u.username&&!u.password&&!u.hash&&permitted&&/^[\w-]{87}$/.test(sub.keys.p256dh)&&/^[\w-]{22}$/.test(sub.keys.auth);
  }catch{return false;}
}
// Public generic installer only: no account credentials or personalized payload.
const installerUrl='/api/shortcut/download';
const installerVersion='0.6.1'; // actual bundled signed installer, not app version
const installerSha256='5c0ea374e70a71570912f5bf9186b94cc8c56d85d6bc80628bd26e47f8a84718';
async function installerBytes(){
 try{
  const data=await readFile(new URL('./shortcuts/LifeCycle.shortcut',import.meta.url));
  return data.subarray(0,4).toString()==='AEA1'&&createHash('sha256').update(data).digest('hex')===installerSha256?data:null;
 }catch{return null;}
}
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&path==='/healthz')return json(res,200,{ok:true,version:'0.7.4',pushConfigured:configured,cloudConfigured:cloudConfigured(),googleLoginEnabled:google.enabled,googleLoginReady:google.ready,multiUserEnabled:google.multi});
  if(req.method==='GET'&&path==='/api/auth/status'){
   try{
    const user=session(req),actor=user&&google.multi?await exclusive(()=>account(req,false)):null;
    return json(res,200,{mode:google.enabled?'google':'legacy',multi:google.multi,ready:google.ready,authenticated:google.multi?!!actor:!!user,email:(google.multi?actor?.email:user?.email)||null,accountId:actor?.id||null,admin:actor?.role==='admin'});
   }catch{return json(res,503,{error:'無法確認登入狀態，請稍後重試'});}
  }
  if(req.method==='GET'&&path==='/auth/google/start'){
   if(!google.ready)return redirect(res,'/?login=configuration');
   const start=startGoogle(google);res.setHeader('Set-Cookie',authCookie(stateCookie,start.value,600));return redirect(res,start.url);
  }
  if(req.method==='GET'&&path==='/auth/google/callback'){
   res.setHeader('Set-Cookie',authCookie(stateCookie,'',0));
   try{const params=new URL(req.url,'https://lifecycle-pwa.onrender.com').searchParams;
    const value=await finishGoogle(google,cookieValue(req,stateCookie),params);
    if(google.multi){
     const profile=googleSession(google,value);
     const allowed=await exclusive(async()=>{const users=await getUsers(google.admin),claim=claimUser(users,profile);if(!claim)return false;if(claim.changed)await saveUsers(users);return true;});
     if(!allowed)return redirect(res,'/?login=denied');
    }
    res.setHeader('Set-Cookie',[authCookie(stateCookie,'',0),authCookie(loginCookie,value,2592000),'lc_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']);
    return redirect(res,'/');
   }catch{return redirect(res,'/?login=denied');}
  }
  if(req.method==='POST'&&path==='/api/auth/logout'){
   if(!sameOrigin(req))return json(res,403,{error:'來源驗證失敗'});
   try{
    if(google.multi&&session(req)){
     const d=await body(req);
     const result=await exclusive(async()=>{const actor=await account(req);if(!actor)return false;
      if(typeof d.endpoint==='string'&&d.endpoint){const state=await loadState(actor.tab);const id=deviceId(d.endpoint);if(state.subscriptions.some(x=>x.id===id)){state.subscriptions=state.subscriptions.filter(x=>x.id!==id);await saveState(state,actor.tab);}}
      return true;
     });if(!result)return json(res,401,{error:'帳號已變更或停用，請重新載入'});
    }
    res.setHeader('Set-Cookie',[authCookie(loginCookie,'',0),'lc_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0']);
    return json(res,200,{ok:true});
   }catch{return json(res,502,{error:'無法安全登出，請稍後再試'});}
  }
  if(path==='/api/admin/users'){
   if(!google.multi)return json(res,404,{error:'管理功能尚未開啟'});
   if(req.method!=='GET'&&!sameOrigin(req))return json(res,403,{error:'來源驗證失敗'});
   try{
    const d=req.method==='GET'?null:await body(req);
    return await exclusive(async()=>{
     const actor=await account(req);if(actor?.role!=='admin')return json(res,403,{error:'僅管理者可操作'});
     const users=await getUsers(google.admin);
     try{
      if(req.method==='POST'){inviteUser(users,d.email);await saveUsers(users);}
      else if(req.method==='PUT'){setUserActive(users,d.id,d.active);await saveUsers(users);}
      else if(req.method!=='GET')return json(res,405,{error:'Method not allowed'});
     }catch(e){return json(res,400,{error:e.message?.startsWith('Google')?'資料儲存失敗，請重新整理確認':e.message});}
     return json(res,200,{users:users.map(publicUser)});
    });
   }catch{return json(res,502,{error:'無法讀取使用者清單'});}
  }
  if(req.method==='GET'&&path==='/api/shortcut/installer'){
   const data=await installerBytes();
   return json(res,200,{ready:!!data,url:data?installerUrl:null,size:data?.length||0,sha256:data?installerSha256:null,version:data?installerVersion:null});
  }
  if(path===installerUrl&&['GET','HEAD'].includes(req.method)){
   const data=await installerBytes();
   if(!data)return json(res,503,{error:'共用捷徑安裝套件暫時無法下載'});
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="LifeCycle.shortcut"','Content-Length':data.length,'Cache-Control':'no-store'});
   return res.end(req.method==='HEAD'?undefined:data);
  }
  if(path==='/api/shortcut/key'||path==='/api/shortcut/today'||path==='/api/shortcut/today-compact'){
   if(!google.multi||!google.ready||!cloudConfigured())return json(res,503,{ok:false,status:'unavailable',error:'捷徑服務尚未設定'});
   try{
    if(path==='/api/shortcut/today'||path==='/api/shortcut/today-compact'){
     if(req.method!=='GET')return json(res,405,{error:'僅允許讀取'});
     const header=req.headers.authorization||'';
     const claim=verifyShortcut(header.startsWith('Bearer ')?header.slice(7):'',google.secret);
     if(!claim)return json(res,401,{error:'捷徑金鑰無效或已到期'});
     return await exclusive(async()=>{
      const actor=(await getUsers(google.admin)).find(u=>u.id===claim.id&&u.active&&u.sub);
      if(!actor)return json(res,401,{error:'捷徑帳號無效'});
      const state=await loadState(actor.tab);
      if(!matchesShortcut(state.shortcut,claim))return json(res,401,{error:'捷徑金鑰已撤銷'});
      return json(res,200,shortcutToday(state));
     });
    }
    if(!['GET','POST','DELETE'].includes(req.method))return json(res,405,{error:'Method not allowed'});
    if(req.method!=='GET'&&!sameOrigin(req))return json(res,403,{error:'來源驗證失敗'});
    return await exclusive(async()=>{
     const actor=await account(req);if(!actor)return json(res,401,{error:'請重新登入'});
     const state=await loadState(actor.tab);
     if(req.method==='POST'){
      const {token,record}=issueShortcut(actor.id,google.secret);
      state.shortcut=record;await saveState(state,actor.tab);
      return json(res,200,{token,expires:record.expires});
     }
     if(req.method==='DELETE'){state.shortcut=null;await saveState(state,actor.tab);}
     return json(res,200,{active:!!state.shortcut&&state.shortcut.expires>Date.now(),expires:state.shortcut?.expires||null});
    });
   }catch{if(path==='/api/shortcut/today'||path==='/api/shortcut/today-compact'){res.setHeader('Retry-After','5');return json(res,503,{ok:false,status:'unavailable',error:'捷徑服務暫時無法連線，保留上次提醒，請稍後重試'});}return json(res,502,{error:'捷徑服務暫時無法連線，請稍後重試'});}
  }
  if(req.method==='GET'&&path==='/api/push/config'){
   try{if(google.enabled&&!await exclusive(()=>account(req)))return json(res,401,{error:'請先使用 Google 帳號登入'});}
   catch{return json(res,503,{error:'無法確認帳號'});}
   return json(res,200,{configured,cloudConfigured:cloudConfigured(),publicKey:configured?env.VAPID_PUBLIC_KEY:null});
  }
  if(path.startsWith('/api/cloud/')||path==='/api/scheduler/run'){
    try{
     if(!cloudConfigured())return json(res,503,{error:'雲端尚未設定：請設定 Google Sheets 服務帳戶。'});
     if(path==='/api/scheduler/run'&&req.method==='POST'){
      if(!await verifyScheduler((req.headers.authorization||'').replace(/^Bearer /,'')))return json(res,401,{error:'未授權排程執行'});
      const d=await body(req);
      if(google.multi&&!google.ready)return json(res,503,{error:'多使用者設定尚未完整'});
      const result=await exclusive(async()=>google.multi?runAllReminders(await getUsers(google.admin),{dryRun:d.dryRun===true,send:sender}):runReminder({dryRun:d.dryRun===true,send:sender}));
      return json(res,200,result);
     }
     if(req.method!=='GET'&&!sameOrigin(req))return json(res,403,{error:'來源驗證失敗'});
     if(path==='/api/cloud/connect'&&req.method==='POST'){
      if(google.enabled)return json(res,403,{error:'個人通行碼登入已停用，請使用 Google 帳號'});
      if(Date.now()-loginWindow>=60000){loginWindow=Date.now();loginFailures=0;}
      if(loginFailures>=10)return json(res,429,{error:'登入嘗試過多，請稍後再試'});
      if(!auth((req.headers.authorization||'').replace(/^Bearer /,''))){loginFailures++;return json(res,401,{error:'通行碼不正確'});}
      const state=await exclusive(loadState);
      res.setHeader('Set-Cookie','lc_session='+sessionToken(env.TEST_ACCESS_TOKEN)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000');
      return json(res,200,publicState(state));
     }
     if(path==='/api/cloud/disconnect'&&req.method==='POST'){if(google.enabled)return json(res,403,{error:'請使用帳號登出'});if(!authorized(req))return json(res,401,{error:'請先連接雲端'});res.setHeader('Set-Cookie','lc_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');return json(res,200,{ok:true});}
     const d=req.method==='GET'?null:await body(req,path==='/api/cloud/state'?2000000:10000);
     return await exclusive(async()=>{
      const actor=await account(req);if(!actor)return json(res,401,{error:'請重新登入或確認目前帳號'});
      const tab=actor.tab;
      if(path==='/api/cloud/state'&&req.method==='GET')return json(res,200,publicState(await loadState(tab)));
      if(path==='/api/cloud/state'&&req.method==='PUT'){
       const s=await loadState(tab);if(d.revision!==s.revision)return json(res,409,{error:'雲端版本已更新，請先選擇保留哪一份資料。'});replaceData(s,d);await saveState(s,tab);return json(res,200,publicState(s));
      }
      if(path==='/api/cloud/device'&&['POST','DELETE'].includes(req.method)){
       const s=await loadState(tab);
       if(req.method==='POST'){
        if(!validSubscription(d.subscription))return json(res,400,{error:'推播訂閱格式不正確'});
        const id=deviceId(d.subscription.endpoint);
        if(google.multi){
         const users=await getUsers(google.admin);
         for(const other of users.filter(u=>u.id!==actor.id&&(u.role==='admin'||u.sub))){
          if((await loadState(other.tab)).subscriptions.some(x=>x.id===id))return json(res,409,{error:'此裝置仍登記於另一個帳號；請先停用原帳號提醒或重新訂閱'});
         }
        }
        s.subscriptions=s.subscriptions.filter(x=>x.id!==id);if(s.subscriptions.length>=10)return json(res,400,{error:'裝置數量超過上限'});s.subscriptions.push({id,subscription:d.subscription});
       }else{if(typeof d.endpoint!=='string')return json(res,400,{error:'缺少裝置識別'});s.subscriptions=s.subscriptions.filter(x=>x.id!==deviceId(d.endpoint));}
       await saveState(s,tab);return json(res,200,{ok:true,deviceCount:s.subscriptions.length});
      }
      return json(res,404,{error:'Not found'});
     });

    }catch(e){return json(res,502,{error:e.message?.startsWith('Google')||e.message?.includes('資料')||e.message?.includes('服務帳戶')?e.message:'雲端操作失敗，請稍後重試'});}
  }
  if(req.method==='POST'&&path==='/api/push/test'){
    if(!configured)return json(res,503,{error:'推播尚未設定'});
    if(!sameOrigin(req))return json(res,403,{error:'來源驗證失敗'});
    try{if(google.enabled?!await exclusive(()=>account(req)):!auth((req.headers.authorization||'').replace(/^Bearer /,'')))return json(res,401,{error:'未授權推播測試'});}catch{return json(res,503,{error:'無法確認帳號'});}
    if(Date.now()-windowStart>=60000){windowStart=Date.now();attempts=0;}
    if(++attempts>5)return json(res,429,{error:'測試過於頻繁，請稍後再試'});
    let sub;try{sub=(await body(req)).subscription;}catch{return json(res,400,{error:'資料格式錯誤'});}
    if(!validSubscription(sub))return json(res,400,{error:'不支援的推播訂閱'});
    try{
      const result=await webpush.sendNotification(sub,JSON.stringify({title:'LifeCycle 測試成功',body:'這是一則真正由伺服器發送的測試通知。',tag:'lifecycle-test'}),{TTL:120,urgency:'high',timeout:10000});
      return json(res,200,{accepted:true,status:result.statusCode});
    }catch(error){return json(res,502,{error:'推播服務未接受請求',status:error.statusCode||null});}
  }
  if(req.method!=='GET'||!files[path])return json(res,404,{error:'Not found'});
  try{const name=files[path];const data=await readFile(new URL('./public/'+name,import.meta.url));res.writeHead(200,{'Content-Type':types[name.split('.').pop()],'Cache-Control':/\.(?:html|css|mjs|js)$/.test(name)?'no-store':'no-cache'});res.end(data);}catch{json(res,500,{error:'Asset unavailable'});}
});
export {server};
if(process.env.NODE_ENV!=='test')server.listen(Number(env.PORT||8080),'0.0.0.0',()=>console.log('LifeCycle ready; push configured:',configured));
