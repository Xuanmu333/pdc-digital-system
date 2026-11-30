import './lib/pdc-maintenance-env.mjs';
// Read-only preview by default. Apply only after the unified backend serves production.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
import {google} from 'googleapis';
import {ScheduleSheet} from '../src/lib/schedule-generate-sheet.ts';
import {createScheduleService} from '../src/lib/schedule-generate-legacy.js';
import {readScheduleRows} from '../src/lib/schedule-template-store.ts';
import {readPlan,serializePlan} from '../src/lib/schedule-generator-model.ts';
import {splitRoadmapCellProjects} from '../src/lib/roadmap-projects.ts';
const hook=registerHooks({resolve(s,c,next){if(['./schedule-dashboard','./schedule-template-store','./schedule-generator-model'].includes(s)&&/\/(schedule-storage|schedule-main)\.ts$/.test(c.parentURL||''))return next(s+'.ts',c);return next(s,c);}});
const {hardwareRecords,mergeHardwareMain,mainTimeline}=await import('../src/lib/schedule-main.ts');
const {buildScheduleStorage,scheduleStorageRequests,STORAGE_HEADERS}=await import('../src/lib/schedule-storage.ts');hook.deregister();
const apply=process.argv.includes('--apply'),releaseDir=process.argv.find(s=>s.startsWith('--release-dir='))?.slice(14);
const database=process.env.SCHEDULE_GENERATE_SPREADSHEET_ID||'1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM',hwDatabase=process.env.SCHEDULE_SPREADSHEET_ID;
const sheets=google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:[apply?'https://www.googleapis.com/auth/spreadsheets':'https://www.googleapis.com/auth/spreadsheets.readonly']})});
const names=['ganttData','Schedule overview',...Object.keys(STORAGE_HEADERS)];
async function values(id,title){const {data}=await sheets.spreadsheets.values.get({spreadsheetId:id,range:`'${title}'`,valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});return data.values||[];}
async function snapshot(){
 const [{data:meta},hw,roadmap]=await Promise.all([sheets.spreadsheets.get({spreadsheetId:database,fields:'sheets.properties'}),values(hwDatabase,'HW Schedule'),values(process.env.ROADMAP_SPREADSHEET_ID,'Roadmap')]);
 const selected=meta.sheets.filter(s=>names.includes(s.properties.title));
 const {data:cells}=await sheets.spreadsheets.values.batchGet({spreadsheetId:database,ranges:selected.map(s=>`'${s.properties.title}'`),valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:'SERIAL_NUMBER'});
 const tables=selected.map(({properties:p},i)=>({title:p.title,id:p.sheetId,rowCount:p.gridProperties.rowCount,columnCount:p.gridProperties.columnCount,rows:cells.valueRanges[i].values||[]}));
 return {tables,properties:meta.sheets.map(s=>s.properties),hw,roadmap};
}
async function compatibleRelease(){
 assert.ok(releaseDir,'Pass --release-dir after deploying the unified backend.');
 const release=JSON.parse(await fs.readFile(path.join(releaseDir,'release.json'),'utf8')),manifest=JSON.parse(await fs.readFile(path.join(releaseDir,'manifest.json'),'utf8'));
 assert.ok(release.verified&&release.trafficPercent===100,'Unified backend must serve all production traffic.');
 for(const file of ['src/lib/schedule-main.ts','src/lib/schedule-generate.ts','src/app/api/schedule-main/route.ts','src/app/api/schedule-dashboard/route.ts'])assert.equal(manifest[file],createHash('sha256').update(await fs.readFile(new URL('../'+file,import.meta.url))).digest('hex'),'Release does not contain the tested unified backend.');
 const cloud=JSON.parse(execFileSync(fileURLToPath(new URL('../../.tools/bin/gcloud',import.meta.url)),['run','services','describe','pdc-program-management','--project=pdc-digital-system','--region=asia-east1','--format=json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
 assert.equal(cloud.status.latestReadyRevisionName,release.revision);assert.equal(cloud.status.traffic.filter(t=>t.revisionName===release.revision).reduce((n,t)=>n+(t.percent||0),0),100);assert.ok(cloud.spec.template.spec.containers[0].image.endsWith('@'+release.digest));
 return release.revision;
}
const trim=rows=>rows.map(row=>{const copy=[...row];while(copy.at(-1)==='')copy.pop();return copy;});
try{
 const revision=apply?await compatibleRelease():null,before=await snapshot(),hardware=hardwareRecords(before.hw);
 const roadmap=new Set(before.roadmap.slice(2).flatMap(row=>row.slice(1).flatMap(splitRoadmapCellProjects)));
 const source=before.tables.find(s=>s.title==='Schedule overview');assert.ok(source,'Missing Schedule overview source.');
 assert.equal(source.rows[0].length,16,'Unexpected project storage layout.');
 const adapter=new ScheduleSheet(source.id,structuredClone(source.rows));
 const service=createScheduleService({openById:()=>({getSheetByName:()=>adapter})},{getActiveUser:()=>({getEmail:()=> 'schedule-overview@internal.invalid'})},database);
 const existing=readScheduleRows(source.rows),visible=service.getProjectList();assert.equal(visible.length,existing.length,'Project records require ownership review.');
 const changes=[],conflicts=[];let empty=0;
 for(const [project,record]of Object.entries(hardware)){
  if(!Object.entries(record).some(([field,value])=>!['Project','Status','Phase','Owner'].includes(field)&&value)){empty++;continue;}
  assert.ok(roadmap.has(project),`HW project is not in Roadmap: ${project}.`);
  const id=`schedule-overview:${project}`,stored=existing.find(r=>r.id===id),original=stored?readPlan(JSON.parse(stored.json)):null;
  // Never import legacy dates again after the first cutover, including deliberately cleared dates.
  if(original?.settings.hwMainImportedVersion===1)continue;
  const merged=mergeHardwareMain(project,record,original);
  merged.plan.settings.hwMainImportedVersion=1;
  if(merged.conflicts.length)assert.equal(project,'Parker_27','Unexpected conflicts outside the authorized Parker project.');
  conflicts.push(...merged.conflicts.map(c=>({project,...c,chosen:c.generator})));
  if(original){
   assert.deepEqual(merged.plan.timelines.filter(l=>l.id!==mainTimeline(merged.plan).id),original.timelines.filter(l=>l.id!==mainTimeline(original)?.id),'Other timelines changed.');
   assert.deepEqual(merged.plan.generator,original.generator,'Connections changed.');
   if(serializePlan(merged.plan)===serializePlan(original))continue;
  }
  const result=service.saveGanttProject(id,project,serializePlan(merged.plan),'',stored?.version??0,false);assert.equal(result.ok,true);
  changes.push({project,created:!stored,version:result.project_version,mainMilestones:mainTimeline(merged.plan).milestones.length});
 }
 const inputs=before.tables.map(s=>s.title===source.title?{...s,rows:adapter.rows}:s),tables=buildScheduleStorage(inputs);
 const summary={readOnly:!apply,hardwareProjects:Object.keys(hardware).length,unchangedEmptyProjects:empty,created:changes.filter(c=>c.created).length,updated:changes.filter(c=>!c.created).length,projectSchedulesAfter:readScheduleRows(adapter.rows).length,conflictPolicy:'Parker Generator / Schedule overview wins for POR and CWV',resolvedConflicts:conflicts.length,cfLeTaIncluded:true,otherTimelinesPreserved:true,sourceHwUnchanged:true,templatesUnchanged:true,changes,conflicts,applied:false};
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-hw-main-migration-'));await fs.chmod(root,0o700);await fs.writeFile(path.join(root,'before.json'),JSON.stringify(before),{mode:0o600});await fs.writeFile(path.join(root,'preview.json'),JSON.stringify(summary,null,2),{mode:0o600});await fs.writeFile('/private/tmp/pdc-hw-main-migration-path',root);
 if(apply&&changes.length){
  assert.deepEqual(await snapshot(),before,'Data changed during preparation. Retry from a fresh preview.');
  const stamp=new Date().toISOString().replace(/[-:.TZ]/g,''),{data:hwMeta}=await sheets.spreadsheets.get({spreadsheetId:hwDatabase,fields:'sheets.properties'});
  const hwProps=hwMeta.sheets.find(s=>s.properties.title==='HW Schedule').properties,hwBackup=`Backup HW Main ${stamp}`;
  const saved=await sheets.spreadsheets.batchUpdate({spreadsheetId:hwDatabase,requestBody:{requests:[{duplicateSheet:{sourceSheetId:hwProps.sheetId,newSheetName:hwBackup}}]}});
  await sheets.spreadsheets.batchUpdate({spreadsheetId:hwDatabase,requestBody:{requests:[{updateSheetProperties:{properties:{sheetId:saved.data.replies[0].duplicateSheet.properties.sheetId,hidden:true},fields:'hidden'}}]}});
  assert.deepEqual(await values(hwDatabase,hwBackup),before.hw,'HW backup does not match source.');
  const used=new Set(before.properties.map(p=>p.sheetId)),backups=before.tables.filter(s=>['ganttData','Schedule overview','Schedule records','Schedule milestones'].includes(s.title)).map((s,i)=>{let id=878000000+i;while(used.has(id))id++;used.add(id);return {source:s.title,sourceId:s.id,id,title:`Backup HW Main ${stamp} ${i+1}`};});
  const requests=backups.flatMap(b=>[{duplicateSheet:{sourceSheetId:b.sourceId,newSheetId:b.id,newSheetName:b.title}},{updateSheetProperties:{properties:{sheetId:b.id,hidden:true},fields:'hidden'}}]);
  requests.push(...adapter.requests,...scheduleStorageRequests(inputs,used,tables));
  assert.deepEqual((await snapshot()).tables,before.tables,'Project data changed; no project migration performed.');assert.deepEqual(await values(hwDatabase,'HW Schedule'),before.hw,'HW dates changed during preparation.');
  await sheets.spreadsheets.batchUpdate({spreadsheetId:database,requestBody:{requests}});
  const after=await snapshot();assert.deepEqual(after.hw,before.hw);assert.deepEqual(after.tables.find(s=>s.title==='ganttData').rows,before.tables.find(s=>s.title==='ganttData').rows);assert.deepEqual(after.tables.find(s=>s.title===source.title).rows,trim(adapter.rows));
  for(const [title,rows]of Object.entries(tables))assert.deepEqual(after.tables.find(s=>s.title===title).rows,trim(rows),`Index read-back differs: ${title}.`);
  for(const b of backups)assert.deepEqual(await values(database,b.title),before.tables.find(s=>s.title===b.source).rows,'Backup differs.');
  Object.assign(summary,{applied:true,verified:true,revision,backupTabs:[hwBackup,...backups.map(b=>b.title)]});await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(summary,null,2),{mode:0o600});
 }
 console.log(JSON.stringify({...summary,changes:undefined,conflicts:undefined},null,2));
}catch(error){console.error(error instanceof assert.AssertionError?error.message.split('\n')[0]:`HW Main migration failed (${error.code||error.status||error.name}).`);process.exitCode=1;}
