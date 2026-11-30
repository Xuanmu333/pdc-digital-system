import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
import { sharedTemplateRows } from '../src/lib/schedule-template-store.ts';
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(['./schedule-dashboard', './schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts') ? `${specifier}.ts` : specifier, context);
} });
const { buildScheduleStorage, scheduleStorageRequests, STORAGE_HEADERS, recordKey, DEFAULT_HW_MAPPING } = await import('../src/lib/schedule-storage.ts');
hook.deregister();
const plan = () => ({settings:{},timelines:[{id:1,name:'Main',isMain:false,milestones:[{id:11,name:'PEL',date:'2027-01-01',dotColor:'#aaa'},{id:12,name:'DVT1A',date:'2027-02-01'},{id:13,name:'EVT',date:null,cwvDate:'2027-03-01'}]},{id:2,name:'EE',milestones:[{id:21,name:'EVT',date:'2027-01-10'}]}]});
function source(input=plan()) {
  const sheet=new ScheduleSheet(1,[]);
  const service=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'owner@example.test'})},'test');
  service.saveGanttProject('one','Template',JSON.stringify(input));
  return {sheet,service,title:'ganttData',id:1,rows:sheet.rows,rowCount:100,columnCount:16};
}
const objects = rows => rows.slice(1).map(row=>Object.fromEntries(rows[0].map((key,i)=>[key,row[i]])));

test('ownership migration preserves opaque keys, confirmed CWV basis and existing HW mapping',()=>{
  const template=source(),overview={...source(),title:'Schedule overview'};
  const initial=buildScheduleStorage([template,overview]);
  const legacyHeader=[...STORAGE_HEADERS['Schedule records']];legacyHeader.splice(2,0,'owner_id');
  const legacyRecords=[legacyHeader,...initial['Schedule records'].slice(1).map((row,i)=>{
    const copy=[...row];copy[0]=`existing-key-${i}`;copy[6]=i===0?'CWV':'POR';copy[7]=2;copy.splice(2,0,'old-owner@example.test');return copy;
  })];
  const oldKeys=new Map(initial['Schedule records'].slice(1).map((row,i)=>[row[0],`existing-key-${i}`]));
  const legacyPoints=initial['Schedule milestones'].map((row,i)=>{
    if(!i)return [...row];const copy=[...row];copy[0]=oldKeys.get(row[0]);if(copy[5]==='11')copy[8]='evb';return copy;
  });
  const original=structuredClone([template.rows,overview.rows]);
  const migrated={...template,rows:sharedTemplateRows(template.rows)};
  const out=buildScheduleStorage([migrated,overview,{title:'Schedule records',rows:legacyRecords},{title:'Schedule milestones',rows:legacyPoints}]);
  assert.deepEqual([template.rows,overview.rows],original);
  assert.equal(migrated.rows[1].slice(4).join(''),template.rows[1].slice(5,15).join(''));
  assert.equal(out['Schedule records'][0].includes('owner_id'),false);
  const records=objects(out['Schedule records']);assert.deepEqual(records.map(r=>r.record_key),['existing-key-0','existing-key-1']);
  assert.deepEqual(records.map(r=>[r.date_basis,r.revision,r.updated_at,r.schema_version]),[['CWV',1,template.rows[1][4],3],['POR',1,overview.rows[1][4],3]]);
  const points=objects(out['Schedule milestones']);assert.equal(points[0].por_date,'');assert.equal(points[0].cwv_date,'2027-01-01');assert.equal(points[0].hw_milestone_code,'evb');
  assert.deepEqual(buildScheduleStorage([migrated,overview,...Object.entries(out).map(([title,rows])=>({title,rows}))]),out);
});

