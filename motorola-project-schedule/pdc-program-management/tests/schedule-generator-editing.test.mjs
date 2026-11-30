import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readPlan, connectPoints, insertMilestone, findMilestone, serializePlan, movePoint, offsetDate } from '../src/lib/schedule-generator-model.ts';
import { arrowPath, connectionRoute, roundedPath } from '../src/lib/schedule-generator-routing.ts';
import { matchProjects } from '../src/lib/schedule-generator-projects.ts';
const fixture = (date='2027-01-11') => connectPoints(readPlan({timelines:[{id:1,name:'Main',milestones:[{id:'A',name:'A',date:'2027-01-01'},{id:'B',name:'B',date}]}],holidays:[],settings:{}}), 'A', 'B');

test('routes use horizontal/vertical segments with rounding confined to corners in both directions', () => {
  for (const [a,b] of [[{x:120,y:130},{x:260,y:240}], [{x:260,y:240},{x:120,y:130}], [{x:120,y:130},{x:120,y:350}], [{x:120,y:130},{x:260,y:130}]]) {
    const points=connectionRoute(a,b);
    points.slice(1).forEach((p,i) => assert.ok(p.x===points[i].x || p.y===points[i].y));
    const path=arrowPath(a,b);
    assert.ok(!/[CLS]/.test(path));
    assert.ok(!path.includes('NaN'));
    assert.equal(points.at(-1).x===b.x || points.at(-1).y===b.y,true);
  }
  assert.equal(roundedPath([{x:0,y:0},{x:0,y:40},{x:80,y:40}]),'M0,0V31Q0,40 9,40H80');
});
test('same-row connectors run directly between centers, including close, reversed and intervening milestones',()=>{
  for (const end of [101, 91, 300, 10]) {
    assert.equal(arrowPath({x:100,y:54},{x:end,y:54},[{x:150,y:54}]),`M100,54H${end}`);
  }
});
test('long connections route vertical runs away from intermediate dots',()=>{
  const points=connectionRoute({x:100,y:100},{x:240,y:540},[{x:100,y:210},{x:124,y:320}]);
  for(let i=1;i<points.length;i++) if(points[i].x===points[i-1].x && Math.abs(points[i].y-points[i-1].y)>110) assert.ok(Math.abs(points[i].x-100)>=14 && Math.abs(points[i].x-124)>=14);
});
test('line insertion splits the dependency, retains style and existing dates, and survives reload',()=>{
  const plan=fixture();plan.generator.connections[0].color='#b45b55';plan.generator.connections[0].lineType='dotted';
  plan.settings.roadmapProject='Artura_27';findMilestone(plan,'B').color='#3566a8';
  const next=insertMilestone(plan,'link-A-B',1,'M','TR');
  assert.deepEqual(next.generator.connections.map(e=>[e.source,e.target,e.offset]),[['A','M',5],['M','B',5]]);
  assert.equal(findMilestone(next,'M').date,'2027-01-06');assert.equal(findMilestone(next,'B').date,'2027-01-11');
  assert.equal(plan.timelines[0].milestones.length,2);
  for(const e of next.generator.connections){assert.equal(e.color,'#b45b55');assert.equal(e.lineType,'dotted');}
  assert.deepEqual(readPlan(JSON.parse(serializePlan(next))).generator,next.generator);
  const restored=readPlan(JSON.parse(serializePlan(next)));assert.equal(restored.settings.roadmapProject,'Artura_27');assert.equal(findMilestone(restored,'B').color,'#3566a8');
  assert.equal(findMilestone(movePoint(next,'A','2027-01-02'),'B').date,'2027-01-12');
});
test('insertion preserves signed and zero intervals and enabled holiday rules',()=>{
  for(const date of ['2026-12-25','2027-01-01','2027-01-12']){
    const plan=fixture(date);const next=insertMilestone(plan,'link-A-B',1,'M','TR');
    assert.equal(next.generator.connections.reduce((sum,e)=>sum+e.offset,0),plan.generator.connections[0].offset);
    assert.equal(findMilestone(next,'B').date,date);
  }
  const plan=fixture();plan.holidays=[{name:'Break',start:'2027-01-02',end:'2027-01-04'}];
  const next=insertMilestone(plan,'link-A-B',1,'M','TR');
  assert.equal(findMilestone(next,'M').date,offsetDate('2027-01-01',5,plan.holidays));
  assert.throws(()=>insertMilestone(plan,'missing',1,'M','TR'));
  assert.throws(()=>insertMilestone(plan,'link-A-B',2,'M','TR'));
  assert.throws(()=>insertMilestone(plan,'link-A-B',1,'A','TR'));
});
test('reversing a styled connection preserves its appearance',()=>{
  const plan=fixture();Object.assign(plan.generator.connections[0],{color:'#b45b55',lineType:'dashed'});
  const next=connectPoints(plan,'B','A');assert.equal(next.generator.connections.length,1);
  assert.equal(next.generator.connections[0].color,'#b45b55');assert.equal(next.generator.connections[0].lineType,'dashed');
});
test('Roadmap search is blank-safe, case-insensitive, fuzzy, and prioritizes direct matches',()=>{
  const names=['Racer-Turbo_20','Artura_27','Parker'];
  assert.deepEqual(matchProjects(names,'  '),[]);assert.deepEqual(matchProjects(names,'ART'),['Artura_27','Racer-Turbo_20']);
  assert.deepEqual(matchProjects(names,'zz'),[]);
});
test('appearance and Roadmap selection persist through the real save/load service contract',async()=>{
  const {createScheduleService}=await import('../src/lib/schedule-generate-legacy.js');
  const {ScheduleSheet}=await import('../src/lib/schedule-generate-sheet.ts');
  const sheet=new ScheduleSheet(1,[]);
  const service=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'test@example.test'})},'test-database');
  let plan=fixture();Object.assign(plan.generator.connections[0],{color:'#b45b55',lineType:'dashed'});findMilestone(plan,'B').color='#3566a8';plan.settings.roadmapProject='Artura_27';
  plan=insertMilestone(plan,'link-A-B',1,'M','TR');
  assert.equal(service.saveGanttProject('styled','Styled',serializePlan(plan)).ok,true);
  const restored=readPlan(JSON.parse(service.loadGanttProject('styled').gantt_json));
  assert.deepEqual(restored.generator,plan.generator);assert.equal(findMilestone(restored,'B').color,'#3566a8');assert.equal(restored.settings.roadmapProject,'Artura_27');
});

