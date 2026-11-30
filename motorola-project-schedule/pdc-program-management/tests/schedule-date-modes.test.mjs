import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readPlan, serializePlan, connectPoints, movePoint, shiftScheduleStart, recordActualDate, findMilestone, milestoneVariance, milestoneGap, scheduleGap, signedGap, varianceLabel, scheduleGapView } from '../src/lib/schedule-generator-model.ts';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
const hook=registerHooks({resolve(specifier,context,next){
  if(specifier==='./schedule-generator-model' && context.parentURL?.endsWith('/schedule-overview.ts'))return next(`${specifier}.ts`,context);
  if(['./schedule-dashboard','./schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts'))return next(`${specifier}.ts`,context);
  return next(specifier,context);
}});
const { overviewPlan, executeOverview }=await import('../src/lib/schedule-overview.ts');
const { buildScheduleStorage }=await import('../src/lib/schedule-storage.ts');
hook.deregister();
const fixture=()=>readPlan({settings:{roadmapProject:'One project'},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'a',name:'EVB',date:'2026-10-07'},{id:'b',name:'EVT',date:'2026-10-21'}]}],holidays:[]});
test('POR-only imports leave CWV empty and confirmed CWV-only legacy data never becomes POR',()=>{
  assert.equal(findMilestone(fixture(),'a').cwvDate,null);
  assert.throws(()=>readPlan({...fixture(),settings:{dateBasis:'unknown'}}),/basis/);
  const explicit=readPlan({timelines:[{id:1,milestones:[{id:'a',date:'2026-10-07',porDate:'2026-10-08',cwvDate:'2026-10-14'}]}]});
  assert.equal(findMilestone(explicit,'a').date,'2026-10-08');assert.equal(findMilestone(explicit,'a').cwvDate,'2026-10-14');
  const actual=readPlan({settings:{dateBasis:'CWV'},timelines:[{id:1,isMain:true,milestones:[{id:'a',name:'EVB',date:'2026-10-14'},{id:'b',name:'EVT',date:'2026-10-25'}]}]});
  assert.equal(findMilestone(actual,'a').date,null);assert.equal(findMilestone(actual,'a').cwvDate,'2026-10-14');
  assert.equal(actual.generator.connections.length,0); // Actual intervals are not invented POR constraints.
  const saved=readPlan(JSON.parse(serializePlan(actual)));assert.equal(findMilestone(saved,'a').date,null);assert.equal(findMilestone(saved,'a').cwvDate,'2026-10-14');
});
test('record, move and clear CWV affect only one actual date, preserving POR, dependency offsets and source snapshots',()=>{
  const p=recordActualDate(connectPoints(fixture(),'a','b'),'b','2026-10-25'),before=structuredClone(p);
  const next=recordActualDate(p,'a','2026-10-14');
  assert.deepEqual(p,before);assert.equal(findMilestone(next,'a').date,'2026-10-07');assert.equal(findMilestone(next,'b').cwvDate,'2026-10-25');
  assert.deepEqual(next.generator,p.generator);assert.equal(milestoneVariance(findMilestone(next,'a')),7);
  const cleared=recordActualDate(next,'a',null);assert.equal(findMilestone(cleared,'a').cwvDate,null);assert.equal(findMilestone(cleared,'a').date,'2026-10-07');
  assert.throws(()=>recordActualDate(p,'a','2026-02-30'));assert.deepEqual(p,before);
});
test('POR propagation and Start date preserve every recorded actual date',()=>{
  const p=recordActualDate(recordActualDate(connectPoints(fixture(),'a','b'),'a','2026-10-14'),'b','2026-10-25');
  for(const next of [movePoint(p,'a','2026-10-09'),shiftScheduleStart(p,'2026-11-01')]){
    assert.equal(findMilestone(next,'a').cwvDate,'2026-10-14');assert.equal(findMilestone(next,'b').cwvDate,'2026-10-25');
    assert.notEqual(findMilestone(next,'b').date,'2026-10-21');
  }
});
test('view projections and calendar-day variance do not fill missing actual dates or mutate saved data',()=>{
  const p=recordActualDate(fixture(),'a','2026-10-14'),before=structuredClone(p);
  const view=scheduleGapView(p);assert.equal(findMilestone(view,'a').date,'2026-10-07');
  assert.equal(findMilestone(view,'b').cwvDate,null);
  assert.deepEqual(p,before);assert.equal(varianceLabel(7),'7 days late');assert.equal(varianceLabel(-1),'1 day early');assert.equal(varianceLabel(0),'On plan');assert.equal(milestoneVariance(findMilestone(p,'b')),null);
});
test('one project record round trips both dates and indexes them by the same milestone ID without changing another project',()=>{
  const sheet=new ScheduleSheet(1,[]),service=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'schedule-overview@internal.invalid'})},'test');
  const p=recordActualDate(fixture(),'a','2026-10-14');
  executeOverview(service,'One project',overviewPlan('One project',p),0);
  const other=fixture();other.settings.roadmapProject='Other';executeOverview(service,'Other',overviewPlan('Other',other),0);
  const opened=executeOverview(service,'One project'),changed=movePoint(opened.plan,'a','2026-10-09');
  executeOverview(service,'One project',overviewPlan('One project',changed),opened.version);
  const reopened=executeOverview(service,'One project');assert.equal(service.getProjectList().length,2);
  assert.equal(findMilestone(reopened.plan,'a').date,'2026-10-09');assert.equal(findMilestone(reopened.plan,'a').cwvDate,'2026-10-14');
  assert.equal(findMilestone(executeOverview(service,'Other').plan,'a').cwvDate,null);
  const rows=buildScheduleStorage([{title:'Schedule overview',rows:sheet.rows}])['Schedule milestones'];
  const fields=rows[0],indexed=rows.slice(1).map(r=>Object.fromEntries(fields.map((f,i)=>[f,r[i]]))).find(p=>p.milestone_id==='a' && p.cwv_date);
  assert.equal(indexed.por_date,'2026-10-09');assert.equal(indexed.cwv_date,'2026-10-14');
  const wire=JSON.parse(serializePlan(reopened.plan));assert.equal(wire.timelines[0].milestones[1].cwvDate,null);
});

test('Gap is positive when late, negative when early, zero on plan and absent without both dates',()=>{
  assert.equal(signedGap(scheduleGap('2028-02-28','2028-03-01')),'+2');
  assert.equal(signedGap(scheduleGap('2028-03-01','2028-02-28')),'-2');
  assert.equal(signedGap(scheduleGap('2028-03-01','2028-03-01')),'0');
  assert.equal(scheduleGap('2027-02-29','2027-03-01'),null);
  const point=findMilestone(fixture(),'a');
  assert.equal(milestoneGap({...point,cwvDate:'2026-10-04'}),-3);
  assert.equal(milestoneGap({...point,cwvDate:'2026-10-12'}),5);
  assert.equal(milestoneGap({...point,cwvDate:point.date}),0);
  assert.equal(milestoneGap(point),null);assert.equal(milestoneGap({...point,date:null,cwvDate:'2026-10-04'}),null);
  const actualOnly=readPlan({timelines:[{id:1,milestones:[{id:1,date:null,cwvDate:'2026-10-04'}]}]});
  assert.equal(findMilestone(scheduleGapView(actualOnly),1).date,'2026-10-04');
  assert.equal(findMilestone(actualOnly,1).date,null);
});
