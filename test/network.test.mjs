import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {readJSON} from '../public/network.mjs';

test('502/503/HTML 或網路錯誤後，可重試成功；不得用錯誤頁當 JSON',async()=>{
 let n=0,retries=0;
 const result=await readJSON('/healthz',{attempts:4,wait:async()=>{},onRetry:()=>retries++,fetcher:async(_,opt)=>{
  assert.equal(opt.method,'GET');n++;
  if(n===1)return new Response('<html>502</html>',{status:502});
  if(n===2)throw Error('offline');
  if(n===3)return new Response('<html>starting</html>');
  return Response.json({ok:true});
 }});
 assert.deepEqual(result,{ok:true});assert.equal(retries,3);
});
test('401 不重試，連續 503 有明確上限',async()=>{
 let n=0;const fetcher=async()=>{n++;return Response.json({error:'unauthorized'},{status:401});};
 await assert.rejects(readJSON('/auth',{fetcher,wait:async()=>{}}),e=>e.status===401);assert.equal(n,1);
 n=0;await assert.rejects(readJSON('/healthz',{fetcher:async()=>{n++;return new Response('',{status:503});},wait:async()=>{}}),e=>e.status===503);assert.equal(n,3);
});
test('Service Worker 的 app shell 與靜態資源不依賴 Render；API、OAuth 永遠不攔截',async()=>{
 const sw=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
 const events={};const scope='https://example.test/';
 let network=0;
 const cache={match:async req=>{const u=new URL(req.url||req);return u.pathname==='/'?'cached-shell':u.pathname==='/login.mjs'?'cached-module':undefined;}};
 vm.runInNewContext(sw,{URL,self:{registration:{scope},addEventListener:(k,fn)=>events[k]=fn},caches:{open:async()=>cache},fetch:async()=>{network++;return '502';}});
 function request(path,mode='navigate',method='GET'){let response;events.fetch({request:{url:scope.slice(0,-1)+path,method,mode},respondWith:p=>response=p});return response;}
 assert.equal(await request('/'),'cached-shell');assert.equal(await request('/?login=denied'),'cached-shell');assert.equal(await request('/index.html'),'cached-shell');
 assert.equal(await request('/login.mjs?v=0.7.1','cors'),'cached-module');assert.equal(network,0);
 for(const path of ['/auth/google/start','/auth/google/callback','/healthz','/api/auth/status','/api/cloud/state','/api/shortcut/today'])assert.equal(request(path),undefined);
 assert.equal(request('/','navigate','POST'),undefined);
});
