import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

test('共用簽署捷徑狀態、下載原始位元組與安全標頭',async()=>{
 process.env.NODE_ENV='test';
 const {server}=await import('../server.mjs');
 const file=await readFile(new URL('../shortcuts/LifeCycle.shortcut',import.meta.url));
 const sha=createHash('sha256').update(file).digest('hex');
 assert.equal(sha,'5c0ea374e70a71570912f5bf9186b94cc8c56d85d6bc80628bd26e47f8a84718');
 assert.equal(file.subarray(0,4).toString(),'AEA1');assert.equal(file.length,25472);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 try{
  const status=await fetch(base+'/api/shortcut/installer');
  assert.equal(status.status,200);
  assert.equal(status.headers.get('cache-control'),'no-store');
  const d=await status.json();
  assert.deepEqual(d,{ready:true,url:'/api/shortcut/download',size:file.length,sha256:sha,version:'0.6.1'});
  const response=await fetch(base+d.url);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('content-disposition'),'attachment; filename="LifeCycle V0.6.1.shortcut"');
  assert.equal(response.headers.get('content-type'),'application/octet-stream');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),file);
  const head=await fetch(base+d.url,{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(Number(head.headers.get('content-length')),file.length);
  assert.equal((await head.arrayBuffer()).byteLength,0);
 }finally{await new Promise(resolve=>server.close(resolve));}
});