test('normalization preserves source JSON, IDs, sequence, null dates and Main-only HW aliases',()=>{
  const s=source(),before=structuredClone(s.rows),out=buildScheduleStorage([s]);
  assert.deepEqual(s.rows,before);
  const [record]=objects(out['Schedule records']),points=objects(out['Schedule milestones']);
  assert.equal(record.roadmap_project,'');assert.equal(record.record_type,'template');assert.equal(record.milestone_count,4);
  assert.equal(points[0].timeline_role,'main');assert.equal(points[0].hw_milestone_code,'pel_exit');assert.equal(points[0].por_date,'2027-01-01');assert.equal(points[0].cwv_date,'');
  assert.equal(points[1].hw_milestone_code,'');assert.equal(points[2].por_date,'');assert.equal(points[2].cwv_date,'2027-03-01');assert.equal(points[3].hw_milestone_code,'');
  assert.deepEqual(points.map(p=>p.milestone_order),[0,1,2,0]);
});
test('confirmed CWV basis survives rename and projects cloned from that template retain actual date semantics',()=>{
  const s=source(),key=recordKey('ganttData','one');
  const seed={title:'Schedule records',rows:[[...STORAGE_HEADERS['Schedule records']],[key,'ganttData','one','Template','','template','CWV']]};
  const out=buildScheduleStorage([s,seed]);assert.equal(objects(out['Schedule milestones'])[0].por_date,'');assert.equal(objects(out['Schedule milestones'])[0].cwv_date,'2027-01-01');
  s.service.renameProject('one','Renamed');assert.equal(objects(buildScheduleStorage([s,{title:'Schedule records',rows:out['Schedule records']}])['Schedule records'])[0].date_basis,'CWV');
  const p=plan();p.settings={dateBasis:'CWV',roadmapProject:'Project A'};
  assert.equal(objects(buildScheduleStorage([{...source(p),title:'Schedule overview'}])['Schedule milestones'])[0].cwv_date,'2027-01-01');
});
test('keys isolate source sheets and IDs without personal ownership; edits change fingerprint without changing identity',()=>{
  const s=source(),r=objects(buildScheduleStorage([s])['Schedule records'])[0];
  s.service.saveGanttProject('one','New name',JSON.stringify(plan()),'',1);
  const next=objects(buildScheduleStorage([s])['Schedule records'])[0];assert.equal(r.record_key,next.record_key);assert.notEqual(r.source_sha256,next.source_sha256);
  assert.notEqual(r.record_key,recordKey('ganttData','another'));assert.notEqual(r.record_key,recordKey('Schedule overview','one'));
});
test('duplicate identifiers, invalid dates, mismatched columns and ambiguous mappings fail before generating write requests',()=>{
  const s=source();assert.throws(()=>buildScheduleStorage([s,s]),/Duplicate/);
  const bad=plan();bad.timelines[0].milestones[0].date='2027-02-30';assert.throws(()=>buildScheduleStorage([source(bad)]),/date/);
  const swapped=source();[swapped.rows[0][0],swapped.rows[0][1]]=[swapped.rows[0][1],swapped.rows[0][0]];
  assert.throws(()=>buildScheduleStorage([swapped]),/columns/);assert.throws(()=>swapped.service.getProjectList(),/字段/);
  assert.throws(()=>buildScheduleStorage([s,{title:'HW milestone mapping',rows:[...DEFAULT_HW_MAPPING,['EVT','evb','EVB','EVB CWV']]}]),/Ambiguous/);
});
test('same names never merge distinct saved records or silently delete their data',()=>{
  const s=source();s.service.saveGanttProject('two','Template',JSON.stringify(plan()));
  assert.equal(s.service.getProjectList().length,2);
  s.service.saveGanttProject('two','Template','{"timelines":[]}', '',1);
  assert.deepEqual(JSON.parse(s.service.loadGanttProject('one').gantt_json),plan());
  assert.equal(s.service.getProjectList().length,2);
});
test('refresh clears obsolete detail rows and expands grids; mapping is preserved',()=>{
  const s=source(),previous={title:'Schedule milestones',id:2,rows:[[...STORAGE_HEADERS['Schedule milestones']],...Array.from({length:19},()=>[])],rowCount:20,columnCount:2};
  const requests=scheduleStorageRequests([s,previous],new Set([1,2]));
  const grid=requests.find(r=>r.updateSheetProperties)?.updateSheetProperties.properties.gridProperties;
  assert.ok(grid.rowCount>=100);assert.equal(grid.columnCount,15);
  const update=requests.find(r=>r.updateCells?.range.sheetId===2).updateCells;
  assert.equal(update.range.endRowIndex,20);assert.equal(update.rows.length,5);
  assert.ok(requests.every(r=>!r.updateCells||r.updateCells.rows.every(row=>row.values.every(cell=>!cell.userEnteredValue.formulaValue))));
});
test('HW identity survives renaming a Main point and explicit unmapping remains available',()=>{
  const s=source(),out=buildScheduleStorage([s]);
  const p=plan();p.timelines[0].milestones[0].name='Important gate';
  s.service.saveGanttProject('one','Template',JSON.stringify(p),'',1);
  const previous={title:'Schedule milestones',rows:out['Schedule milestones']};
  assert.equal(objects(buildScheduleStorage([s,previous])['Schedule milestones'])[0].hw_milestone_code,'pel_exit');
  p.timelines[0].milestones[0].hwMilestoneCode=null;
  s.service.saveGanttProject('one','Template',JSON.stringify(p),'',2);
  assert.equal(objects(buildScheduleStorage([s,previous])['Schedule milestones'])[0].hw_milestone_code,'');
});
test('project-specific Main fields support arbitrary labels, duplicates, order changes, additions and removals without mixing dates',()=>{
  const a=plan(),b=plan();
  a.settings.roadmapProject='Project A';b.settings.roadmapProject='Project B';
  a.timelines[0].milestones=[{id:'gate-A',name:'Custom checkpoint',date:'2027-02-01',cwvDate:'2027-02-04'},{id:'gate-B',name:'Custom checkpoint',date:'2027-03-01'}];
  b.timelines[0].milestones=[{id:'gate-A',name:'Different gate',date:'2028-04-01'}];
  const first=source(a),second=source(b);second.rows[1][1]='two';
  const view=()=>objects(buildScheduleStorage([first,second])['Schedule milestones']).filter(p=>p.timeline_role==='main');
  let rows=view();assert.equal(rows.length,3);assert.equal(new Set(rows.map(p=>JSON.stringify([p.record_key,p.milestone_id]))).size,3);
  assert.deepEqual(rows.map(p=>p.hw_milestone_code),['','','']);
  a.timelines[0].milestones.reverse();a.timelines[0].milestones[1].name='Renamed gate';
  first.service.saveGanttProject('one','Template',JSON.stringify(a),'',1);
  rows=view();assert.deepEqual(rows.slice(0,2).map(p=>p.milestone_id),['gate-B','gate-A']);
  assert.equal(rows[1].por_date,'2027-02-01');assert.equal(rows[1].cwv_date,'2027-02-04');assert.equal(rows[2].por_date,'2028-04-01');
  a.timelines[0].milestones.shift();a.timelines[0].milestones.push({id:'new',name:'Launch review',date:null});
  first.service.saveGanttProject('one','Template',JSON.stringify(a),'',2);
  rows=view();assert.deepEqual(rows.slice(0,2).map(p=>p.milestone_id),['gate-A','new']);assert.equal(rows[0].cwv_date,'2027-02-04');assert.equal(rows[1].por_date,'');
});
