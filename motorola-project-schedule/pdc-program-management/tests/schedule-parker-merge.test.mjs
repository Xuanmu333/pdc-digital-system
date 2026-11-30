import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeParkerPlans } from '../scripts/lib/merge-parker-plans.mjs';
import { findMilestone, readPlan, serializePlan } from '../src/lib/schedule-generator-model.ts';
const fixtures=()=>[
 {settings:{},timelines:[{id:1,name:'Main',milestones:[{id:1,name:'Pilot',date:'2026-10-09'},{id:2,name:'Ship',date:'2026-11-27'}]}]},
 {settings:{},timelines:[{id:1,name:'Main',milestones:[{id:1,name:'OK2P',date:'2026-10-06'}]},{id:2,name:'Extra',milestones:[{id:3,name:'Actual gate',date:'2026-10-10',deps:[{targetId:1,type:'from',duration:4}]}]}]}
];
test('shared stable IDs merge dual dates, keep POR labels/order and preserve unmatched points without filling dates',()=>{
 const [por,cwv]=fixtures(),before=structuredClone([por,cwv]);const {plan,summary}=mergeParkerPlans(por,cwv,'Parker_27');
 assert.deepEqual([por,cwv],before);assert.equal(summary.matched,1);assert.equal(summary.porOnly,1);assert.equal(summary.cwvOnly,1);
 assert.equal(findMilestone(plan,1).date,'2026-10-09');assert.equal(findMilestone(plan,1).cwvDate,'2026-10-06');assert.equal(findMilestone(plan,1).name,'Pilot');assert.equal(findMilestone(plan,1).legacyCwvName,'OK2P');
 assert.equal(findMilestone(plan,2).cwvDate,null);assert.equal(findMilestone(plan,3).date,null);assert.equal(findMilestone(plan,3).cwvDate,'2026-10-10');
 assert.deepEqual(plan.generator.connections,[]);assert.equal(plan.timelines[0].isMain,true);assert.equal(plan.settings.roadmapProject,'Parker_27');
 assert.deepEqual(readPlan(JSON.parse(serializePlan(plan))),plan);
});
test('cross-timeline reused IDs and conflicting existing actuals are rejected before mutation',()=>{
 const [por,cwv]=fixtures();cwv.timelines[0].id=8;assert.throws(()=>mergeParkerPlans(por,cwv,'Parker_27'),/moved/);
 const [p,c]=fixtures();p.timelines[0].milestones[0].cwvDate='2026-10-07';assert.throws(()=>mergeParkerPlans(p,c,'Parker_27'),/Conflicting/);
});
test('legacy base blues use modern defaults while deliberate highlights and explicit colors survive',()=>{
 const [por,cwv]=fixtures();
 Object.assign(por.timelines[0].milestones[0],{dotColor:'#2176bd'});
 Object.assign(por.timelines[0].milestones[1],{dotColor:'#247bc2',color:'#446699'});
 Object.assign(cwv.timelines[1].milestones[0],{dotColor:'#c9330d'});
 const {plan}=mergeParkerPlans(por,cwv,'Parker_27');
 assert.equal(findMilestone(plan,1).color,undefined);assert.equal(findMilestone(plan,1).dotColor,undefined);
 assert.equal(findMilestone(plan,2).color,'#446699');assert.equal(findMilestone(plan,2).dotColor,undefined);
 assert.equal(findMilestone(plan,3).color,'#c9330d');
});
