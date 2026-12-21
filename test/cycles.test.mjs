import test from 'node:test';
import assert from 'node:assert/strict';
import {addCycle,daysUntil,nextAfter} from '../public/cycles.mjs';
test('完成日期重新計算',()=>assert.equal(nextAfter({mode:'completion',interval:60,unit:'day'},'2026-12-24'),'2027-02-22'));
test('月底夾限並保持固定週期基準',()=>{assert.equal(addCycle('2027-01-31',1,'month'),'2027-02-28');assert.equal(nextAfter({mode:'fixed',due:'2027-02-28',interval:1,unit:'month',anchorDay:31},'2027-02-28'),'2027-03-31');});
test('固定週期逾期跨過已過日期',()=>assert.equal(nextAfter({mode:'fixed',due:'2026-12-01',interval:1,unit:'month',anchorDay:1},'2027-02-03'),'2027-03-01'));
test('閏年與週期',()=>{assert.equal(addCycle('2024-02-29',1,'year'),'2025-02-28');assert.equal(addCycle('2026-12-21',2,'week'),'2027-01-04');});
test('逾期天數與日期驗證',()=>{assert.equal(daysUntil('2026-12-19','2026-12-21'),-2);assert.throws(()=>addCycle('2026-02-30',1,'day'));assert.throws(()=>addCycle('2026-12-21',0,'day'));});
