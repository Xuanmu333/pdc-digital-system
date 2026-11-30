import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const hook = registerHooks({ resolve(s,c,next) { if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`,c); return next(s,c); } });
const { syncProjectMaster, renameUnifiedProject, validateProjectName } = await import('../src/lib/project-master.ts');
const { renameProjectCells, renameComponentProjectSettings } = await import('../src/lib/project-rename-model.ts');
const { importRoadmapMatrix, changeRoadmap } = await import('../src/lib/roadmap-database-model.ts');
hook.deregister();
const empty = () => ({ projects: [], schedules: [] });
const roadmap = () => { let id=0; return importRoadmapMatrix([['',2027],['','Jan'],[999,'Mario_27\nMiata_27'],[499,'Shanghai_27']],()=>`id-${++id}`); };

test('new Roadmap names are persisted once with stable IDs',()=>{
 const data=empty(), source=roadmap();
 assert.equal(syncProjectMaster(data,source).added,3);
 assert.deepEqual(data.projects.map(row=>row.project_id),source.projects.map(row=>row.project_id));
 assert.equal(syncProjectMaster(data,source).added,0);
 assert.ok(data.projects.every(row=>row.lifecycle_status==='active'));
});
test('Cancel completes; Restore activates; unrelated saves preserve manual Complete',()=>{
 const data=empty(), original=roadmap(); syncProjectMaster(data,original);
 const cancelled=changeRoadmap(original,{action:'setCell',price:'999',month:'2027-01',value:'~~Mario_27~~\nMiata_27'},()=>assert.fail('no new IDs expected'));
 assert.equal(syncProjectMaster(data,cancelled,original).completed,1);
 const project=data.projects.find(row=>row.project_name==='Mario_27');
 assert.equal(project.lifecycle_status,'complete');
 const restored=changeRoadmap(cancelled,{action:'setCell',price:'999',month:'2027-01',value:'Mario_27\nMiata_27'},()=>assert.fail('no new IDs expected'));
 assert.equal(syncProjectMaster(data,restored,cancelled).restored,1);
 assert.equal(project.lifecycle_status,'active');
 project.lifecycle_status='complete';
 syncProjectMaster(data,restored,restored);
 assert.equal(project.lifecycle_status,'complete');
});
test('Cancel and Restore cover all placements',()=>{
 let n=0, source=roadmap();
 source=changeRoadmap(source,{action:'setCell',price:'499',month:'2027-01',value:'Mario_27\nShanghai_27'},()=>`extra-${++n}`);
 source=changeRoadmap(source,{action:'setCell',price:'999',month:'2027-01',value:'~~Mario_27~~\nMiata_27'},()=>assert.fail());
 const id=source.projects.find(row=>row.project_name==='Mario_27').project_id;
 assert.ok(source.entries.filter(row=>row.project_id===id).every(row=>row.is_cancelled));
 source=changeRoadmap(source,{action:'setCell',price:'999',month:'2027-01',value:'Mario_27\nMiata_27'},()=>assert.fail());
 assert.ok(source.entries.filter(row=>row.project_id===id).every(row=>!row.is_cancelled));
});
test('rename preserves project, report and schedule IDs and historical bodies',()=>{
 const data=empty();syncProjectMaster(data,roadmap());const project=data.projects[0];const id=project.project_id;
 data.schedules=[{schedule_id:'old-opaque-id',project_id:id,record_type:'project',schedule_name:'Mario_27',settings_json:JSON.stringify({roadmapProject:'Mario_27',other:'keep'}),revision:2}];
 data.report_versions=[{project_id:id,report_version_id:'report-id',week_start:'2026-10-26'}];
 data.summary_blocks=[{body:'Mario_27 original report text'}];
 const history=JSON.stringify([data.report_versions,data.summary_blocks]);
 renameUnifiedProject(data,'Mario_27','New_27');
 assert.equal(project.project_id,id);assert.equal(project.project_name,'New_27');
 assert.equal(data.schedules[0].schedule_id,'old-opaque-id');assert.equal(data.schedules[0].revision,3);
 assert.equal(JSON.parse(data.schedules[0].settings_json).roadmapProject,'New_27');
 assert.equal(JSON.stringify([data.report_versions,data.summary_blocks]),history);
 assert.throws(()=>renameUnifiedProject(data,'New_27','MIATA27'),/already exists/);
 assert.throws(()=>validateProjectName('~~Bad~~'));
 assert.throws(()=>validateProjectName('A\nB'));
});
test('only project columns change; compact Manufacture names match; IDs and prose do not',()=>{
 const rows=[['ID','Project','Notes'],[10,'MARIO27','Mario_27 has an issue'],[11,'Mario_270','unchanged']];
 const changes=renameProjectCells('book','Weekly Report',rows,['Project'],'Mario_27','New_27',true);
 assert.deepEqual(changes,[{spreadsheetId:'book',range:"'Weekly Report'!B2",before:'MARIO27',after:'New_27'}]);
});
test('saved component project selections, KPI filters and card order follow the rename',()=>{
 assert.equal(renameComponentProjectSettings('Overview Default Projects','["Mario_27"]','Mario_27','New_27'),'["New_27"]');
 assert.equal(renameComponentProjectSettings('Overview KPI Rules','[{"column":"Project","value":"Mario_27"}]','Mario_27','New_27'),'[{"column":"Project","value":"New_27"}]');
 const scope=JSON.stringify([['Project'],['Project','Standard Name'],'Mario_27']);
 const result=JSON.parse(renameComponentProjectSettings('Card Order',JSON.stringify({[scope]:['Mario_27 · Standard A']}),'Mario_27','New_27'));
 assert.deepEqual(result,{[JSON.stringify([['Project'],['Project','Standard Name'],'New_27'])]:['New_27 · Standard A']});
});

const source=ts.transpileModule(readFileSync(new URL('../src/lib/project-rename-store.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};runInNewContext(source,{exports,require:()=>({}),process:{env:{}},Promise,Set,JSON});
test('rename retry skips already saved cells and verifies the result',async()=>{
 const cells={a:'Old',b:'New'};let writes=0;
 const sheets={spreadsheets:{values:{batchGet:async({ranges})=>({data:{valueRanges:ranges.map(range=>({values:[[cells[range]]]}))}}),batchUpdate:async({requestBody})=>{writes++;for(const item of requestBody.data)cells[item.range]=item.values[0][0];}}}};
 const changes=['a','b'].map(range=>({spreadsheetId:'book',range,before:'Old',after:'New'}));
 await exports.applyProjectNamePatches(sheets,changes);assert.equal(writes,1);assert.deepEqual(cells,{a:'New',b:'New'});
 await exports.applyProjectNamePatches(sheets,changes);assert.equal(writes,1);
 cells.a='Someone else edited';await assert.rejects(exports.applyProjectNamePatches(sheets,changes),/conflicting cells/);assert.equal(writes,1);
});
test('UI no longer deletes or silently renames existing project identities',()=>{
 const page=readFileSync(new URL('../src/app/roadmap/page.tsx',import.meta.url),'utf8');
 assert.ok(!page.includes('× Delete project'));assert.ok(page.includes('Edit project'));assert.ok(page.includes('action: "renameProject"'));
 assert.ok(page.includes('Save pending Roadmap changes before renaming.'));assert.ok(page.includes('readOnly={lockedProjectSlots[index] ?? false}'));
});

test('a persisted Restore intent survives a failed Product Status write and a process restart',async()=>{
 const queueSource=ts.transpileModule(readFileSync(new URL('../src/lib/roadmap-project-sync.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const rows=[['project_id','project_name','is_cancelled','restore_requested'],['stable-id','Mario_27',false,true]];
 const data={projects:[{project_id:'stable-id',project_name:'Mario_27',lifecycle_status:'complete'}],schedules:[]};
 let fail=true,clears=0;
 const sheets={spreadsheets:{get:async()=>({data:{sheets:[{properties:{title:'project_sync_queue'}}]}}),values:{get:async()=>({data:{values:rows}}),clear:async()=>{clears++;rows.splice(1);}}}};
 const createProcess=()=>{const exports={};runInNewContext(queueSource,{exports,structuredClone,require:()=>({synchronizeRoadmapProjects:async(after,before)=>{if(fail)throw new Error('network unavailable');return syncProjectMaster(data,after,before);}})});return exports;};
 await assert.rejects(createProcess().drainProjectSync(sheets,'book'),/network unavailable/);
 assert.equal(rows.length,2);assert.equal(clears,0);assert.equal(data.projects[0].lifecycle_status,'complete');
 fail=false;await createProcess().drainProjectSync(sheets,'book');
 assert.equal(data.projects[0].lifecycle_status,'active');assert.equal(rows.length,1);assert.equal(clears,1);
});
