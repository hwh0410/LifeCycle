import test from 'node:test';
import assert from 'node:assert/strict';
import {issueShortcut,verifyShortcut,matchesShortcut,shortcutToday,WIDGET_MARKER} from '../shortcut.mjs';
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

test('精簡鎖屏摘要優先顯示任務，保留原始 API 與完整備註',()=>{
 const now=new Date('2026-12-20T16:01:00Z');
 const tasks=[{id:'a',name:'換濾網',due:'2026-12-20'},{id:'b',name:'換機油',due:'2026-12-21'},{id:'c',name:'繳費',due:'2026-12-21'}];
 const summary=shortcutToday({tasks},now);
 assert.equal(summary.compactTitle,'換濾網 +2');
 assert.equal(summary.widgetTitle,'LifeCycle｜今日 3 項｜換濾網');
 assert.equal(summary.managedNotes,WIDGET_MARKER+'\n'+summary.notes);
 for(const task of tasks)assert.ok(summary.managedNotes.includes(task.name));
 assert.equal(shortcutToday({tasks:[tasks[0]]},now).compactTitle,'換濾網');
 assert.equal(shortcutToday({tasks:[]},now).compactTitle,'今日無待辦');
});

test('新捷徑模板使用雙識別條件、先寫備註再改標題且不含金鑰',async()=>{
 const {readFile}=await import('node:fs/promises');
 const xml=await readFile(new URL('../shortcuts/LifeCycle-compact.unsigned.plist',import.meta.url),'utf8');
 assert.match(xml,/<key>WFTextActionText<\/key>\s*<string><\/string>/);
 assert.match(xml,/\/api\/shortcut\/today-compact/);
 assert.match(xml,/<key>WFDictionaryKey<\/key>\s*<string>compactTitle<\/string>/);
 assert.match(xml,/<key>WFDictionaryKey<\/key>\s*<string>managedNotes<\/string>/);
 assert.match(xml,/<key>WFActionParameterFilterPrefix<\/key>\s*<integer>0<\/integer>/);
 assert.match(xml,/<string>LifeCycle Widget｜<\/string>/);
 assert.ok(xml.includes(WIDGET_MARKER));
 assert.match(xml,/<key>WFConditionalActionString<\/key>\s*<string>ready<\/string>/);
 const setters=[...xml.matchAll(/<key>WFContentItemPropertyName<\/key>\s*<string>(.*?)<\/string>/g)].map(m=>m[1]);
 assert.deepEqual(setters,['Notes','Due Date','Title','Notes','Due Date','Title']);
 assert.match(xml,/<key>WFNumberValue<\/key>\s*<integer>1<\/integer>/);
});
