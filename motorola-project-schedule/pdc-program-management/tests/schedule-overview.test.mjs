import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { emptyPlan, addTimeline, readPlan, shiftScheduleStart, findMilestone } from '../src/lib/schedule-generator-model.ts';
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === './schedule-generator-model' && context.parentURL?.endsWith('/schedule-overview.ts') ? `${specifier}.ts` : specifier, context);
} });
const { executeOverview, overviewPlan } = await import('../src/lib/schedule-overview.ts');
hook.deregister();
const makeService = () => {
  const sheet = new ScheduleSheet(99, []);
  const service = createScheduleService({openById:()=>({getSheetByName:()=>sheet})}, {getActiveUser:()=>({getEmail:()=> 'schedule-overview@internal.invalid'})}, 'test-database');
  return {sheet,service};
};
const plan = project => { const p=addTimeline(emptyPlan(),'main','Main');p.settings.roadmapProject=project;p.timelines[0].milestones=[{id:'A',name:'Kickoff',date:'2027-01-01',deps:[]},{id:'B',name:'Review',date:'2027-01-11',deps:[]}];return p; };
test('Schedule overview saves, reloads, edits and isolates records by the selected project',()=>{
  const {service}=makeService();assert.deepEqual(executeOverview(service,'Project A'),{plan:null,version:0});
  assert.equal(executeOverview(service,'Project A',overviewPlan('Project A',plan('Project A')),0).version,1);
  assert.equal(executeOverview(service,'Project B',overviewPlan('Project B',plan('Project B')),0).version,1);
  const opened=executeOverview(service,'Project A');opened.plan.timelines[0].milestones[0].color='#3566a8';
  assert.equal(executeOverview(service,'Project A',overviewPlan('Project A',opened.plan),opened.version).version,2);
  assert.equal(executeOverview(service,'Project A').plan.timelines[0].milestones[0].color,'#3566a8');
  assert.equal(executeOverview(service,'Project B').plan.timelines[0].milestones[0].color,undefined);
});
test('stale edits and concurrent first saves are rejected without changing saved content',()=>{
  const {service,sheet}=makeService(),json=overviewPlan('Project A',plan('Project A'));
  executeOverview(service,'Project A',json,0);
  let before=structuredClone(sheet.rows);
  assert.equal(executeOverview(service,'Project A',json,0).conflict,true);assert.deepEqual(sheet.rows,before);
  executeOverview(service,'Project A',json,1);before=structuredClone(sheet.rows);
  assert.equal(executeOverview(service,'Project A',json,1).conflict,true);assert.deepEqual(sheet.rows,before);
});
test('large editable plans preserve timeline link appearance and all JSON chunks',()=>{
  const {service}=makeService(),p=plan('Project A');p.notes='x'.repeat(110000);p.generator.timelineLinks=[{source:'A',target:'B',color:'#3566a8',lineType:'dashed'}];
  const json=overviewPlan('Project A',p);executeOverview(service,'Project A',json,0);
  assert.deepEqual(executeOverview(service,'Project A').plan,readPlan(JSON.parse(json)));
});
test('text annotations survive the same storage and reload path as milestone schedules',()=>{
  const {service}=makeService(),p=plan('Project A');
  p.generator.annotations=[{id:'annotation-a',timelineId:'main',date:'2027-01-05',offsetY:20,text:'RF validation pending\n等待结果'}];
  executeOverview(service,'Project A',overviewPlan('Project A',p),0);
  const loaded=executeOverview(service,'Project A');
  assert.deepEqual(loaded.plan.generator.annotations,p.generator.annotations);
  loaded.plan.generator.annotations[0].text='Confirmed';
  executeOverview(service,'Project A',overviewPlan('Project A',loaded.plan),loaded.version);
  assert.equal(executeOverview(service,'Project A').plan.generator.annotations[0].text,'Confirmed');
  assert.equal(executeOverview(service,'Project A').plan.timelines[0].milestones[0].date,'2027-01-01');
});
test('saving cannot attach another project or malformed plan to the current project',()=>{
  assert.throws(()=>overviewPlan('Project B',plan('Project A')),/different project/);
  assert.throws(()=>overviewPlan('Project A',{settings:{roadmapProject:'Project A'},timelines:[{milestones:[{date:'invalid'}]}]}));
});
test('Start date keeps visible calendar intervals, updates dependency offsets and supports an empty plan',()=>{
  const p=plan('Project A');p.holidays=[{name:'Break',start:'2027-02-02',end:'2027-02-05'}];p.generator.connections=[{id:'A-B',source:'A',target:'B',offset:10}];
  const next=shiftScheduleStart(p,'2027-02-01');assert.equal(findMilestone(next,'B').date,'2027-02-11');assert.equal(next.generator.connections[0].offset,6);
  assert.equal(findMilestone(p,'A').date,'2027-01-01');assert.equal(shiftScheduleStart(emptyPlan(),'2027-02-01').settings.startDate,'2027-02-01');
});
