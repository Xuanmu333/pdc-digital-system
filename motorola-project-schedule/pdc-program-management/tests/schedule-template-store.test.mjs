import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ScheduleSheet} from '../src/lib/schedule-generate-sheet.ts';
import {createScheduleService} from '../src/lib/schedule-generate-legacy.js';
import {TEMPLATE_HEADERS,readScheduleRows,sharedTemplateRows,createSharedTemplateService,runSharedTemplateAction} from '../src/lib/schedule-template-store.ts';
const plan=()=>JSON.stringify({settings:{},timelines:[{id:'main',name:'Main',milestones:[{id:'a',name:'EVT',date:'2026-01-01',cwvDate:'2026-01-03',note:'Preserve',color:'#123456',deps:[]}]}],holidays:[]});
function old(){
 const sheet=new ScheduleSheet(10,[]),legacy=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'original@example.test'})},'test');
 legacy.saveGanttProject('one','Template',plan());return sheet;
}
test('legacy private records become shared through page-authorized storage, without exposing ownership',()=>{
 const sheet=old(),before=structuredClone(sheet.rows),service=createSharedTemplateService(sheet);
 assert.equal(service.getProjectList().length,1);
 for(const email of ['person-a@example.test','person-b@example.test']){
  const result=runSharedTemplateAction(sheet,'loadGanttProject',['one',email]);assert.equal(result.gantt_json,plan());assert.ok(!('owner_id' in result));assert.ok(!('user_permission' in result));
 }
 assert.deepEqual(sheet.rows,before);assert.equal(sheet.requests.length,2);
});
test('migration removes only ownership and preserves IDs, JSON, dates, names, versions and timestamps',()=>{
 const sheet=old(),prior=readScheduleRows(sheet.rows),rows=sharedTemplateRows(sheet.rows);
 assert.deepEqual(rows[0],TEMPLATE_HEADERS);assert.equal(rows[1].length,14);assert.deepEqual(readScheduleRows(rows),prior);
 const current=new ScheduleSheet(10,rows),service=createSharedTemplateService(current);
 assert.equal(service.loadGanttProject('one').gantt_json,plan());assert.deepEqual(sharedTemplateRows(rows),rows);
});
test('different editors update one shared record and stale or deleted versions cannot overwrite it',()=>{
 const sheet=new ScheduleSheet(1,[]);
 assert.equal(runSharedTemplateAction(sheet,'saveGanttProject',['one','Template',plan(),'person-a@example.test',0,false]).project_version,1);
 const edited=JSON.parse(plan());edited.timelines[0].milestones[0].cwvDate='2026-01-04';
 assert.equal(runSharedTemplateAction(sheet,'saveGanttProject',['one','Template',JSON.stringify(edited),'person-b@example.test',1,false]).project_version,2);
 assert.equal(sheet.rows.length,2);assert.deepEqual(sheet.rows[0],TEMPLATE_HEADERS);
 const before=structuredClone(sheet.rows),requests=sheet.requests.length;
 assert.equal(runSharedTemplateAction(sheet,'saveGanttProject',['one','Template',plan(),'old-owner',1,false]).conflict,true);
 assert.deepEqual(sheet.rows,before);assert.equal(sheet.requests.length,requests);
 runSharedTemplateAction(sheet,'renameProject',['one','Renamed','unrelated-owner']);
 assert.equal(readScheduleRows(sheet.rows)[0].version,3);
 runSharedTemplateAction(sheet,'deleteProject',['one','unrelated-owner']);
 assert.equal(createSharedTemplateService(sheet).saveGanttProject('one','Template',plan(),3).deleted,true);
});
test('pre-cutover writes keep old 16-column metadata while using shared authorization',()=>{
 const sheet=old(),owner=sheet.rows[1][0],service=createSharedTemplateService(sheet);
 assert.equal(service.saveGanttProject('one','Updated',plan(),1).project_version,2);
 assert.equal(sheet.rows[0].length,16);assert.equal(sheet.rows[1][0],owner);
 assert.equal(readScheduleRows(sheet.rows)[0].name,'Updated');
});
test('partially migrated duplicate-tail headers read losslessly without rewriting rows or exposing permissions',()=>{
 const canonical=sharedTemplateRows(old().rows),rows=canonical.map((row,i)=>[...row,i?'':'gantt_json_10',i?'legacy private metadata':'user_permission']);
 const before=structuredClone(rows),sheet=new ScheduleSheet(1,rows),service=createSharedTemplateService(sheet);
 assert.deepEqual(readScheduleRows(rows),readScheduleRows(canonical));
 assert.equal(service.loadGanttProject('one').gantt_json,plan());
 assert.ok(!('user_permission' in service.getProjectList()[0]));
 assert.deepEqual(rows,before);assert.equal(sheet.requests.length,0);
 service.saveGanttProject('one','Updated',plan(),1);
 assert.deepEqual(rows[0],before[0]);assert.equal(rows[1][15],before[1][15]);assert.equal(readScheduleRows(rows)[0].version,2);
});
test('a redundant final JSON chunk must be empty or identical, never silently discarded',()=>{
 const sheet=new ScheduleSheet(1,[]),service=createSharedTemplateService(sheet),p=JSON.parse(plan());p.notes='x'.repeat(410000);
 const json=JSON.stringify(p);service.saveGanttProject('large','Large',json);
 sheet.rows.forEach((row,i)=>row.push(i?row[13]:'gantt_json_10',i?'preserved':'user_permission'));
 assert.ok(sheet.rows[1][14]);assert.equal(readScheduleRows(sheet.rows)[0].json,json);
 p.notes+='edited';service.saveGanttProject('large','Large',JSON.stringify(p),1);
 assert.equal(readScheduleRows(sheet.rows)[0].json,JSON.stringify(p));assert.equal(sheet.rows[1][14],sheet.rows[1][13]);assert.equal(sheet.rows[1][15],'preserved');
 sheet.rows[1][14]='different content';const before=structuredClone(sheet.rows),requests=sheet.requests.length;
 assert.throws(()=>readScheduleRows(sheet.rows),/Conflicting duplicate/);
 assert.throws(()=>service.saveGanttProject('large','Changed',json,2),/Conflicting duplicate/);
 assert.deepEqual(sheet.rows,before);assert.equal(sheet.requests.length,requests);
 const unknown=structuredClone(before);unknown[0][14]='unexpected';assert.throws(()=>readScheduleRows(unknown),/columns/);
 const extra=structuredClone(before);extra[1][14]='';extra[1][16]='unmapped data';assert.throws(()=>readScheduleRows(extra),/outside/);
});
test('mixed owned rows in the known partial layout preserve identity, positions, chunks and ownership metadata on edits',()=>{
 const rows=sharedTemplateRows(old().rows).map((row,i)=>[...row,i?'':'gantt_json_10',i?'existing metadata':'user_permission']);
 const original=old().rows[1];original[1]='mixed';original[2]='Old client append';original[4]='2026-10-28T04:00:00.000Z';original[15]='legacy permission';rows.push(original);
 rows[0].push('','');
 const before=structuredClone(rows),sheet=new ScheduleSheet(1,rows),service=createSharedTemplateService(sheet);
 const record=readScheduleRows(rows)[1];assert.equal(record.id,'mixed');assert.equal(record.row,3);assert.equal(record.version,1);assert.equal(record.json,plan());assert.equal(record.name,'Old client append');assert.deepEqual(rows,before);
 assert.equal(service.saveGanttProject('mixed','Renamed',plan(),1).project_version,2);
 assert.deepEqual(rows[0],before[0]);assert.deepEqual(rows[1],before[1]);assert.equal(rows[2][0],before[2][0]);assert.equal(rows[2][15],'legacy permission');assert.equal(readScheduleRows(rows)[1].name,'Renamed');
 const duplicate=structuredClone(rows);duplicate[2][1]='one';assert.throws(()=>readScheduleRows(duplicate),/duplicate/);
 const unrecognized=structuredClone(before);unrecognized[2][0]='not an owner';assert.throws(()=>readScheduleRows(unrecognized));
});
test('large JSON is lossless and no chunk cuts an emoji surrogate pair',()=>{
 const sheet=new ScheduleSheet(1,[]),service=createSharedTemplateService(sheet);
 const p=JSON.parse(plan());p.notes='a'.repeat(44980)+'\u{1F600}'.repeat(60000);const json=JSON.stringify(p);
 service.saveGanttProject('large','Large',json);const chunks=sheet.rows[1].slice(4);
 assert.equal(service.loadGanttProject('large').gantt_json,json);
 for(const chunk of chunks.filter(Boolean)){const last=chunk.charCodeAt(chunk.length-1);assert.ok(last<0xD800||last>0xDBFF);assert.ok(chunk.length<=45000);}
 const before=structuredClone(sheet.rows);assert.throws(()=>service.saveGanttProject('too-big','Huge',JSON.stringify({notes:'x'.repeat(450001)})),/capacity/);assert.deepEqual(sheet.rows,before);
});
test('ambiguous IDs, unknown columns and malformed JSON stop before migration',()=>{
 const sheet=old(),duplicate=structuredClone(sheet.rows);duplicate.push([...duplicate[1]]);duplicate[2][0]='different@example.test';
 assert.throws(()=>sharedTemplateRows(duplicate),/duplicate/);
 const extra=structuredClone(sheet.rows);extra[1][16]='must preserve';assert.throws(()=>sharedTemplateRows(extra),/outside/);
 const invalid=structuredClone(sheet.rows);invalid[1][5]='broken';assert.throws(()=>sharedTemplateRows(invalid));
 const unknown=structuredClone(sheet.rows);unknown[0][0]='unknown';assert.throws(()=>sharedTemplateRows(unknown),/columns/);
});
test('six-column legacy files remain readable and migrate without fabricating actual dates',()=>{
 const rows=[['user_id','project_id','project_name','gantt_json','updated_at','user_permission'],['original@example.test','old','Legacy',plan(),'2026-01-01','private@example.test read']];
 const after=sharedTemplateRows(rows);assert.equal(after[1][2],1);assert.equal(readScheduleRows(after)[0].json,plan());
 const sheet=new ScheduleSheet(1,rows),before=structuredClone(rows);assert.throws(()=>createSharedTemplateService(sheet).saveGanttProject('old','New',plan(),1),/Migrate/);assert.deepEqual(sheet.rows,before);
});
