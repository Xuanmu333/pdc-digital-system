import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const hook = registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const dependencies = {};
dependencies['./sync-standard-schedule-records']=await import('../src/lib/sync-standard-schedule-records.ts');
for (const name of ['project-table-read', 'read-cache', 'unified-database-model', 'schedule-dashboard', 'standard-milestone-library', 'schedule-generator-model', 'schedule-main', 'project-master', 'schedule-dashboard-revision']) dependencies[`./${name}`] = await import(`../src/lib/${name}.ts`);
dependencies['./project-rename-store'] = { assertProjectWritesAvailable: async () => {} };
hook.deregister();
const model = dependencies['./unified-database-model'];
const source = ts.transpileModule(readFileSync(new URL('../src/lib/unified-database-store.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture() {
  const data = model.emptyDatabase(); data.database_meta.push({schema_version:1,revision:1,library_revision:1});
  const grids = Object.fromEntries(model.databaseTables.map(table => [table, [model.DATABASE_COLUMNS[table], ...data[table].map(row => model.DATABASE_COLUMNS[table].map(field => row[field] ?? ''))]]));
  const sizes = Object.fromEntries(model.databaseTables.map(table => [table, 2]));
  const calls = {reads:0,writes:[]}; let uuid = 0;
  const api = {spreadsheets:{values:{batchGet:async({ranges})=>{calls.reads++; (calls.ranges??=[]).push([...ranges]); return {data:{valueRanges:ranges.map(range=>{const [table,part]=range.replaceAll("'","").split('!');return {values:structuredClone(part==='1:1'?[grids[table][0]]:part==='A2:A'?grids[table].slice(1).map(r=>r.slice(0,1)):/^\d+:\d+$/.test(part)?grids[table].slice(Number(part.split(':')[0])-1,Number(part.split(':')[1])):/^A:[A-Z]$/.test(part)?grids[table].map(row=>row.slice(0,part.at(-1).charCodeAt(0)-64)):grids[table])}})}};}},
    get:async()=>({data:{sheets:model.databaseTables.map(table=>({properties:{sheetId:model.databaseSheetId(table),gridProperties:{rowCount:sizes[table]}}}))}}),
    batchUpdate:async({requestBody})=>{calls.writes.push(requestBody.requests); for(const request of requestBody.requests){
      if(request.appendDimension){const r=request.appendDimension; sizes[model.databaseTables[r.sheetId-3000]]+=r.length;}
      if(request.updateCells){const r=request.updateCells, table=model.databaseTables[r.range.sheetId-3000]; assert.ok(r.range.endRowIndex<=sizes[table]);
        r.rows.forEach((row,index)=>{grids[table][r.range.startRowIndex+index]=row.values.map(cell=>Object.values(cell.userEnteredValue)[0]);});}
    } return {data:{}};}}};
  api.spreadsheets.values.batchGetByDataFilter=async({requestBody})=>({data:{valueRanges:requestBody.dataFilters.map(f=>({dataFilters:[f],valueRange:{values:grids[model.databaseTables[f.gridRange.sheetId-3000]].slice(f.gridRange.startRowIndex,f.gridRange.endRowIndex)}}))}});
  const env={PDC_DATABASE_ID:'isolated-test'};
  const exports={};
  runInNewContext(source,{exports,process:{env},structuredClone,setTimeout,clearTimeout,require:name=>name==='node:crypto'?{randomUUID:()=>`uuid-${++uuid}`} : name==='googleapis'?{google:{sheets:()=>api,auth:{GoogleAuth:class {}}}} : dependencies[name]});
  return {store:exports,calls,env,grids};
}
const plan=()=>dependencies['./schedule-generator-model'].readPlan({settings:{roadmapProject:'Test'},timelines:[],holidays:[]});
test('library save repairs stored aliases and dependencies together, or leaves every table untouched',async()=>{
  for(const conflict of [false,true]){
    const {store,grids,calls}=fixture(),name='Santos_26',field='SW IoT:SR4';
    const categories=['Main','Camera','SW Phone','SW IoT'];
    const fields=Object.fromEntries(categories.map(c=>[c,c==='SW IoT'?['SQR4']:[]]));
    const ids=Object.fromEntries(categories.map(c=>[c,c==='SW IoT'?[{id:field}]:[]]));
    grids.standard_fields.push([field,'SW IoT',0,'SR4 Exit',false,'','["SQR4 Exit"]']);
    const milestones=[{id:'old',name:'SR4 Exit',standardFieldId:field,date:conflict?'2026-07-21':null,scheduleExcluded:true},
      {id:'dated',name:'SQR4 Exit',date:'2026-07-22',cwvDate:'2026-09-18',scheduleExcluded:true},{id:'other',name:'Custom',date:null}];
    const draft={settings:{productCategory:'IoT',roadmapProject:name},timelines:[{id:'sw',name:'SW IoT',scheduleDomain:'SW',milestones},
      {id:'copy',name:'SW copy',independentCopy:true,milestones:[{id:'free',name:'SR4 Exit',date:'2026-07-01'}]}],
      generator:{version:1,connections:[{id:'link',source:'dated',target:'other',offset:1}]}};
    await store.executeUnifiedSchedule('saveGanttProject',[],'test',{project:name,json:JSON.stringify(draft),baseVersion:0});
    const before=structuredClone(grids),writes=calls.writes.length;
    if(conflict){
      await assert.rejects(store.saveUnifiedLibrary(fields,1,ids),/Santos_26.*SW IoT.*SQR4.*POR/);
      assert.deepEqual(grids,before);assert.equal(calls.writes.length,writes);continue;
    }
    await store.saveUnifiedLibrary(fields,1,ids);
    assert.equal(calls.writes.length,writes+1);
    const nodes=grids.milestones.slice(1).filter(r=>r[5]===field);
    assert.equal(nodes.length,1);assert.deepEqual(nodes[0].slice(6,9),['SQR4','2026-07-22','2026-09-18']);
    assert.deepEqual(grids.milestones.find(r=>r[1]==='free').slice(5,8),['','SR4 Exit','2026-07-01']);
    assert.equal(grids.dependencies[1][4],nodes[0][1]);assert.equal(grids.schedules[1][4],2);
    const second=await store.saveUnifiedLibrary(fields,2,ids);assert.equal(second.version,2);assert.equal(grids.schedules[1][4],2);assert.equal(calls.writes.length,writes+1);
  }
});
test('concurrent saves serialize and reject stale versions; unchanged reads share one snapshot',async()=>{
  const {store,calls}=fixture();
  await Promise.all([store.readUnifiedDashboard(),store.readUnifiedLibrary(),store.readUnifiedVersions('Test')]);
  assert.equal(calls.reads,3); assert.ok(!calls.ranges.flat().includes("'milestones'"));
  await store.readUnifiedLibrary(); assert.equal(calls.reads,3);
  const request={project:'Test',baseVersion:0,json:JSON.stringify(plan())};
  const results=await Promise.all([store.executeUnifiedSchedule('saveGanttProject',[],'test',request),store.executeUnifiedSchedule('saveGanttProject',[],'test',request)]);
  assert.equal(results[0].version,1); assert.equal(results[1].conflict,true); assert.equal(calls.writes.length,1);
  const restored=await store.executeUnifiedSchedule('loadGanttProject',[],'test',{project:'Test',baseVersion:0}); assert.equal(restored.plan.settings.roadmapProject,'Test');
});
test('overview reads compact phase data and a single project read keeps all its details without loading another plan',async()=>{
  const {store,calls}=fixture();
  for (const name of ['Test','Other']){
    const draft={settings:{roadmapProject:name},timelines:[
      {id:1,name:'Main',isMain:true,milestones:[{id:1,name:'EVT',date:'2026-05-01',cwvDate:'2026-05-03',note:'full editor note'},{id:2,name:'PVT',date:'2026-08-01',cwvDate:null}]},
      {id:2,name:'Camera',milestones:[{id:3,name:'Camera Gate',cwvDate:'2026-10-01'}]},
    ]};
    assert.ok((await store.executeUnifiedSchedule('saveGanttProject',[],'test',{project:name,baseVersion:0,json:JSON.stringify(draft)})).ok);
  }
  calls.ranges.length=0;
  const phases=await store.executeUnifiedSchedule('getProjectList',[],'test',{project:'',baseVersion:0,all:true,phasesOnly:true});
  const main=JSON.parse(phases.find(r=>r.project_name==='Test').gantt_json).timelines;
  assert.deepEqual(main.map(t=>[t.name,t.milestones.map(p=>p.name)]),[['Main',['EVT']]]);
  assert.ok(calls.ranges.flat().includes("'milestones'!A:L"));
  calls.ranges.length=0;
  const {plan}=await store.executeUnifiedSchedule('loadGanttProject',[],'test',{project:'Test',baseVersion:0});
  assert.equal(plan.timelines[0].milestones[0].note,'full editor note');
  assert.equal(plan.timelines[0].milestones[1].name,'PVT');assert.equal(plan.timelines[1].name,'Camera');
  assert.ok(calls.ranges.flat().includes('milestones!2:4'));
  assert.ok(!calls.ranges.flat().includes("'milestones'"));
});
test('weekly sections write atomically and preserve history without moving W44 to W45',async()=>{
  const {store,calls,grids}=fixture();
  await store.saveUnifiedVersions('Test','2026-10-26',[{sheet:'HW Heatmap',record:{Display:'low'}},{sheet:'HW Issues',record:{Schedule:'Old content'}}]);
  assert.equal(calls.writes.length,1);
  await store.saveUnifiedVersions('Test','2026-11-02',[{sheet:'HW Heatmap',record:{Display:'high'}}]);
  const versions=await store.readUnifiedVersions('Test');
  assert.equal(versions['HW Heatmap']['2026-10-26'].Display,'low'); assert.equal(versions['HW Heatmap']['2026-11-02'].Display,'high');
  assert.equal(versions['HW Issues']['2026-10-26'].Schedule,'Old content'); assert.equal(versions['HW Issues']['2026-11-02'],undefined);
  await store.saveUnifiedVersions('Test','2026-11-02',[{sheet:'HW Heatmap',record:{Display:'middle'}}]);
  assert.equal(grids.report_versions.length,5);
  assert.equal((await store.readUnifiedVersions('Test'))['HW Heatmap']['2026-11-02'].Display,'middle');
  const dashboard=await store.readUnifiedDashboard(); assert.equal(dashboard['HW Heatmap'].Test,undefined);
});
test('metadata is retained; stale live-report clients fail explicitly instead of losing edits',async()=>{
  const {store,calls,env}=fixture();
  await store.setUnifiedMetadata([{sheet:'HW Schedule',project:'Test',field:'Phase',value:'Complete'}]);
  assert.equal((await store.readUnifiedDashboard())['HW Schedule'].Test.Phase,'Complete');
  await assert.rejects(store.setUnifiedMetadata([{sheet:'HW Heatmap',project:'Test',field:'Display',value:'high'}]),/refresh/);
  assert.equal(calls.writes.length,1);
  env.PDC_SCHEDULE_READ_ONLY='1'; await assert.rejects(store.setUnifiedMetadata([]),/maintenance/);
});
test('template force overwrite, rename, delete and version conflict match existing contracts',async()=>{
  const {store}=fixture(); const args=['template','Example',JSON.stringify(plan()),'',0,false];
  assert.equal((await store.executeUnifiedSchedule('saveGanttProject',args,'test')).project_version,1);
  assert.equal((await store.executeUnifiedSchedule('saveGanttProject',args,'test')).conflict,true);
  assert.equal((await store.executeUnifiedSchedule('saveGanttProject',[...args.slice(0,5),true],'test')).project_version,2);
  await store.executeUnifiedSchedule('renameProject',['template','Renamed'],'test');
  assert.equal((await store.executeUnifiedSchedule('getProjectList',[],'test'))[0].project_name,'Renamed');
  await store.executeUnifiedSchedule('deleteProject',['template'],'test');
  assert.equal((await store.executeUnifiedSchedule('getProjectList',[],'test')).length,0);
});
test('unchanged data produces no writes and date clear is a typed empty cell',()=>{
  const {store}=fixture(), before=model.emptyDatabase(); before.milestones=[{schedule_id:'s',milestone_id:'m',cwv_date:'2026-11-02'}];
  assert.equal(store.databaseChanges(before,before).length,0);
  const after=structuredClone(before); after.milestones[0].cwv_date=''; const changes=store.databaseChanges(before,after);
  assert.equal(changes.length,1); assert.equal(changes[0].updateCells.rows[0].values[model.DATABASE_COLUMNS.milestones.indexOf('cwv_date')].userEnteredValue.stringValue,'');
});
