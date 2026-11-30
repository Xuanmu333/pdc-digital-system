import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(s,c,next){if(s.startsWith('.')&&c.parentURL?.includes('/src/lib/')&&!s.endsWith('.ts'))return next(new URL(s+'.ts',c.parentURL).href,c);return next(s,c);}});
const {copyTimeline,pasteTimeline,setTimelineVisibility}=await import('../src/lib/schedule-timeline-copy.ts');
const {readPlan,serializePlan,movePoint,shiftScheduleStart}=await import('../src/lib/schedule-generator-model.ts');
const {shiftTemplateStart,moveTemplatePoint}=await import('../src/lib/schedule-templates.ts');
const {timelineDomain,projectStandardFields,patchDomainSchedule}=await import('../src/lib/project-schedule.ts');
const {catalogFromFields,DEFAULT_STANDARD_FIELDS}=await import('../src/lib/standard-milestone-library.ts');hook.deregister();
const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS);
const source=()=>projectStandardFields(readPlan({settings:{},holidays:[],timelines:[
 {id:'main',name:'Main',isMain:true,milestones:[{id:'a',name:'EVB',date:'2026-01-01',cwvDate:'2026-01-03',note:'Keep note',color:'#123456'},{id:'b',name:'EVT',date:'2026-01-10'}]},
 {id:'sw',name:'SW',scheduleDomain:'SW',swRegion:'ROW',swPd:['BJ'],milestones:[{id:'c',name:'MS0 Exit',date:'2026-01-20'}]},
 ],generator:{version:1,connections:[{id:'ab',source:'a',target:'b',offset:9},{id:'bc',source:'b',target:'c',offset:10}],timelineLinks:[{source:'a',target:'b',lineType:'dotted'}]}}),catalog,'Phone');
test('copy remaps every identity and only internal links; edits never change source or status domains',()=>{
 const original=source(),before=structuredClone(original),clipboard=copyTimeline(original,'main');
 const pasted=pasteTimeline(original,clipboard),plan=pasted.plan,lane=plan.timelines.find(l=>l.id===pasted.id);
 assert.deepEqual(original,before);assert.equal(lane.name,'Main — Copy');assert.equal(lane.isMain,false);assert.equal(lane.independentCopy,true);assert.equal(timelineDomain(lane),null);
 assert.ok(lane.milestones.every(p=>p.standardFieldId===undefined&&p.deps.length===0));
 assert.equal(lane.milestones[0].note,'Keep note');assert.equal(lane.milestones[0].cwvDate,'2026-01-03');assert.equal(lane.milestones[0].color,'#123456');
 const ids=new Set(lane.milestones.map(p=>p.id));assert.ok(!ids.has('a')&&!ids.has('b'));
 const copiedEdges=plan.generator.connections.filter(e=>ids.has(e.source)||ids.has(e.target));assert.equal(copiedEdges.length,1);assert.ok(copiedEdges.every(e=>ids.has(e.source)&&ids.has(e.target)));
 const moved=moveTemplatePoint(plan,lane.milestones[0].id,'2026-02-01');assert.deepEqual(moved.timelines.filter(l=>!l.independentCopy),before.timelines);
 for(const moveOriginal of [p=>movePoint(p,'a','2026-02-01'),p=>moveTemplatePoint(p,'a','2026-02-01'),p=>shiftScheduleStart(p,'2026-02-01'),p=>shiftTemplateStart(p,'2026-02-01')])assert.deepEqual(moveOriginal(plan).timelines.find(l=>l.id===lane.id),lane);
 const reloaded=projectStandardFields(readPlan(JSON.parse(serializePlan(plan))),catalog,'Phone');assert.equal(timelineDomain(reloaded.timelines.find(l=>l.id===lane.id)),null);
 assert.equal(reloaded.timelines.find(l=>l.id===lane.id).milestones[0].date,'2026-01-01');
 for(const domain of ['Main','SW','Camera']){const patched=patchDomainSchedule(plan,{domain,lanes:plan.timelines.filter(l=>timelineDomain(l)===domain)},catalog,'Phone');assert.deepEqual(patched.timelines.find(l=>l.id===lane.id),lane);}
 const second=pasteTimeline(plan,clipboard);assert.equal(second.plan.timelines.find(l=>l.id===second.id).name,'Main — Copy 2');assert.notEqual(second.id,pasted.id);
});
test('SW copies stay independent after standard library projection; archived points are not resurrected',()=>{
 const original=source();original.timelines[1].milestones.push({id:'archived',name:'Hidden',date:'2026-01-21',deps:[],scheduleExcluded:true});
 const pasted=pasteTimeline(original,copyTimeline(original,'sw'));
 const projected=projectStandardFields(pasted.plan,catalog,'IoT'),lane=projected.timelines.find(l=>l.id===pasted.id);
 assert.equal(timelineDomain(lane),null);assert.equal(lane.swRegion,undefined);assert.equal(lane.swPd,undefined);assert.equal(lane.milestones.length,1);assert.equal(lane.milestones[0].name,'MS0 Exit');
});
test('hide is reversible, persists and never removes dates, links or required domains',()=>{
 const plan=source(),hidden=setTimelineVisibility(plan,'main',false);
 assert.equal(plan.timelines[0].visible,undefined);assert.equal(hidden.timelines[0].visible,false);
 assert.deepEqual(hidden.timelines[0].milestones,plan.timelines[0].milestones);assert.deepEqual(hidden.generator,plan.generator);
 const loaded=projectStandardFields(readPlan(JSON.parse(serializePlan(hidden))),catalog,'Phone');assert.equal(loaded.timelines[0].visible,false);assert.equal(timelineDomain(loaded.timelines[0]),'Main');
 assert.equal(setTimelineVisibility(hidden,'main',true).timelines[0].visible,true);
});
