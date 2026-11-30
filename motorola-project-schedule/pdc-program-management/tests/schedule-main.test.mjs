import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {readPlan,serializePlan,MAIN_MILESTONE_NAMES,scheduleChartPlan,timelineSegments,setConnectionStyle} from '../src/lib/schedule-generator-model.ts';
const hook=registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!s.endsWith('.ts')&&c.parentURL?.includes('/src/lib/')?s+'.ts':s,c);}});
const {hardwareRecords,mergeHardwareMain,mainTimeline,mainSchedule,projectHardwareMain,patchMainDates,mainDateField}=await import('../src/lib/schedule-main.ts');hook.deregister();
const plan=()=>readPlan({settings:{roadmapProject:'Parker_27'},holidays:[],generator:{version:1,connections:[]},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'A',name:'EVT',date:'2026-04-14',cwvDate:'2026-04-14',note:'Keep',color:'#333'},{id:'B',name:'OK2Pilot',date:'2026-10-09',cwvDate:'2026-10-06'}]},{id:'ee',name:'EE',milestones:[{id:'ee-1',name:'Review',date:'2026-05-01',cwvDate:'2026-05-03'}]}]});
test('Parker conflicts use Generator dates independently for POR and CWV; CF/LE/TA and blank values import without moving other timelines',()=>{
 const original=plan(),before=structuredClone(original);
 const merged=mergeHardwareMain('Parker_27',{EVT:'2026-04-15','EVT CWV':'2026-04-17',CF:'2026-10-23',LE:'2026-11-05',TA:'2026-11-06',TR:'2026-03-01'},original);
 assert.deepEqual(original,before);assert.equal(merged.conflicts.length,2);
 assert.equal(mainTimeline(merged.plan).milestones.find(p=>p.id==='A').date,'2026-04-14');assert.equal(mainTimeline(merged.plan).milestones.find(p=>p.id==='A').cwvDate,'2026-04-14');
 assert.deepEqual(merged.plan.timelines[1],before.timelines[1]);assert.deepEqual(merged.plan.generator,before.generator);
 const names=mainTimeline(merged.plan).milestones.map(p=>p.name);assert.ok(names.indexOf('CF')<names.indexOf('OK2Pilot'));assert.ok(names.indexOf('LE')<names.indexOf('TA'));
 for(const name of ['CF','LE','TA']){assert.ok(MAIN_MILESTONE_NAMES.includes(name));assert.equal(mainTimeline(merged.plan).milestones.find(p=>p.name===name).cwvDate,null);}
 assert.deepEqual(mergeHardwareMain('Parker_27',{EVT:'2026-04-15','EVT CWV':'2026-04-17',CF:'2026-10-23',LE:'2026-11-05',TA:'2026-11-06',TR:'2026-03-01'},merged.plan).plan,merged.plan);
});
test('HW import preserves numeric dates and actual-only dates, validates duplicates and unknown nonempty fields',()=>{
 const records=hardwareRecords([['Project','Status','Owner','EVT','EVT CWV','CF'],['One','on_track','Team',46023,'2026-04-17',''],['Two','','','',46023,'']]);
 const p=mergeHardwareMain('Two',records.Two).plan,evt=mainTimeline(p).milestones.find(p=>p.name==='EVT');assert.equal(evt.date,null);assert.equal(evt.cwvDate,'2026-01-01');
 assert.equal(mainTimeline(p).milestones.length,17);assert.equal(records.One.Owner,'Team');
 for(const bad of [[['Project','EVT'],['One','2026-02-30']],[['Project','EVT'],['One',''],['One','']],[['Project','Unmapped'],['One','2026-01-01']],[['Project','EVT','EVT']]])assert.throws(()=>hardwareRecords(bad));
});
test('Main columns and write addresses survive rename, reordering and duplicate labels and never resurrect removed or cleared HW dates',()=>{
 const p=plan(),main=mainTimeline(p);main.milestones[0].name='Renamed';main.milestones[1].name='Renamed';main.milestones.reverse();
 const view=mainSchedule(p,4);assert.deepEqual(view.columns.map(c=>c.id),['B','A']);assert.notEqual(view.columns[0].porField,view.columns[1].porField);
 const record=projectHardwareMain({EVT:'2020-01-01','EVT CWV':'2020-01-02',Owner:'Team'},p);assert.equal(record.EVT,'');assert.equal(record.Owner,'Team');assert.equal(record[view.columns[1].porField],'2026-04-14');
 main.milestones=[];assert.deepEqual(mainSchedule(p,4).columns,[]);assert.equal(projectHardwareMain({EVT:'2020-01-01'},p).EVT,'');
});
test('a Main edit changes only addressed dates and is serializable, preserving styles, notes, holidays and other timelines',()=>{
 const p=plan(),before=structuredClone(p);p.generator.connections=[{id:'edge',source:'A',target:'ee-1',offset:17}];
 const next=patchMainDates(p,[{milestoneId:'A',basis:'POR',value:'2026-04-18'},{milestoneId:'B',basis:'CWV',value:null}]);
 assert.equal(mainTimeline(next).milestones[0].date,'2026-04-18');assert.equal(mainTimeline(next).milestones[0].cwvDate,'2026-04-14');assert.equal(mainTimeline(next).milestones[1].cwvDate,null);
 assert.deepEqual(next.timelines[1],before.timelines[1]);assert.equal(next.timelines[0].milestones[0].note,'Keep');assert.equal(next.timelines[0].milestones[0].color,'#333');assert.equal(next.generator.connections[0].offset,13);
 const saved=JSON.parse(serializePlan(next));assert.equal(saved.timelines[0].milestones[0].porDate,'2026-04-18');assert.equal(saved.timelines[1].milestones[0].date,'2026-05-01');assert.equal(saved.timelines[1].milestones[0].deps[0].duration,13);assert.equal(mainTimeline(p).milestones[0].date,'2026-04-14');
 assert.equal(projectHardwareMain({},next)[mainDateField('A','POR')],'2026-04-18');
});
test('wrong timeline IDs, invalid dates, duplicate patches and ambiguous Main rows reject before mutation',()=>{
 const p=plan(),before=structuredClone(p);
 for(const edits of [[{milestoneId:'ee-1',basis:'POR',value:'2026-04-01'}],[{milestoneId:'A',basis:'POR',value:'2026-02-30'}],[{milestoneId:'A',basis:'BAD',value:''}],[{milestoneId:'A',basis:'POR',value:''},{milestoneId:'A',basis:'POR',value:'2026-04-01'}]])assert.throws(()=>patchMainDates(p,edits));
 assert.deepEqual(p,before);p.timelines[1].isMain=true;assert.throws(()=>mainSchedule(p,1),/Multiple Main/);
 assert.throws(()=>mergeHardwareMain('Another',{},before),/mismatch/);
 const duplicate=plan();duplicate.timelines[0].milestones.push({...duplicate.timelines[0].milestones[0],id:'other'});assert.throws(()=>mergeHardwareMain('Parker_27',{},duplicate),/Ambiguous/);
});
test('chart and HW share all selected standard fields, including CF/LE/TA and both date bases',()=>{
 const p=mergeHardwareMain('Parker_27',{CF:'2026-05-01','CF CWV':'2026-05-03',LE:'2026-06-01',TA:'2026-07-01'},plan()).plan;
 const before=serializePlan(p),view=scheduleChartPlan(p);
 assert.deepEqual(view.timelines[0].milestones.map(item=>item.name),p.timelines[0].milestones.map(item=>item.name));
 assert.deepEqual(view.timelines[1],p.timelines[1]);
 for(const name of ['CF','LE','TA'])assert.ok(mainSchedule(p,1).columns.some(item=>item.name===name));
 assert.equal(projectHardwareMain({},p).CF,'2026-05-01');assert.equal(projectHardwareMain({},p)['CF CWV'],'2026-05-03');assert.equal(serializePlan(p),before);
 const cf=mainTimeline(p).milestones.find(item=>item.name==='CF');
 const edited=patchMainDates(p,[{milestoneId:String(cf.id),basis:'CWV',value:'2026-05-04'}]);
 assert.equal(projectHardwareMain({},edited)['CF CWV'],'2026-05-04');
 assert.equal(scheduleChartPlan(edited).timelines[0].milestones.some(item=>item.name==='CF'),true);
 const roundTrip=readPlan(JSON.parse(serializePlan(edited)));
 assert.equal(projectHardwareMain({},roundTrip).CF,'2026-05-01');assert.equal(projectHardwareMain({},roundTrip)['CF CWV'],'2026-05-04');
});
test('visible Main neighbors connect across archived nodes and their segment remains editable',()=>{
 const p=mergeHardwareMain('Parker_27',{CF:'2026-05-01',LE:'2026-06-01',TA:'2026-07-01'},plan()).plan;
 for(const point of p.timelines[0].milestones)if(['CF','LE','TA'].includes(point.name))point.scheduleExcluded=true;
 const edge=timelineSegments(p).find(edge=>edge.source==='A'&&edge.target==='B');assert.ok(edge);
 const edited=setConnectionStyle(p,edge,{color:'#666666',lineType:'dashed'});
 assert.equal(timelineSegments(edited).find(item=>item.id===edge.id).lineType,'dashed');
 for(const name of ['CF','LE','TA'])assert.ok(mainTimeline(edited).milestones.some(item=>item.name===name));
});