test('timeline drag ordering preserves Main identity, dates, dependencies and reload order',async()=>{
  const {reorderTimeline,shiftScheduleStart}=await import('../src/lib/schedule-generator-model.ts');
  const plan=fixture();plan.timelines.push({id:'EE',name:'EE',milestones:[{id:'E',name:'Design',date:'2026-12-01',deps:[]}]},{id:'ME',name:'ME',milestones:[]});
  const next=reorderTimeline(plan,1,'ME',true);
  assert.deepEqual(next.timelines.map(l=>l.id),['EE','ME',1]);assert.equal(next.timelines.find(l=>l.isMain).id,1);
  assert.deepEqual(next.generator,plan.generator);assert.equal(findMilestone(next,'A').date,'2027-01-01');
  assert.deepEqual(plan.timelines.map(l=>l.id),[1,'EE','ME']);
  assert.equal(findMilestone(shiftScheduleStart(next,'2027-02-01'),'A').date,'2027-02-01');
  assert.deepEqual(readPlan(JSON.parse(serializePlan(next))).timelines.map(l=>l.id),['EE','ME',1]);
  const up=reorderTimeline(next,1,'EE');assert.deepEqual(up.timelines.map(l=>l.id),[1,'EE','ME']);
  assert.equal(reorderTimeline(plan,'missing','EE'),plan);assert.equal(reorderTimeline(plan,1,1),plan);
});
test('right-click timeline insertion goes below the chosen row without changing the main anchor',async()=>{
  const {addTimeline}=await import('../src/lib/schedule-generator-model.ts');
  const plan=fixture();plan.timelines.push({id:'EE',name:'EE',milestones:[]});
  const next=addTimeline(plan,'Audio','Audio',1);
  assert.deepEqual(next.timelines.map(l=>l.id),[1,'Audio','EE']);assert.equal(next.timelines.find(l=>l.isMain).id,1);
  assert.deepEqual(next.generator,plan.generator);assert.equal(plan.timelines.length,2);
  assert.deepEqual(readPlan(JSON.parse(serializePlan(next))).timelines[1],{id:'Audio',name:'Audio',isMain:false,visible:true,milestones:[]});
  const first=addTimeline(readPlan({timelines:[],settings:{}}),'new','New');assert.equal(first.timelines[0].isMain,true);
  assert.throws(()=>addTimeline(plan,1,'Duplicate'));assert.throws(()=>addTimeline(plan,'x',' '));
});


