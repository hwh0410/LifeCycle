import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import webpush from 'web-push';
import {decodeUsers,encodeUsers,claimUser,inviteUser,setUserActive,resolveUser,runAllReminders} from '../users.mjs';
import {OWNER_TAB,encodeRows,decodeRows} from '../cloud.mjs';
import {googleConfig,makeSession,googleSession,loginCookie} from '../auth.mjs';
const admin='owner@example.com',userEmail='friend@example.com';
const who={email:admin,sub:'admin-sub',email_verified:true};
const friend={email:userEmail,sub:'friend-sub',email_verified:true};
const registry=()=>{const users=decodeUsers([],admin);claimUser(users,who);inviteUser(users,userEmail);claimUser(users,friend);return users;};
test('保留原始 owner 頁籤；未邀請、停用、錯誤 Google sub 均拒絕',()=>{
 const users=registry();assert.equal(users[0].tab,OWNER_TAB);
 assert.notEqual(users[1].tab,OWNER_TAB);
 assert.equal(claimUser(users,{email:'unknown@example.com',sub:'x'}),null);
 assert.equal(claimUser(users,{...friend,sub:'other'}),null);
 assert.equal(resolveUser(users,{...friend,sub:'admin-sub'}),null);
 assert.throws(()=>setUserActive(users,'owner',false));
 assert.throws(()=>inviteUser(users,admin));
 setUserActive(users,users[1].id,false);assert.equal(resolveUser(users,friend),null);assert.equal(claimUser(users,friend),null);
 setUserActive(users,users[1].id,true);assert.equal(resolveUser(users,friend).tab,users[1].tab);
 assert.deepEqual(decodeUsers(encodeUsers(users),admin),users);
 assert.throws(()=>decodeUsers(encodeUsers(users),'wrong@example.com'));
 const altered=structuredClone(users);altered[1].tab=OWNER_TAB;assert.throws(()=>decodeUsers(encodeUsers(altered),admin));
});
test('多帳號排程隔離資料、裝置，停用帳號不推播，乾跑不寫入',async()=>{
 const users=registry(),disabled=inviteUser(users,'disabled@example.com');claimUser(users,{email:disabled.email,sub:'disabled'});setUserActive(users,disabled.id,false);
 const mk=(name,endpoint)=>({revision:'r',tasks:[{name,due:'2026-12-21'}],history:[],subscriptions:[{id:endpoint,subscription:{endpoint}}],logs:[],_rows:1});
 const states=new Map([[users[0].tab,mk('owner task','owner')],[users[1].tab,mk('friend task','friend')],[disabled.tab,mk('disabled task','disabled')]]);
 const sent=[],now=new Date('2026-12-21T23:00:00Z');let writes=0;
 const deps={read:async tab=>structuredClone(states.get(tab)),write:async(s,tab)=>{writes++;states.set(tab,structuredClone(s));},send:async(sub,payload)=>sent.push([sub.endpoint,payload.body]),now};
 const dry=await runAllReminders(users,{...deps,dryRun:true});assert.equal(dry.due,2);assert.equal(writes,0);assert.equal(sent.length,0);
 const run=await runAllReminders(users,deps);assert.equal(run.accepted,2);assert.deepEqual(sent,[['owner','owner task'],['friend','friend task']]);
 assert.equal((await runAllReminders(users,deps)).accepted,0);
});
test('實際 HTTP API 隔離使用者、阻擋非管理者及跨帳號修改，停用即時生效',async()=>{
 const users=registry(),u=users[1];
 const keys=webpush.generateVAPIDKeys(),rsa=generateKeyPairSync('rsa',{modulusLength:2048});
 const env={NODE_ENV:'test',GOOGLE_LOGIN_ENABLED:'true',MULTI_USER_ENABLED:'true',GOOGLE_ADMIN_EMAIL:admin,GOOGLE_OAUTH_CLIENT_ID:'fake-client',GOOGLE_OAUTH_CLIENT_SECRET:'fake-secret-1234567890123',GOOGLE_ALLOWED_EMAILS:admin,GOOGLE_SHEET_ID:'mock-sheet',GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',client_email:'fake@example.com',private_key:rsa.privateKey.export({type:'pkcs8',format:'pem'})}),TEST_ACCESS_TOKEN:'test-only-legacy-passcode-123456789',VAPID_PRIVATE_KEY:keys.privateKey,VAPID_PUBLIC_KEY:keys.publicKey,VAPID_SUBJECT:'mailto:test@example.com'};
 Object.assign(process.env,env);
 const c=googleConfig(env),legacy=googleConfig({...env,MULTI_USER_ENABLED:'false'});
 assert.equal(googleSession(c,makeSession(legacy,who)),null);
 const mk=name=>({revision:'r',tasks:[{id:'1',name,category:'other',interval:1,unit:'day',mode:'completion',due:'2020-12-21',anchorDay:21}],history:[],subscriptions:[],logs:[],_rows:1});
 const tables=new Map([['LifeCycleUsers',encodeUsers(users)],[OWNER_TAB,encodeRows(mk('owner private'))],[u.tab,encodeRows(mk('friend private'))]]);
 const original=global.fetch;let sheetsUnavailable=false;
 global.fetch=async(url,opt={})=>{
  const v=new URL(url);
  if(v.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fake',expires_in:3600});
  if(v.hostname==='sheets.googleapis.com'){
   if(sheetsUnavailable)return Response.json({error:'temporary'},{status:503});
   if(v.pathname.includes('/values/')){
    const tab=decodeURIComponent(v.pathname.split('/values/')[1]).split('!')[0];
    if(opt.method==='PUT'){tables.set(tab,JSON.parse(opt.body).values);return Response.json({});}
    return Response.json({values:tables.get(tab)||[]});
   }
   if(v.pathname.endsWith(':batchUpdate')){for(const x of JSON.parse(opt.body).requests)tables.set(x.addSheet.properties.title,[]);return Response.json({});}
   return Response.json({sheets:[...tables.keys()].map(title=>({properties:{title}}))});
  }
  return original(url,opt);
 };
 const {server}=await import('../server.mjs');await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const call=(profile,id,path,method='GET',data)=>original(base+path,{method,headers:{Cookie:loginCookie+'='+makeSession(c,profile),'X-LifeCycle-Account':id,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 try{
  const a=await call(who,'owner','/api/auth/status');assert.equal((await a.json()).admin,true);
  const f=await call(friend,u.id,'/api/auth/status');assert.equal((await f.json()).admin,false);
  const unknown={email:'unknown@example.com',sub:'unknown',email_verified:true};
  assert.equal((await call(unknown,'owner','/api/cloud/state')).status,401);
  assert.equal((await call(friend,'owner','/api/cloud/state')).status,401);
  assert.equal((await call(friend,u.id,'/api/admin/users')).status,403);
  assert.equal((await call(friend,u.id,'/api/admin/users','POST',{email:'x@example.com'})).status,403);
  const ownerRead=await call(who,'owner','/api/cloud/state');assert.equal((await ownerRead.json()).tasks[0].name,'owner private');
  const fRead=await call(friend,u.id,'/api/cloud/state');assert.equal((await fRead.json()).tasks[0].name,'friend private');
  assert.equal((await call(friend,'owner','/api/cloud/state','PUT',{...mk('attack'),revision:'r'})).status,401);
  assert.equal((await call(friend,u.id,'/api/cloud/state','PUT',{...mk('friend changed'),revision:'r',tab:OWNER_TAB})).status,200);
  assert.equal(decodeRows(tables.get(OWNER_TAB)).tasks[0].name,'owner private');
  assert.equal(decodeRows(tables.get(u.tab)).tasks[0].name,'friend changed');
  const shortcut=(token,method='GET',query='')=>original(base+'/api/shortcut/today'+query,{method,headers:{Authorization:'Bearer '+token}});
  assert.equal((await shortcut('invalid')).status,401);
  assert.equal((await call(friend,'owner','/api/shortcut/key','POST')).status,401);
  const issued=await call(friend,u.id,'/api/shortcut/key','POST');assert.equal(issued.status,200);
  const {token}=await issued.json();
  assert.equal(JSON.stringify(tables.get(u.tab)).includes(token),false);
  assert.equal((await call(friend,u.id,'/api/cloud/state')).status,200);
  const stateView=await (await call(friend,u.id,'/api/cloud/state')).json();assert.equal(Object.hasOwn(stateView,'shortcut'),false);
  const due=await shortcut(token,'GET','?account=owner');assert.equal(due.status,200);
  const summary=await due.json();assert.match(summary.notes,/friend changed/);assert.doesNotMatch(summary.notes,/owner private/);
  const compact=(t,method='GET')=>original(base+'/api/shortcut/today-compact',{method,headers:{Authorization:'Bearer '+t}});
  const compactResponse=await compact(token);assert.equal(compactResponse.status,200);
  const compactSummary=await compactResponse.json();assert.equal(compactSummary.compactTitle,summary.compactTitle);assert.match(compactSummary.managedNotes,/friend changed/);assert.doesNotMatch(compactSummary.managedNotes,/owner private/);
  assert.equal((await compact('invalid')).status,401);assert.equal((await compact(token,'PUT')).status,405);
  sheetsUnavailable=true;const compactFailure=await compact(token);assert.equal(compactFailure.status,503);assert.equal(Object.hasOwn(await compactFailure.json(),'compactTitle'),false);sheetsUnavailable=false;
  sheetsUnavailable=true;const unavailable=await shortcut(token);assert.equal(unavailable.status,503);assert.equal(unavailable.headers.get('Retry-After'),'5');const failure=await unavailable.json();assert.equal(failure.ok,false);assert.equal(failure.status,'unavailable');assert.equal(Object.hasOwn(failure,'widgetTitle'),false);sheetsUnavailable=false;assert.equal((await shortcut(token)).status,200);
  assert.equal((await shortcut(token,'PUT')).status,405);
  assert.equal((await original(base+'/api/cloud/state',{headers:{Authorization:'Bearer '+token,'X-LifeCycle-Account':u.id}})).status,401);
  const rotated=await (await call(friend,u.id,'/api/shortcut/key','POST')).json();
  assert.equal((await shortcut(token)).status,401);
  assert.equal((await shortcut(rotated.token)).status,200);
  assert.equal((await call(friend,u.id,'/api/shortcut/key','DELETE')).status,200);
  assert.equal((await shortcut(rotated.token)).status,401);
  const last=await (await call(friend,u.id,'/api/shortcut/key','POST')).json();
  assert.equal((await call(who,'owner','/api/admin/users','PUT',{id:u.id,active:false})).status,200);
  assert.equal((await shortcut(last.token)).status,401);
  assert.equal((await call(friend,u.id,'/api/cloud/state')).status,401);
  assert.equal((await call(who,'owner','/api/admin/users','PUT',{id:'owner',active:false})).status,400);
  const inv=await call(who,'owner','/api/admin/users','POST',{email:'new@example.com'});assert.equal(inv.status,200);assert.equal((await inv.json()).users.length,3);
 }finally{await new Promise(r=>server.close(r));global.fetch=original;}
});
