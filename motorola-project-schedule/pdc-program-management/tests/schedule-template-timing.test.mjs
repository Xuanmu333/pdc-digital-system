import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {allMilestones,dateOffset,findMilestone,movePoint,readPlan,serializePlan} from '../src/lib/schedule-generator-model.ts';
const hook=registerHooks({resolve(s,c,next){return next(s==='./schedule-generator-model'&&c.parentURL?.endsWith('/schedule-templates.ts')?s+'.ts':s,c);}});
const {moveTemplatePoint,shiftTemplateStart,templateAnchor,templateDraft}=await import('../src/lib/schedule-templates.ts');hook.deregister();
const fixture=()=>readPlan({settings:{roadmapProject:'Zeus_27'},holidays:[],generator:{version:1,connections:[]},timelines:[
 {id:'main',name:'Main',isMain:true,milestones:[{id:'a',name:'PCL',date:'2027-01-10'},{id:'b',name:'ID Fix',date:'2027-01-10'},{id:'c',name:'EVT',date:'2027-02-10'}]},
 {id:'ee',name:'EE',milestones:[{id:'early',name:'Design',date:'2027-01-01'},{id:'late',name:'Review',date:'2027-02-20'},{id:'unset',name:'Unset',date:null}]}
]});
test('dragging the first Main milestone moves an imported project template, including unconnected and earlier parallel timelines',()=>{
 const p=fixture(),before=serializePlan(p);
 assert.equal(findMilestone(movePoint(p,'a','2027-03-10'),'c').date,'2027-02-10');
 const next=moveTemplatePoint(p,'a','2027-03-10');
 assert.equal(findMilestone(next,'a').date,'2027-03-10');assert.equal(findMilestone(next,'b').date,'2027-03-10');
 for(const point of allMilestones(p).filter(point=>point.date))assert.equal(dateOffset('2027-01-10',point.date,[]),dateOffset('2027-03-10',findMilestone(next,point.id).date,[]));
 assert.equal(findMilestone(next,'unset').date,null);assert.equal(next.settings.startDate,'2027-03-10');assert.equal(serializePlan(p),before);
 assert.deepEqual(moveTemplatePoint(p,'b','2027-03-10'),next);
});
test('Start date and first-point dragging preserve the same lead times across enabled holidays and stored arrows',()=>{
 const p=fixture();p.holidays=[{name:'Break',start:'2027-01-12',end:'2027-01-15',enabled:true},{name:'Disabled',start:'2027-03-12',end:'2027-03-15',enabled:false}];
 p.generator.connections=[{id:'edge',source:'a',target:'c',offset:27}];
 const next=shiftTemplateStart(p,'2027-03-10');assert.deepEqual(next,moveTemplatePoint(p,'a','2027-03-10'));
 for(const point of allMilestones(p).filter(point=>point.date))assert.equal(dateOffset('2027-01-10',point.date,p.holidays),dateOffset('2027-03-10',findMilestone(next,point.id).date,p.holidays));
 const edge=next.generator.connections[0];assert.equal(edge.offset,dateOffset(findMilestone(next,edge.source).date,findMilestone(next,edge.target).date,next.holidays));
});
test('Main anchor survives timeline reordering; ordinary milestone edits keep the existing dependency behavior',()=>{
 const p=fixture();p.timelines.reverse();assert.equal(templateAnchor(p).id,'a');
 const next=moveTemplatePoint(p,'c','2027-02-12');assert.deepEqual(next,movePoint(p,'c','2027-02-12'));
 assert.equal(findMilestone(next,'a').date,'2027-01-10');
});
test('POR and CWV template choices create one planned baseline, retaining source data and leaving missing dates blank',()=>{
 const source=fixture();findMilestone(source,'a').cwvDate='2027-01-12';findMilestone(source,'b').cwvDate='2027-01-12';findMilestone(source,'c').cwvDate='2027-02-15';findMilestone(source,'early').cwvDate='2027-01-03';
 source.generator.connections=[{id:'existing',source:'a',target:'c',offset:31},{id:'missing-actual',source:'c',target:'late',offset:10}];
 const before=serializePlan(source),por=templateDraft(source,'Destination','Zeus_27','POR'),cwv=templateDraft(source,'Destination','Zeus_27','CWV');
 assert.equal(findMilestone(por,'c').date,'2027-02-10');assert.equal(findMilestone(cwv,'c').date,'2027-02-15');
 assert.equal(findMilestone(cwv,'late').date,null);assert.ok(allMilestones(cwv).every(point=>point.cwvDate===null));assert.ok(allMilestones(por).every(point=>point.cwvDate===null));
 assert.equal(cwv.settings.startDate,'2027-01-12');assert.equal(cwv.settings.roadmapProject,'Destination');
 assert.deepEqual(cwv.generator.connections,[{id:'existing',source:'a',target:'c',offset:34}]);
 const restored=readPlan(JSON.parse(serializePlan(shiftTemplateStart(cwv,'2027-03-12'))));
 assert.equal(findMilestone(restored,'a').date,'2027-03-12');assert.equal(findMilestone(restored,'c').date,'2027-04-15');assert.equal(findMilestone(restored,'late').date,null);assert.equal(findMilestone(restored,'c').cwvDate,null);
 assert.equal(serializePlan(source),before);
});
test('a template without CWV dates fails clearly without silently reusing POR',()=>{
 const source=fixture(),before=serializePlan(source);
 assert.throws(()=>templateDraft(source,'Destination','Zeus_27','CWV'),/no CWV dates/);assert.equal(serializePlan(source),before);
});
test('POR/CWV comparison retains both dates, gaps and missing dates without changing the source',()=>{
 const source=fixture();findMilestone(source,'a').cwvDate='2027-01-08';findMilestone(source,'b').cwvDate='2027-01-12';findMilestone(source,'c').cwvDate='2027-02-10';findMilestone(source,'unset').cwvDate='2027-02-25';
 const before=serializePlan(source),draft=templateDraft(source,'Destination','Zeus_27','POR/CWV');
 for(const point of allMilestones(source)){
  const copied=findMilestone(draft,point.id);assert.equal(copied.date,point.date);assert.equal(copied.cwvDate,point.cwvDate);
 }
 assert.equal(draft.settings.startDate,'2027-01-10');assert.equal(draft.settings.roadmapProject,'Destination');
 const shifted=shiftTemplateStart(draft,'2027-03-10');assert.deepEqual(shifted,moveTemplatePoint(draft,'a','2027-03-10'));
 for(const point of allMilestones(draft))for(const field of ['date','cwvDate']){
  if(point[field])assert.equal(dateOffset('2027-01-10',point[field],[]),dateOffset('2027-03-10',findMilestone(shifted,point.id)[field],[]));
  else assert.equal(findMilestone(shifted,point.id)[field],point[field]);
 }
 assert.equal(serializePlan(source),before);
});
test('POR/CWV accepts actual-only dates without inventing POR and rejects a dateless template',()=>{
 const source=fixture();for(const point of allMilestones(source))point.date=null;
 findMilestone(source,'a').cwvDate='2027-01-12';findMilestone(source,'c').cwvDate='2027-02-15';
 const draft=templateDraft(source,'Destination','Zeus_27','POR/CWV');assert.equal(draft.settings.startDate,'2027-01-12');
 const shifted=shiftTemplateStart(draft,'2027-03-12');assert.equal(findMilestone(shifted,'a').cwvDate,'2027-03-12');assert.equal(findMilestone(shifted,'c').cwvDate,'2027-04-15');assert.ok(allMilestones(shifted).every(point=>point.date===null));
 findMilestone(source,'a').cwvDate=null;findMilestone(source,'c').cwvDate=null;
 assert.throws(()=>templateDraft(source,'Destination','Zeus_27','POR/CWV'),/no POR\/CWV dates/);
});
