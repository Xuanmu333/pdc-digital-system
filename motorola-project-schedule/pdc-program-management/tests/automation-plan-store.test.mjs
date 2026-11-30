import {dateProgress,planToday} from '../src/lib/automation/progress.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTasks, encodeTasks, decodeRows } from '../src/lib/automation/plan-store.mjs';
const task = { id: 'test-1', parentId: '', name: '测试计划', startDate: '2026-10-31', endDate: '2026-11-15', progress: 35, owner: 'QA', notes: 'test' };
test('dates and percentages roundtrip', () => assert.deepEqual(decodeRows(encodeTasks([task])), [{...task,progress:dateProgress(task.startDate,task.endDate)}]));
test('reject reversed dates', () => assert.throws(() => validateTasks([{ ...task, endDate: '2026-10-01' }])));
test('reject invalid date', () => assert.throws(() => validateTasks([{ ...task, startDate: '2026-02-30' }])));
test('reject progress outside 0-100', () => assert.throws(() => validateTasks([{ ...task, progress: 101 }])));
test('reject duplicate identifiers', () => assert.throws(() => validateTasks([task, task])));
test('reject orphan child', () => assert.throws(() => validateTasks([{ ...task, parentId: 'missing' }])));
test('workstream dates follow child extremes, not stored or manually entered bounds', () => {
 const children=[{...task,id:'late',parentId:task.id,startDate:'2026-11-10',endDate:'2026-12-01'},{...task,id:'early',parentId:task.id,startDate:'2026-10-01',endDate:'2026-10-05'}];
 for(const dates of [{startDate:'2026-01-01',endDate:'2027-01-01'},{startDate:'',endDate:''},{startDate:'2026-11-01',endDate:'2026-11-02'}]){
  const input=[children[0],{...task,...dates},children[1]],before=structuredClone(input),clean=validateTasks(input),parent=clean[1];
  assert.equal(parent.startDate,'2026-10-01');assert.equal(parent.endDate,'2026-12-01');
  assert.equal(parent.progress,dateProgress(parent.startDate,parent.endDate));assert.deepEqual(input,before);
  assert.deepEqual(decodeRows(encodeTasks(input)),clean,'Reading existing Sheets rows also derives parent bounds');
 }
 const reduced=validateTasks([task,{...children[0],startDate:'2026-11-12',endDate:'2026-11-13'}]);
 assert.equal(reduced[0].startDate,'2026-11-12');assert.equal(reduced[0].endDate,'2026-11-13');
 assert.throws(()=>validateTasks([task,{...children[0],startDate:'2026-02-30'}]),/Dates/);
 assert.throws(()=>validateTasks([task,{...children[0],endDate:'2026-01-01'}]),/precede/);
});
test('reject schema mismatch', () => assert.throws(() => decodeRows([['unrelated data']])));
test('empty sheet remains empty', () => assert.deepEqual(decodeRows([]), []));

test('date ratios cover boundaries, same-day tasks, leap days and invalid drafts',()=>{
 assert.equal(dateProgress('2026-11-01','2026-11-15','2026-10-31'),0);
 assert.equal(dateProgress('2026-11-01','2026-11-15','2026-11-01'),0);
 assert.equal(dateProgress('2026-11-01','2026-11-15','2026-11-08'),50);
 assert.equal(dateProgress('2026-11-01','2026-11-15','2026-11-15'),100);
 assert.equal(dateProgress('2026-11-01','2026-11-15','2026-11-20'),100);
 assert.equal(dateProgress('2026-11-01','2026-11-01','2026-11-01'),100);
 assert.equal(dateProgress('2024-02-28','2024-03-01','2024-02-29'),50);
 assert.equal(dateProgress('','2026-11-15','2026-11-08'),0);
 assert.equal(dateProgress('2026-11-15','2026-11-01','2026-11-08'),0);
 assert.equal(dateProgress('2026-01-01','2027-01-01','2026-12-31'),99);
 assert.equal(planToday(new Date('2026-10-31T16:00:00Z')),'2026-11-01');
 assert.equal(planToday(new Date('2026-10-31T15:59:59Z')),'2026-10-31');
});
test('stored manual progress cannot override dates',()=>{
 const saved=validateTasks([{...task,progress:99}])[0];
 assert.equal(saved.progress,dateProgress(task.startDate,task.endDate));
});
