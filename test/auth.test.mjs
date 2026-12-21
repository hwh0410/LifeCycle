import {test} from 'node:test';
import assert from 'node:assert/strict';
import webpush from 'web-push';
import {googleConfig,makeSession,googleSession,startGoogle,finishGoogle,loginCookie,stateCookie,cookie} from '../auth.mjs';
const env={MULTI_USER_ENABLED:'false',GOOGLE_LOGIN_ENABLED:'true',GOOGLE_OAUTH_CLIENT_ID:'fake-client',GOOGLE_OAUTH_CLIENT_SECRET:'fake-client-secret-123456789',GOOGLE_ALLOWED_EMAILS:'owner@example.com'};
const c=googleConfig(env),user={email:'owner@example.com',email_verified:true,sub:'123'};
test('未啟用或設定不完整時不發出 Google session',()=>{
 assert.equal(googleConfig({}).enabled,false);
 assert.equal(googleConfig({GOOGLE_LOGIN_ENABLED:'true'}).ready,false);
 assert.throws(()=>makeSession(googleConfig({GOOGLE_LOGIN_ENABLED:'true'}),user));
});
test('白名單與 Google 驗證 email，拒絕偽造或過期 cookie',()=>{
 const now=Date.now(),s=makeSession(c,user,now);
 assert.equal(googleSession(c,s,now).email,user.email);
 assert.equal(googleSession(c,s+'a',now),null);
 assert.equal(googleSession(c,s,now+31*86400000),null);
 assert.equal(googleSession({...c,allowed:new Set(['other@example.com'])},s,now),null);
 assert.throws(()=>makeSession(c,{...user,email:'other@example.com'}));
 assert.throws(()=>makeSession(c,{...user,email_verified:false}));
 assert.match(cookie(loginCookie,s,100),/HttpOnly; Secure; SameSite=Lax/);
});
test('OAuth state 與 PKCE 驗證，Google callback 只接受白名單使用者',async()=>{
 const now=Date.now(),start=startGoogle(c,now),url=new URL(start.url),state=url.searchParams.get('state');
 assert.equal(url.origin,'https://accounts.google.com');
 assert.equal(url.searchParams.get('scope'),'openid email');
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 let calls=0;
 const mock=async(url,opt)=>{calls++;if(url.includes('/token')){assert.ok(opt.body.get('code_verifier'));return {ok:true,json:async()=>({access_token:'mock-access'})};}assert.equal(opt.headers.Authorization,'Bearer mock-access');return {ok:true,json:async()=>user};};
 await assert.rejects(()=>finishGoogle(c,start.value,new URLSearchParams({state:'wrong',code:'code'}),mock,now));
 assert.equal(calls,0);
 const params=new URLSearchParams({state,code:'code'});
 let s=await finishGoogle(c,start.value,params,mock,now);
 assert.equal(googleSession(c,s,now).sub,'123');
 await assert.rejects(()=>finishGoogle(c,start.value,params,mock,now+600001));
 await assert.rejects(()=>finishGoogle(c,start.value,params,async(url)=>url.includes('/token')?{ok:true,json:async()=>({access_token:'mock'})}:{ok:true,json:async()=>({...user,email:'intruder@example.com'})},now));
});
test('Google mode 的 HTTP API 拒絕舊通行碼與未登入請求',async()=>{
 const keys=webpush.generateVAPIDKeys();
 Object.assign(process.env,env,{NODE_ENV:'test',TEST_ACCESS_TOKEN:'test-only-legacy-passcode-123456789',GOOGLE_SHEET_ID:'mock-sheet',GOOGLE_SERVICE_ACCOUNT_JSON:'{}',VAPID_PRIVATE_KEY:keys.privateKey,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_SUBJECT:'mailto:test@example.com'});
 const {server}=await import('../server.mjs');
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
 const status=await(await fetch(base+'/api/auth/status')).json();assert.equal(status.mode,'google');assert.equal(status.authenticated,false);
 for(const path of ['/api/cloud/state','/api/push/config'])assert.equal((await fetch(base+path)).status,401);
 for(const path of ['/api/cloud/connect','/api/push/test']){const r=await fetch(base+path,{method:'POST',headers:{Authorization:'Bearer '+process.env.TEST_ACCESS_TOKEN,'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,path==='/api/cloud/connect'?403:401);}
 const r=await fetch(base+'/api/auth/status',{headers:{Cookie:loginCookie+'='+makeSession(c,user)}});assert.equal((await r.json()).authenticated,true);
 assert.equal((await fetch(base+'/api/auth/status',{headers:{Cookie:'lc_session=legacy'}}).then(r=>r.json())).authenticated,false);
 const start=await fetch(base+'/auth/google/start',{redirect:'manual'});assert.equal(start.status,303);assert.match(start.headers.get('set-cookie'),new RegExp(stateCookie));
 }finally{await new Promise(resolve=>server.close(resolve));}
});