test('explicit non-Main first timelines remain custom when adding, reordering, editing and deleting',async()=>{
 const {addTimeline,emptyPlan,isMainTimeline,reorderTimeline,removeTimeline,validateMilestoneName}=await import('../src/lib/schedule-generator-model.ts');
 let plan=addTimeline(emptyPlan(),'one','Research');plan.timelines[0].isMain=false;
 plan=addTimeline(plan,'two','Validation');
 assert.ok(plan.timelines.every(lane=>!isMainTimeline(plan,lane.id)));
 assert.equal(validateMilestoneName(plan,'one','Prototype ready'),'Prototype ready');
 plan=reorderTimeline(plan,'one','two',true);assert.ok(plan.timelines.every(lane=>!lane.isMain));
 plan=removeTimeline(plan,'one');plan=removeTimeline(plan,'two');assert.deepEqual(plan.timelines,[]);
 const main=addTimeline(emptyPlan(),'main','Main');assert.deepEqual(removeTimeline(main,'main',true).timelines,[]);
});
test('removing a timeline clears its points and incident dependencies without shifting other dates',async()=>{
  const {removeTimeline}=await import('../src/lib/schedule-generator-model.ts');
  const plan=fixture();plan.timelines.push({id:'EE',name:'EE',milestones:[{id:'E',name:'Design',date:'2027-01-05',deps:[]}]});
  let linked=connectPoints(plan,'A','E');linked=connectPoints(linked,'E','B');
  findMilestone(linked,'A').deps.push({targetId:'E',type:'from',duration:1,enabled:false});
  const before=structuredClone(linked), next=removeTimeline(linked,'EE');
  assert.deepEqual(linked,before);
  assert.deepEqual(next.timelines.map(l=>l.id),[1]);assert.equal(next.timelines[0].isMain,true);
  assert.equal(findMilestone(next,'E'),undefined);
  assert.ok(next.generator.connections.every(e=>e.source!=='E'&&e.target!=='E'));
  assert.ok(next.timelines.flatMap(l=>l.milestones).every(p=>p.deps.every(d=>d.targetId!=='E')));
  for(const id of ['A','B'])assert.equal(findMilestone(next,id).date,findMilestone(linked,id).date);
  assert.deepEqual(readPlan(JSON.parse(serializePlan(next))).generator,next.generator);
  assert.equal(removeTimeline(linked,'missing'),linked);
});
test('Main cannot be deleted before or after reordering, including a legacy first-row Main',async()=>{
  const {removeTimeline,reorderTimeline,addTimeline,emptyPlan}=await import('../src/lib/schedule-generator-model.ts');
  const plan=fixture();plan.timelines.push({id:'EE',name:'EE',milestones:[{id:'E',name:'Design',date:'2027-01-05',deps:[]}]});
  const before=structuredClone(plan);
  assert.throws(()=>removeTimeline(plan,1),/Main/);assert.deepEqual(plan,before);
  const reordered=reorderTimeline(plan,1,'EE',true),moved=structuredClone(reordered);
  assert.throws(()=>removeTimeline(reordered,1),/Main/);assert.deepEqual(reordered,moved);
  assert.deepEqual(removeTimeline(reordered,'EE').timelines.map(l=>l.id),[1]);
  const single=addTimeline(emptyPlan(),'new','Main');assert.throws(()=>removeTimeline(single,'new'),/Main/);
});
test('timeline additions reject duplicate names ignoring case and surrounding or repeated spaces',async()=>{
  const {addTimeline}=await import('../src/lib/schedule-generator-model.ts');
  const plan=addTimeline(fixture(),'ROW','ROW Build'),before=structuredClone(plan);
  for(const name of ['Main',' main ','ROW Build',' row   BUILD ']) assert.throws(()=>addTimeline(plan,'new',name),/同名/);
  assert.deepEqual(plan,before);assert.equal(addTimeline(plan,'new','Camera').timelines.at(-1).name,'Camera');
});
test('Main milestone creation and renaming use only the approved catalog while preserving legacy names on read',async()=>{
  const {MAIN_MILESTONE_NAMES,validateMilestoneName}=await import('../src/lib/schedule-generator-model.ts');
  const plan=fixture();plan.timelines.push({id:'EE',name:'EE',milestones:[]});const before=structuredClone(plan);
  assert.equal(MAIN_MILESTONE_NAMES.length,30);
  for(const name of MAIN_MILESTONE_NAMES) assert.equal(validateMilestoneName(plan,1,` ${name.toLowerCase()} `),name);
  assert.equal(validateMilestoneName(plan,1,'Kickoff'),'Kick off');
  assert.throws(()=>validateMilestoneName(plan,1,'My own stage'),/候选/);
  assert.throws(()=>insertMilestone(plan,'link-A-B',1,'new','My own stage'),/候选/);
  assert.equal(validateMilestoneName(plan,'EE','Custom EE stage'),'Custom EE stage');
  assert.equal(readPlan(JSON.parse(serializePlan(plan))).timelines[0].milestones[0].name,'A');
  assert.deepEqual(plan,before);
  assert.ok(matchProjects(MAIN_MILESTONE_NAMES,'d1a').includes('DVT1A'));
  assert.equal(matchProjects(MAIN_MILESTONE_NAMES,'ok2p')[0],'OK2Pilot');
  assert.deepEqual(matchProjects(MAIN_MILESTONE_NAMES,'random'),[]);
});
