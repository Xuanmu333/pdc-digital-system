import './lib/pdc-maintenance-env.mjs';
// Dry-run first. A verified compatible Cloud Run release is required before --apply.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
import {google} from 'googleapis';
import {readScheduleRows,sharedTemplateRows,TEMPLATE_HEADERS} from '../src/lib/schedule-template-store.ts';
const hook=registerHooks({resolve(specifier,context,next){
 if(['./schedule-dashboard','./schedule-template-store'].includes(specifier)&&context.parentURL?.endsWith('/schedule-storage.ts'))return next(`${specifier}.ts`,context);
 return next(specifier,context);
}});
const {buildScheduleStorage,scheduleStorageRequests,STORAGE_HEADERS}=await import('../src/lib/schedule-storage.ts');
hook.deregister();
const apply=process.argv.includes('--apply');
const releaseDir=process.argv.find(arg=>arg.startsWith('--release-dir='))?.slice('--release-dir='.length);
const spreadsheetId=process.env.SCHEDULE_GENERATE_SPREADSHEET_ID||'1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM';
const client=google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:[apply?'https://www.googleapis.com/auth/spreadsheets':'https://www.googleapis.com/auth/spreadsheets.readonly']})});
const titles=['ganttData','Schedule overview',...Object.keys(STORAGE_HEADERS)];
const trim=rows=>rows.map(row=>{const copy=[...row];while(copy.at(-1)==='')copy.pop();return copy;});
async function snapshot(){
 const {data}=await client.spreadsheets.get({spreadsheetId,fields:'sheets.properties,namedRanges'});
 const selected=data.sheets.filter(s=>titles.includes(s.properties.title));
 const {data:cells}=await client.spreadsheets.values.batchGet({spreadsheetId,ranges:selected.map(s=>`'${s.properties.title}'`),valueRenderOption:'UNFORMATTED_VALUE'});
 const sheets=selected.map(({properties:p},i)=>({title:p.title,id:p.sheetId,rowCount:p.gridProperties.rowCount,columnCount:p.gridProperties.columnCount,rows:cells.valueRanges[i].values||[]}));
 return {sheets,properties:data.sheets.map(s=>s.properties),namedRanges:data.namedRanges||[]};
}
async function compatibleRelease(){
 assert.ok(releaseDir,'Pass --release-dir for a verified compatible deployment.');
 const release=JSON.parse(await fs.readFile(path.join(releaseDir,'release.json'),'utf8'));
 const manifest=JSON.parse(await fs.readFile(path.join(releaseDir,'manifest.json'),'utf8'));
 assert.ok(release.verified&&release.trafficPercent===100,'The compatible release must serve all production traffic.');
 for(const file of ['src/lib/schedule-template-store.ts','src/lib/schedule-generate.ts','src/lib/schedule-storage.ts']){
  const sha=createHash('sha256').update(await fs.readFile(new URL('../'+file,import.meta.url))).digest('hex');
  assert.equal(manifest[file],sha,'Release does not contain this verified compatibility implementation.');
 }
 const cloud=JSON.parse(execFileSync(fileURLToPath(new URL('../../.tools/bin/gcloud',import.meta.url)),['run','services','describe','pdc-program-management','--project=pdc-digital-system','--region=asia-east1','--format=json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}));
 assert.equal(cloud.status.latestReadyRevisionName,release.revision,'Production revision changed.');
 assert.equal(cloud.status.traffic.filter(t=>t.revisionName===release.revision).reduce((n,t)=>n+(t.percent||0),0),100,'Old runtime still receives production traffic.');
 assert.ok(cloud.spec.template.spec.containers[0].image.endsWith('@'+release.digest),'Production image differs from verified release.');
 return release.revision;
}
try{
 const revision=apply?await compatibleRelease():null;
 const before=await snapshot(),source=before.sheets.find(s=>s.title==='ganttData');assert.ok(source,'Missing template table.');
 const records=readScheduleRows(source.rows),inputs=structuredClone(before.sheets),target=inputs.find(s=>s.title==='ganttData');
 const old=source.rows[0]?.[0]==='user_id';
 assert.ok(old||JSON.stringify(source.rows[0])===JSON.stringify(TEMPLATE_HEADERS),'Unknown source layout.');
 target.rows=old?(source.rows[0].length===16?source.rows.map(row=>row.slice(1,15)):sharedTemplateRows(source.rows)):structuredClone(source.rows);
 target.columnCount=14;
 const afterRecords=readScheduleRows(target.rows);assert.deepEqual(afterRecords,records,'Template content or metadata changed.');
 const tables=buildScheduleStorage(inputs),index=before.sheets.find(s=>s.title==='Schedule records');
 const oldHeader=index?.rows[0]||[],identity=row=>JSON.stringify([row[oldHeader.indexOf('source_sheet')],row[oldHeader.indexOf('schedule_id')]]);
 const oldKeys=new Map((index?.rows.slice(1)||[]).map(row=>[identity(row),row[0]]));
 for(const row of tables['Schedule records'].slice(1)){const prior=oldKeys.get(JSON.stringify([row[1],row[2]]));if(prior)assert.equal(row[0],prior,'Stable record key changed.');}
 const already=JSON.stringify(trim(source.rows))===JSON.stringify(trim(target.rows))&&Object.entries(tables).every(([title,rows])=>JSON.stringify(trim(before.sheets.find(s=>s.title===title)?.rows||[]))===JSON.stringify(trim(rows)));
 const summary={readOnly:!apply,templates:records.length,templateNames:records.map(r=>r.name),templateColumnsBefore:source.rows[0].length,templateColumnsAfter:14,removedFields:['user_id','user_permission'],recordIndexColumnsAfter:13,removedIndexFields:['owner_id'],stableRecordKeysPreserved:true,originalJsonAndVersionsPreserved:true,milestones:tables['Schedule milestones'].length-1,alreadyMigrated:already,applied:false};
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-shared-template-migration-'));await fs.chmod(root,0o700);
 await fs.writeFile(path.join(root,'before.json'),JSON.stringify(before),{mode:0o600});
 await fs.writeFile(path.join(root,'preview.json'),JSON.stringify(summary,null,2),{mode:0o600});
 await fs.writeFile('/private/tmp/pdc-shared-template-migration-path',root);
 if(apply&&!already){
  const changing=new Set(before.sheets.filter(s=>['ganttData','Schedule records','Schedule milestones'].includes(s.title)).map(s=>s.id));
  assert.ok(!before.namedRanges.some(n=>changing.has(n.range?.sheetId)),'Named ranges depend on tables being migrated.');
  const {data:formulaData}=await client.spreadsheets.get({spreadsheetId,includeGridData:true,fields:'sheets(data(rowData(values(userEnteredValue(formulaValue)))))'});
  const formulas=(formulaData.sheets||[]).flatMap(s=>(s.data||[]).flatMap(b=>(b.rowData||[]).flatMap(r=>(r.values||[]).map(c=>c.userEnteredValue?.formulaValue||''))));
  assert.ok(!formulas.some(f=>/ganttData|Schedule records|Schedule milestones/i.test(f)),'Workbook formulas depend on migrated columns.');
  const ids=new Set(before.properties.map(p=>p.sheetId)),stamp=new Date().toISOString().replace(/[-:.TZ]/g,'');
  const backups=before.sheets.filter(s=>['ganttData','Schedule records','Schedule milestones','Schedule overview'].includes(s.title)).map((s,i)=>{let id=879000000+i;while(ids.has(id))id++;ids.add(id);return {source:s.title,sourceId:s.id,id,title:`Backup Shared templates ${stamp} ${i+1}`};});
  const requests=backups.flatMap(b=>[{duplicateSheet:{sourceSheetId:b.sourceId,newSheetId:b.id,newSheetName:b.title}},{updateSheetProperties:{properties:{sheetId:b.id,hidden:true},fields:'hidden'}}]);
  if(old&&source.rows[0].length===16)requests.push({deleteDimension:{range:{sheetId:source.id,dimension:'COLUMNS',startIndex:15,endIndex:16}}},{deleteDimension:{range:{sheetId:source.id,dimension:'COLUMNS',startIndex:0,endIndex:1}}});
  else if(old)requests.push({updateSheetProperties:{properties:{sheetId:source.id,gridProperties:{columnCount:14}},fields:'gridProperties.columnCount'}},{updateCells:{range:{sheetId:source.id,startRowIndex:0,endRowIndex:source.rows.length,startColumnIndex:0,endColumnIndex:14},fields:'userEnteredValue',rows:target.rows.map(row=>({values:row.map(value=>({userEnteredValue:typeof value==='number'?{numberValue:value}:typeof value==='boolean'?{boolValue:value}:{stringValue:String(value)}}))}))}});
  requests.push(...scheduleStorageRequests(inputs,ids,tables));
  if(index&&index.columnCount>13)requests.push({deleteDimension:{range:{sheetId:index.id,dimension:'COLUMNS',startIndex:13,endIndex:index.columnCount}}});
  assert.deepEqual((await snapshot()).sheets,before.sheets,'Database changed during preparation; no migration performed.');
  await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}});
  const after=await snapshot();assert.deepEqual(after.sheets.find(s=>s.title==='ganttData').rows,trim(target.rows),'Template read-back differs.');
  assert.equal(after.sheets.find(s=>s.title==='ganttData').columnCount,14);
  assert.deepEqual(after.sheets.find(s=>s.title==='Schedule overview').rows,before.sheets.find(s=>s.title==='Schedule overview').rows,'Project schedules changed.');
  for(const [title,rows]of Object.entries(tables))assert.deepEqual(after.sheets.find(s=>s.title===title).rows,trim(rows),`Read-back differs: ${title}`);
  for(const backup of backups){assert.equal(after.properties.find(s=>s.sheetId===backup.id).hidden,true);const {data}=await client.spreadsheets.values.get({spreadsheetId,range:`'${backup.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});assert.deepEqual(data.values,before.sheets.find(s=>s.title===backup.source).rows,'Backup read-back differs.');}
  Object.assign(summary,{applied:true,verified:true,revision,backupTabs:backups.map(b=>b.title)});
  await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify(summary,null,2),{mode:0o600});
 }
 console.log(JSON.stringify(summary,null,2));
}catch(error){console.error(error instanceof assert.AssertionError?error.message.split('\n')[0]:`Shared template migration failed (${error.code||error.status||error.name}).`);process.exitCode=1;}
