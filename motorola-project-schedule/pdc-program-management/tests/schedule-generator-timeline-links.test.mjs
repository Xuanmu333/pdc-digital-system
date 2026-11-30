import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readPlan,timelineSegments,scheduleConnections,setConnectionStyle,reverseTimelineSegment,removeConnection,insertMilestone,serializePlan,connectPoints,removePoint,removeTimeline} from '../src/lib/schedule-generator-model.ts';
const fixture=()=>readPlan({timelines:[{id:1,name:'Main',milestones:[{id:'B',name:'B',date:'2027-01-11'},{id:'A',name:'A',date:'2027-01-01'},{id:'C',name:'C',date:'2027-01-21'}]},{id:2,name:'EE',milestones:[{id:'E',name:'E',date:'2027-01-06'}]}],holidays:[],settings:{}});
test('all rows infer adjacent segments by date without introducing scheduling constraints',()=>{
  const plan=fixture(),before=structuredClone(plan),segments=timelineSegments(plan);
  assert.deepEqual(segments.map(e=>[e.source,e.target,e.offset]),[['A','B',10],['B','C',10]]);
  assert.deepEqual(plan,before);assert.equal(plan.generator.connections.length,0);
  plan.timelines[0].milestones.find(p=>p.id==='B').visible=false;
  assert.deepEqual(timelineSegments(plan).map(e=>[e.source,e.target]),[['A','C']]);
});
test('existing arrows override natural segments including reverse directions and styles',()=>{
  let plan=connectPoints(fixture(),'B','A');plan=connectPoints(plan,'A','E');
  plan.generator.connections[0].color='#3566a8';
  assert.deepEqual(timelineSegments(plan)[0],plan.generator.connections[0]);
  assert.equal(scheduleConnections(plan).length,3);
  assert.equal(scheduleConnections(plan).filter(e=>e.source==='B'&&e.target==='A').length,1);
});
test('natural segment styles and direction persist without changing dates or dependencies',()=>{
  const original=fixture(),dates=original.timelines.flatMap(l=>l.milestones).map(p=>p.date);
  let plan=setConnectionStyle(original,timelineSegments(original)[0],{color:'#3566a8',lineType:'dashed'});
  plan=reverseTimelineSegment(plan,timelineSegments(plan)[0]);
  const loaded=readPlan(JSON.parse(serializePlan(plan))),edge=timelineSegments(loaded)[0];
  assert.deepEqual([edge.source,edge.target,edge.offset,edge.color,edge.lineType],['B','A',-10,'#3566a8','dashed']);
  assert.deepEqual(loaded.timelines.flatMap(l=>l.milestones).map(p=>p.date),dates);
  assert.deepEqual(loaded.generator.connections,[]);assert.equal(original.generator.timelineLinks,undefined);
});
test('removing automatic or explicit adjacent lines leaves a persistent gap',()=>{
  for(const plan of [fixture(),connectPoints(fixture(),'A','B')]){
    const next=removeConnection(plan,timelineSegments(plan)[0]);
    assert.deepEqual(timelineSegments(readPlan(JSON.parse(serializePlan(next)))).map(e=>[e.source,e.target]),[['B','C']]);
    assert.equal(plan.timelines[0].milestones.length,3);
    assert.equal(timelineSegments(connectPoints(next,'B','A'))[0].source,'B');
  }
});
test('inserting into a natural segment preserves appearance, direction and existing dates',()=>{
  let plan=fixture();plan=setConnectionStyle(plan,timelineSegments(plan)[0],{color:'#3566a8',lineType:'dotted'});plan=reverseTimelineSegment(plan,timelineSegments(plan)[0]);
  const before=structuredClone(plan),next=insertMilestone(plan,timelineSegments(plan)[0].id,1,'M','TR');
  const split=timelineSegments(next).filter(e=>e.source==='M'||e.target==='M');
  assert.deepEqual(split.map(e=>[e.source,e.target,e.offset]),[['M','A',-5],['B','M',-5]]);
  assert.ok(split.every(e=>e.color==='#3566a8'&&e.lineType==='dotted'));
  assert.deepEqual(plan,before);assert.equal(next.generator.connections.length,0);
  assert.deepEqual(timelineSegments(readPlan(JSON.parse(serializePlan(next)))),timelineSegments(next));
  assert.throws(()=>insertMilestone(plan,timelineSegments(plan)[0].id,2,'X','Other'));
});
test('coincident and one-day intervals still insert between adjacent endpoints in either direction',()=>{
  for(const dates of [['2027-01-01','2027-01-01'],['2027-01-01','2027-01-02']])for(const reverse of [false,true])for(const unsorted of [false,true]){
    let plan=readPlan({timelines:[{id:1,name:'Main',milestones:[{id:'A',name:'A',date:dates[0]},{id:'B',name:'B',date:dates[1]}]}]});
    if(unsorted)plan.timelines[0].milestones.reverse();
    if(reverse)plan=reverseTimelineSegment(plan,timelineSegments(plan)[0]);
    const edge=timelineSegments(plan)[0],next=insertMilestone(plan,edge.id,1,'M','TR');
    const split=timelineSegments(next);assert.equal(split.length,2);
    assert.ok(split.every(e=>e.source==='M'||e.target==='M'));
    assert.equal(split.reduce((sum,e)=>sum+e.offset,0),edge.offset);
  }
});
test('removing points or rows cleans saved segment overrides',()=>{
  let plan=fixture();plan=setConnectionStyle(plan,timelineSegments(plan)[0],{color:'#3566a8'});
  assert.equal(removePoint(plan,'A').generator.timelineLinks.length,0);
  plan.timelines[1].milestones.push({id:'F',name:'F',date:'2027-01-16',deps:[]});
  plan=setConnectionStyle(plan,timelineSegments(plan).find(edge=>edge.timelineId===2),{color:'#b34d51'});
  const removed=removeTimeline(plan,2);assert.equal(removed.generator.timelineLinks.length,1);
  assert.ok(removed.generator.timelineLinks.every(edge=>edge.source!=='E'&&edge.target!=='F'));
});

test('dragging between naturally connected points keeps their appearance and the requested arrow direction',()=>{
  let plan=fixture();plan=setConnectionStyle(plan,timelineSegments(plan)[0],{color:'#3566a8',lineType:'dashed'});
  const next=connectPoints(plan,'B','A'),edge=next.generator.connections[0];
  assert.deepEqual([edge.source,edge.target,edge.color,edge.lineType],['B','A','#3566a8','dashed']);
  assert.equal(edge.timelineId,undefined);assert.equal(timelineSegments(next).filter(e=>e.id===edge.id).length,1);
  assert.equal(next.timelines[0].milestones.find(p=>p.id==='A').date,'2027-01-01');
});
