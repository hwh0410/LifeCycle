import test from 'node:test';
import assert from 'node:assert/strict';
import {issueShortcut,verifyShortcut,matchesShortcut,shortcutToday} from '../shortcut.mjs';
import {decodeRows,encodeRows,replaceData,publicState} from '../cloud.mjs';
test('捷徑金鑰限定用途、有效期限，雜湊可撤銷',()=>{
 const key='test-secret',now=Date.parse('2026-12-21T00:00:00Z');
 const a=issueShortcut('owner',key,now),b=issueShortcut('owner',key,now);
 assert.ok(matchesShortcut(a.record,verifyShortcut(a.token,key,now)));
 assert.equal(matchesShortcut(b.record,verifyShortcut(a.token,key,now)),false);
 assert.equal(verifyShortcut(a.token,'wrong',now),null);
 assert.equal(verifyShortcut(a.token+'x',key,now),null);
 assert.equal(verifyShortcut(a.token,key,a.record.expires),null);
});
test('捷徑回傳台灣今日與逾期，忽略未到期且無待辦顯示空摘要',()=>{
 const now=new Date('2026-12-20T16:01:00Z');
 const tasks=[{id:'a',name:'機車換油',due:'2026-12-20'},{id:'b',name:'清理濾芯',due:'2026-12-21'},{id:'c',name:'未來任務',due:'2026-12-22'}];
 const d=shortcutToday({tasks},now);
 assert.equal(d.status,'ready');assert.match(d.widgetTitle,/^LifeCycle｜今日 2 項/);assert.equal(d.date,'2026-12-21');assert.equal(d.dueCount,2);assert.equal(d.overdueCount,1);
 assert.match(d.title,/機車換油/);assert.match(d.notes,/清理濾芯/);assert.doesNotMatch(d.notes,/未來任務/);
 assert.equal(shortcutToday({tasks:[tasks[2]]},now).title,'LifeCycle｜今日無待辦');assert.equal(shortcutToday({tasks:[tasks[2]]},now).widgetTitle,'LifeCycle｜今日無待辦');
});
test('捷徑授權列讀寫及既有資料同步不覆寫授權，不對雲端讀取 API 暴露',()=>{
 const s=decodeRows([]),{record}=issueShortcut('owner','key');
 s.shortcut=record;
 const r=decodeRows(encodeRows(s));assert.deepEqual(r.shortcut,record);
 replaceData(r,{tasks:[],history:[]});assert.deepEqual(r.shortcut,record);
 assert.equal(Object.hasOwn(publicState(r),'shortcut'),false);
 r.shortcut=null;assert.equal(decodeRows(encodeRows(r)).shortcut,null);
});
