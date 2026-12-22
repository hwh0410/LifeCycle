import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
const sw=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const login=await readFile(new URL('../public/login.mjs',import.meta.url),'utf8');
const app=await readFile(new URL('../public/app.mjs',import.meta.url),'utf8');
const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));

test('登入前 HTML 本身隱藏並停用主頁與導覽，不依賴 CSS',()=>{
 assert.match(html,/<main\s+hidden\s+inert>/);
 assert.match(html,/<nav[^>]+\bhidden\s+inert>/);
});
test('CSS、入口及模組引用與 SW 離線快取使用同一版本',()=>{
 for(const file of ['style.css','login.mjs'])assert.ok(html.includes('./'+file+'?v='+version));
 for(const [source,files] of [[login,['app.mjs','admin.mjs','shortcut-ui.mjs']],[app,['cycles.mjs','cloud-ui.mjs']]])
  for(const file of files)assert.ok(source.includes('./'+file+'?v='+version));
 for(const file of ['style.css','login.mjs','app.mjs','admin.mjs','shortcut-ui.mjs','cycles.mjs','cloud-ui.mjs'])
  assert.ok(sw.includes('./'+file+'?v='+version));
 assert.ok(sw.includes('lifecycle-v'+version));
});

async function simulate(status,health={ok:true}){
 const shell=[{hidden:true,inert:true},{hidden:true,inert:true}];
 const panel={hidden:false},message={},button={hidden:true},retry={hidden:true};
 const elems={'login-panel':panel,'login-message':message,'google-signin':button,'login-retry':retry,'startup-progress':{}};
 const imports=[];
 await vm.runInNewContext('(async()=>{'+login.replace(/^import .*?;\n/,'').replaceAll('import(','mockImport(')+'})()',{
  document:{getElementById:id=>elems[id],querySelector:s=>shell[s==='main'?0:1],body:{classList:{remove(){},add(){}}}},
  navigator:{},window:{addEventListener(){}},readJSON:async url=>{if(url==='./healthz'){if(health instanceof Error)throw health;return health;}return status;},AbortSignal,URLSearchParams,location:{search:''},
  mockImport:async path=>{imports.push(path);}
 });
 return {shell,panel,button,imports,retry,message,progress:elems['startup-progress']};
}
test('未登入時，只呈現登入區，不載入應用程式',async()=>{
 const r=await simulate({mode:'google',authenticated:false,ready:true});
 assert.equal(r.panel.hidden,false);assert.equal(r.button.hidden,false);assert.deepEqual(r.imports,[]);
 assert.ok(r.shell.every(x=>x.hidden&&x.inert));
});
test('已通過授權模式後，登入區隱藏且主內容才解除隱藏及 inert',async()=>{
 const r=await simulate({mode:'legacy',authenticated:false});
 assert.equal(r.panel.hidden,true);assert.ok(r.shell.every(x=>!x.hidden&&!x.inert));
 assert.deepEqual(r.imports,['./app.mjs?v='+version]);
});

test('後端無法連接時，維持帳號鎖定與重新檢查按鈕',async()=>{
 const r=await simulate({mode:'legacy',authenticated:false},Error('502'));
 assert.equal(r.panel.hidden,false);assert.equal(r.retry.hidden,false);assert.equal(r.progress.hidden,true);assert.deepEqual(r.imports,[]);assert.ok(r.shell.every(x=>x.hidden&&x.inert));
});

test('設定頁提供完整操作及捷徑指引，且保留實際控制項',()=>{
 for(const phrase of ['首次使用與安裝 App','建立、編輯與完成循環任務','雲端同步與換手機','每日 07:00 推播通知','步驟 1｜準備列表與個人金鑰','步驟 2｜下載及匯入捷徑','步驟 3｜首次手動執行與驗證','步驟 4｜設定每日自動化','步驟 5｜加入主畫面／鎖定畫面小工具','步驟 6｜故障排除、更新及安全']) assert.ok(html.includes(phrase),phrase);
 for(const id of ['shortcut-install','shortcut-check','shortcut-issue','shortcut-token','shortcut-copy','shortcut-revoke','shortcut-status','shortcut-install-status']) assert.equal(html.split('id="'+id+'"').length,2,id);
 assert.match(html,/重新產生會讓舊捷徑的金鑰立即失效/);
 assert.match(html,/匯入捷徑不會自動建立/);
});

test('正式版介面及下載名稱不顯示數字版本，保留示範任務',()=>{
 assert.match(html,/download="LifeCycle\.shortcut"/);
 assert.match(html,/已正常使用者不需要重新下載或設定/);
 assert.match(html,/id="sample"/);
 assert.doesNotMatch(html,/(?:V\d+\.\d+\.\d+|目前版本|class="version")/);
});

test('捷徑就緒狀態不顯示 API 的內部版本號',async()=>{
 const source=await readFile(new URL('../public/shortcut-ui.mjs',import.meta.url),'utf8');
 for(const version of ['0.6.1','2.0.0',null]){
  const elems={};
  const getElementById=id=>elems[id]??={};
  // Await initialization without changing any of the shortcut actions.
  await vm.runInNewContext('(async()=>{'+source.replace('checkInstaller();\n\nissue.onclick','await checkInstaller();\n\nissue.onclick')+'})()',{
   document:{getElementById},AbortSignal,fetch:async()=>({ok:true,json:async()=>({ready:true,url:'/api/shortcut/download',version})})
  });
  assert.equal(elems['shortcut-install'].hidden,false);
  assert.equal(elems['shortcut-install'].textContent,'下載 LifeCycle 捷徑');
  assert.match(elems['shortcut-install-status'].textContent,/正式簽署檔已就緒/);
  assert.doesNotMatch(elems['shortcut-install-status'].textContent,/\d+\.\d+\.\d+/);
 }
});
