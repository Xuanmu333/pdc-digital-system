import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { createSharedTemplateService } from '../src/lib/schedule-template-store.ts';
import { readPlan } from '../src/lib/schedule-generator-model.ts';
const hook=registerHooks({resolve(specifier,context,next){
  return next(specifier==='./schedule-generator-model'&&/\/(schedule-templates|schedule-overview)\.ts$/.test(context.parentURL||'')?`${specifier}.ts`:specifier,context);
}});
const { scheduleTemplateCatalog, templateDraft, templateKey, templateName, selfTemplateSavePlan }=await import('../src/lib/schedule-templates.ts');
const { executeOverview, overviewPlan }=await import('../src/lib/schedule-overview.ts');
hook.deregister();
const plan=project=>readPlan({settings:{roadmapProject:project},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'A',name:'Kickoff',date:'2027-01-01',deps:[]},{id:'B',name:'Review',date:'2027-02-01',note:'Original note',color:'#3566a8',deps:[]}]}],holidays:[]});
function fixture(email='schedule-overview@internal.invalid'){
  const sheet=new ScheduleSheet(1,[]);
  const service=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=>email})},'test');
  return {sheet,service};
}
test('all saved project schedules become templates and replace stale legacy entries with the same name',()=>{
  const {service}=fixture();
  for(const project of ['Project A','Project B'])executeOverview(service,project,overviewPlan(project,plan(project)),0);
  const legacy=[{project_id:'old-a',project_name:'Project A',project_version:99,owner_id:'owner@example.test'},{project_id:'generic',project_name:'Time Plan Template',project_version:1,owner_id:'owner@example.test'}];
  const choices=scheduleTemplateCatalog(legacy,service.getProjectList());
  assert.deepEqual(choices.map(templateName),['Project A','Project B','Time Plan Template']);assert.equal(choices[0].kind,'project');assert.equal(choices[0].version,1);
  assert.ok(choices.every(choice=>!('owner' in choice)&&!('owner_id' in choice)));
  assert.notEqual(templateKey(choices[0]),templateKey({kind:'legacy',owner:'owner@example.test',id:'Project A',name:'Project A',version:1}));
});
test('shared template copying saves only the destination project and retains the source revision',()=>{
  const sheet=new ScheduleSheet(2,[]),templates=createSharedTemplateService(sheet),{service}=fixture();
  templates.saveGanttProject('shared','Shared template',JSON.stringify(plan('Source')),0);
  const before=structuredClone(sheet.rows),loaded=templates.loadGanttProject('shared');
  const draft=templateDraft(JSON.parse(loaded.gantt_json),'Destination');draft.timelines[0].milestones[0].date='2027-03-01';
  assert.equal(executeOverview(service,'Destination',overviewPlan('Destination',draft),0).ok,true);
  assert.deepEqual(sheet.rows,before);assert.equal(templates.loadGanttProject('shared').project_version,1);
  assert.equal(executeOverview(service,'Destination').plan.timelines[0].milestones[0].date,'2027-03-01');
});
test('copy A as a template, edit and save B without changing source JSON or its version',()=>{
  const {service,sheet}=fixture();executeOverview(service,'Project A',overviewPlan('Project A',plan('Project A')),0);
  const original=structuredClone(sheet.rows[1]);
  const opened=executeOverview(service,'Project A');
  const draft=templateDraft(opened.plan,'Project B','Project A');
  draft.timelines[0].milestones[0].date='2027-01-20';draft.timelines[0].milestones[1].note='B note';draft.timelines[0].milestones[1].color='#777777';
  assert.equal(executeOverview(service,'Project B',overviewPlan('Project B',draft),0).ok,true);
  assert.deepEqual(sheet.rows[1],original);assert.equal(opened.plan.timelines[0].milestones[0].date,'2027-01-01');
  assert.equal(executeOverview(service,'Project B').plan.timelines[0].milestones[0].date,'2027-01-20');
  assert.equal(scheduleTemplateCatalog([],service.getProjectList()).length,2);
});
test('source edits are read on the next template load without changing an existing copied draft or target',()=>{
  const {service}=fixture();executeOverview(service,'Project A',overviewPlan('Project A',plan('Project A')),0);
  const first=templateDraft(executeOverview(service,'Project A').plan,'Project B','Project A');
  executeOverview(service,'Project B',overviewPlan('Project B',first),0);
  const changed=plan('Project A');changed.timelines[0].milestones[0].date='2027-01-30';
  executeOverview(service,'Project A',overviewPlan('Project A',changed),1);
  const choices=scheduleTemplateCatalog([],service.getProjectList());assert.equal(choices.find(s=>s.kind==='project'&&s.project==='Project A').version,2);
  const latest=templateDraft(executeOverview(service,'Project A').plan,'Project C','Project A');
  assert.equal(latest.timelines[0].milestones[0].date,'2027-01-30');assert.equal(first.timelines[0].milestones[0].date,'2027-01-01');
  assert.equal(executeOverview(service,'Project B').plan.timelines[0].milestones[0].date,'2027-01-01');
});
test('templates may save back to the same project, with normal stale-version protection',()=>{
  const {service,sheet}=fixture();
  for(const p of ['Project A','Project B'])executeOverview(service,p,overviewPlan(p,plan(p)),0);
  const draft=templateDraft(executeOverview(service,'Project A').plan,'Project B','Project A');
  executeOverview(service,'Project B',overviewPlan('Project B',plan('Project B')),1);
  const before=structuredClone(sheet.rows);
  assert.equal(executeOverview(service,'Project B',overviewPlan('Project B',draft),1).conflict,true);assert.deepEqual(sheet.rows,before);
  const own=executeOverview(service,'Project A'),self=templateDraft(own.plan,'Project A','Project A');
  self.timelines[0].milestones[0].date='2027-01-06';
  assert.equal(executeOverview(service,'Project A',overviewPlan('Project A',self),own.version).ok,true);
  assert.equal(executeOverview(service,'Project A',overviewPlan('Project A',self),own.version).conflict,true);
});
test('self-template changes only the chosen POR or CWV basis and keeps the other basis intact',()=>{
 const source=plan('Own');source.timelines[0].milestones[0].cwvDate='2027-01-03';const before=structuredClone(source);
 for(const basis of ['POR','CWV']){
  const draft=templateDraft(source,'Own','Own',basis);draft.timelines[0].milestones[0].date='2027-01-10';
  const saved=selfTemplateSavePlan(draft,source,basis),point=saved.timelines[0].milestones[0];
  assert.equal(point.date,basis==='POR'?'2027-01-10':'2027-01-01');assert.equal(point.cwvDate,basis==='CWV'?'2027-01-10':'2027-01-03');
  assert.equal(draft.timelines[0].milestones[0].cwvDate,null);assert.deepEqual(source,before);
 }
});
test('legacy read-only templates stay immutable and copying preserves arbitrary schedule content',()=>{
  const {service,sheet}=fixture('owner@example.test'),p=plan('Original');p.custom={label:'Kept'};p.timelines[0].milestones[0].cwvDate='2027-01-02';
  service.saveGanttProject('legacy','Template',JSON.stringify(p));sheet.rows[1][15]='reader@example.test read';
  const reader=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'reader@example.test'})},'test');
  const before=structuredClone(sheet.rows),requests=sheet.requests.length;
  const loaded=reader.loadGanttProject('legacy','owner@example.test');assert.equal(loaded.permission,'read');
  const draft=templateDraft(JSON.parse(loaded.gantt_json),'Target');draft.timelines[0].milestones[0].date='2027-03-01';
  assert.deepEqual(draft.custom,{label:'Kept'});assert.equal(draft.timelines[0].milestones[0].cwvDate,null);
  assert.equal(JSON.parse(loaded.gantt_json).timelines[0].milestones[0].cwvDate,'2027-01-02');
  assert.deepEqual(sheet.rows,before);assert.equal(sheet.requests.length,requests);
});
