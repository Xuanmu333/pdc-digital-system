import assert from 'node:assert/strict';
import { test } from 'node:test';
import { connectPoints, readPlan, recalculate, movePoint, shiftScheduleStart, serializePlan, findMilestone, offsetDate, removePoint, topologicalOrder } from '../src/lib/schedule-generator-model.ts';
function fixture() {
 return readPlan({timelines:[{id:1,name:'Main',milestones:[{id:'A',name:'A',date:'2027-01-01',deps:[]},{id:'B',name:'B',date:'2027-01-11',deps:[]},{id:'C',name:'C',date:'2027-01-21',deps:[]}]}],holidays:[],settings:{},lines:[{custom:'retained'}],textLabels:[{text:'Note'}],customField:{preserve:true}});
}
test('A to B preserves exact direction and existing dates',()=>{
 const original=fixture(), next=connectPoints(original,'A','B');
 assert.deepEqual(next.generator.connections,[{id:'link-A-B',source:'A',target:'B',offset:10}]);
 assert.equal(findMilestone(next,'B').date,'2027-01-11');assert.equal(original.generator.connections.length,0);
});
test('reverse gesture replaces the old arrow without a two-node cycle',()=>{
 let next=connectPoints(fixture(),'A','B');next=connectPoints(next,'B','A');
 assert.deepEqual(next.generator.connections,[{id:'link-B-A',source:'B',target:'A',offset:-10}]);
 assert.equal(findMilestone(next,'A').date,'2027-01-01');
});
test('duplicate and self connections do not create invalid edges',()=>{
 const plan=connectPoints(fixture(),'A','B');assert.equal(connectPoints(plan,'A','B'),plan);
 assert.throws(()=>connectPoints(plan,'A','A'),/自身/);
});
test('indirect cycles are rejected atomically',()=>{
 const plan=connectPoints(connectPoints(fixture(),'A','B'),'B','C');
 const before=JSON.stringify(plan);assert.throws(()=>connectPoints(plan,'C','A'),/循环/);assert.equal(JSON.stringify(plan),before);
});
test('moving a source propagates through multiple dependent lanes',()=>{
 const plan=connectPoints(connectPoints(fixture(),'A','B'),'B','C');
 const next=movePoint(plan,'A','2027-01-03');
 assert.equal(findMilestone(next,'B').date,'2027-01-13');assert.equal(findMilestone(next,'C').date,'2027-01-23');
 assert.equal(findMilestone(plan,'A').date,'2027-01-01');
});
test('moving a dependent updates its incoming offset and downstream dates',()=>{
 const plan=connectPoints(connectPoints(fixture(),'A','B'),'B','C');const next=movePoint(plan,'B','2027-01-15');
 assert.equal(next.generator.connections[0].offset,14);assert.equal(findMilestone(next,'C').date,'2027-01-25');
});
test('date math preserves legacy calendar-day policy and enabled holidays',()=>{
 const holidays=[{name:'Holiday',start:'2027-01-02',end:'2027-01-04'}];
 assert.equal(offsetDate('2027-01-01',2,holidays),'2027-01-06');
 assert.equal(offsetDate('2027-01-06',-2,holidays),'2027-01-01');
 assert.equal(offsetDate('2027-01-01',2,[{...holidays[0],enabled:false}]),'2027-01-03');
 assert.throws(()=>offsetDate('2027-01-01',1.5,[]),/整数/);
});
test('legacy from/to and implicit Main chains migrate without changing loaded dates',()=>{
 const plan=readPlan({timelines:[{id:1,name:'Main',isMain:true,milestones:[{id:1,name:'A',date:'2027-01-01'},{id:2,name:'B',date:'2027-01-11'}]},{id:2,name:'EE',milestones:[{id:3,name:'C',date:'2027-01-06',deps:[{targetId:2,type:'to',duration:5}]}]}],holidays:[],settings:{}});
 assert.equal(plan.generator.connections.find(e=>e.target===3).source,2);
 assert.equal(plan.generator.connections.find(e=>e.target===3).offset,-5);
 assert.equal(plan.generator.connections.find(e=>e.target===2).source,1);
 assert.equal(findMilestone(plan,3).date,'2027-01-06');
});
test('JSON round trip retains arrow direction, disabled dependencies and legacy assets',()=>{
 const plan=connectPoints(fixture(),'B','A');plan.timelines[0].milestones[0].deps.push({targetId:'C',type:'to',duration:1,enabled:false});
 const loaded=readPlan(JSON.parse(serializePlan(plan)));
 assert.deepEqual(loaded.generator.connections,plan.generator.connections);assert.deepEqual(loaded.lines,plan.lines);assert.deepEqual(loaded.textLabels,plan.textLabels);assert.deepEqual(loaded.customField,plan.customField);
 assert.equal(loaded.timelines[0].milestones[0].deps.filter(d=>d.enabled===false).length,1);
});
test('removing a point removes its connections and survives reload',()=>{
 const plan=connectPoints(connectPoints(fixture(),'A','B'),'B','C');const next=removePoint(plan,'B');
 assert.equal(next.generator.connections.length,0);assert.equal(findMilestone(next,'B'),undefined);
 assert.doesNotThrow(()=>readPlan(JSON.parse(serializePlan(next))));
});
test('multiple incoming dependencies use the latest constraint',()=>{
 let plan=connectPoints(connectPoints(fixture(),'A','C'),'B','C');plan.generator.connections[1].offset=30;
 assert.equal(findMilestone(recalculate(plan),'C').date,'2027-02-10');
});
test('changing Start date translates all dates while preserving intervals and the original snapshot',()=>{
 const plan=fixture(),before=structuredClone(plan),next=shiftScheduleStart(plan,'2027-02-01');
 assert.equal(findMilestone(next,'A').date,'2027-02-01');assert.equal(findMilestone(next,'C').date,'2027-02-21');
 assert.equal(next.settings.startDate,'2027-02-01');assert.deepEqual(plan,before);assert.equal(topologicalOrder(next).length,3);
});
test('moving a node never recalculates unrelated legacy branches',()=>{
 const original=fixture();original.timelines.push({id:2,name:'Other',milestones:[{id:'D',name:'D',date:'2027-01-01',deps:[]},{id:'E',name:'E',date:'2027-03-01',deps:[]}]});
 let plan=connectPoints(original,'A','B');plan=connectPoints(plan,'D','E');plan.generator.connections.find(e=>e.source==='D').offset=1;
 const next=movePoint(plan,'A','2027-01-02');
 assert.equal(findMilestone(next,'B').date,'2027-01-12');assert.equal(findMilestone(next,'E').date,'2027-03-01');
});
test('native arrow directions survive the actual save/load service contract',async()=>{
 const {createScheduleService}=await import('../src/lib/schedule-generate-legacy.js');
 const {ScheduleSheet}=await import('../src/lib/schedule-generate-sheet.ts');
 const sheet=new ScheduleSheet(1,[]), book={getSheetByName:()=>sheet};
 const service=createScheduleService({openById:()=>book},{getActiveUser:()=>({getEmail:()=> 'test@example.test'})},'test-database');
 const plan=connectPoints(connectPoints(fixture(),'A','B'),'B','A');
 assert.equal(service.saveGanttProject('native','Native',serializePlan(plan)).ok,true);
 const restored=readPlan(JSON.parse(service.loadGanttProject('native').gantt_json));
 assert.deepEqual(restored.generator.connections,[{id:'link-B-A',source:'B',target:'A',offset:-10}]);
});
