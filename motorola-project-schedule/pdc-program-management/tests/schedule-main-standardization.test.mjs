import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standardizeMainNames } from '../scripts/lib/standardize-main-names.mjs';
import { readPlan, movePoint, findMilestone, validateMilestoneName } from '../src/lib/schedule-generator-model.ts';
const fixture = () => ({timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:1,name:'PCL/ID Fix',date:'2026-01-01',cwvDate:'2026-01-02',color:'#686b75',note:'keep',deps:[]},{id:2,name:'PEL Exit',date:'2026-01-11',deps:[{targetId:1,type:'from',duration:10}]}]},{id:'ee',name:'EE',milestones:[{id:3,name:'Free name',date:'2026-01-21',deps:[{targetId:1,type:'from',duration:20}]}]}],holidays:[],settings:{},generator:{version:1,connections:[{id:'a',source:1,target:2,offset:10,color:'#123456'},{id:'b',source:1,target:3,offset:20}]}});
test('same-day split retains both date dimensions, style, notes and scheduling links',()=>{
 const input=fixture(), before=structuredClone(input), {data}=standardizeMainNames(input),[pcl,fix,pel]=data.timelines[0].milestones;
 assert.deepEqual(input,before);assert.equal(pcl.id,1);assert.equal(pcl.name,'PCL');assert.equal(fix.name,'ID Fix');
 for(const field of ['date','cwvDate','color','note'])assert.equal(fix[field],pcl[field]);
 assert.equal(pel.name,'PEL');assert.equal(pel.deps[0].targetId,fix.id);
 assert.equal(data.generator.connections[0].source,fix.id);assert.equal(data.generator.connections[0].color,'#123456');
 assert.equal(data.timelines[1].milestones[0].deps[0].targetId,fix.id);assert.equal(data.timelines[1].milestones[0].name,'Free name');
 const moved=movePoint(readPlan(data),1,'2026-01-03');assert.equal(findMilestone(moved,fix.id).date,'2026-01-03');assert.equal(findMilestone(moved,2).date,'2026-01-13');
 assert.deepEqual(standardizeMainNames(data).data,data);assert.deepEqual(standardizeMainNames(data).changes,[]);
});
test('confirmed aliases normalize; new standard names work; ambiguous DVT stays intact',()=>{
 const input={timelines:[{id:1,name:'Main',milestones:['Kickoff','Ok2Ship','OK2P','OK2R','DVT Exit','PVT Exit','POR','DVT','TR/POR'].map((name,id)=>({id:id+1,name,date:'2026-01-01',deps:[]}))}],settings:{},holidays:[]};
 // POR already exists, so splitting TR/POR must stop instead of creating duplicates.
 assert.throws(()=>standardizeMainNames(input),/duplicate/);
 input.timelines[0].milestones.pop();
 const {data,unresolved}=standardizeMainNames(input);
 assert.deepEqual(data.timelines[0].milestones.map(p=>p.name),['Kick off','OK2Ship','OK2Pilot','OK2Ramp','DVT Exit','PVT Exit','POR','DVT']);assert.deepEqual(unresolved,['DVT']);
 for(const name of ['DVT Exit','PVT Exit','POR'])assert.equal(validateMilestoneName(readPlan(data),1,name),name);
});
test('legacy planning wrapper and implicit connections survive split without date shifts',()=>{
 const raw=fixture();delete raw.generator;raw.timelines[0].milestones[0].name='TR/POR';
 const {data}=standardizeMainNames({module:'planning',planningData:raw,other:'preserve'});
 assert.equal(data.other,'preserve');assert.deepEqual(data.planningData.timelines[0].milestones.slice(0,2).map(p=>p.name),['TR','POR']);
 const parsed=readPlan(data);assert.equal(findMilestone(parsed,2).date,'2026-01-11');assert.equal(findMilestone(parsed,3).date,'2026-01-21');
});
