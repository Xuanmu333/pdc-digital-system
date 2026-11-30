import './lib/pdc-maintenance-env.mjs';
// Correct only the legacy base colors mistakenly imported by the Parker merge.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { google } from 'googleapis';
import { readPlan, allMilestones } from '../src/lib/schedule-generator-model.ts';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
const hook = registerHooks({resolve(specifier, context, next) {
  if (['./schedule-dashboard', './schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts')) return next(`${specifier}.ts`, context);
  if (specifier === './schedule-generator-model' && context.parentURL?.endsWith('/schedule-overview.ts')) return next(`${specifier}.ts`, context);
  return next(specifier, context);
}});
const { buildScheduleStorage, scheduleStorageRequests } = await import('../src/lib/schedule-storage.ts');
const { executeOverview, overviewPlan } = await import('../src/lib/schedule-overview.ts');
hook.deregister();
const spreadsheetId = process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM';
const client = google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
const titles = ['ganttData','Schedule overview','Schedule records','Schedule milestones','HW milestone mapping'];
async function snapshot() {
  const {data}=await client.spreadsheets.get({spreadsheetId,fields:'sheets.properties'});
  const sheets=await Promise.all(data.sheets.filter(s=>titles.includes(s.properties.title)).map(async({properties:p})=>{
    const {data:cells}=await client.spreadsheets.values.get({spreadsheetId,range:`'${p.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});
    return {title:p.title,id:p.sheetId,rowCount:p.gridProperties.rowCount,columnCount:p.gridProperties.columnCount,rows:cells.values||[]};
  }));
  return {properties:data.sheets.map(s=>s.properties),sheets};
}
try {
  const root=(await fs.readFile('/private/tmp/pdc-parker-merge-path','utf8')).trim();
  const imported=readPlan(JSON.parse(await fs.readFile(path.join(root,'merged-plan.json'),'utf8')));
  const originals=new Map(allMilestones(imported).map(p=>[String(p.id),p]));
  const before=await snapshot(),source=before.sheets.find(s=>s.title==='Schedule overview');
  assert.ok(source,'Missing overview table.');
  const sheet=new ScheduleSheet(source.id,structuredClone(source.rows));
  const service=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'schedule-overview@internal.invalid'})},spreadsheetId);
  const loaded=executeOverview(service,'Parker_27'),plan=structuredClone(loaded.plan);
  assert.ok(plan?.mergeSources,'Expected the consolidated Parker record.');
  let changed=0;
  for(const point of allMilestones(plan)) {
    const original=originals.get(String(point.id));
    if(original && ['#2176bd','#247bc2'].includes(String(original.dotColor).toLowerCase()) && point.color===original.color && point.dotColor===original.dotColor) {
      delete point.color;delete point.dotColor;changed++;
    }
  }
  const summary={project:'Parker_27',changed,retainedCustomColors:allMilestones(plan).filter(p=>p.color).length,baseVersion:loaded.version};
  if(!process.argv.includes('--apply') || !changed) {console.log(JSON.stringify({...summary,applied:false}));process.exit(0);}
  const result=executeOverview(service,'Parker_27',overviewPlan('Parker_27',plan),loaded.version);
  assert.equal(result.ok,true,'Version conflict.');
  assert.deepEqual(executeOverview(service,'Parker_27').plan,plan,'Unexpected changes during serialization.');
  const inputs=before.sheets.map(s=>s.title===source.title?{...s,rows:sheet.rows}:s);
  const tables=buildScheduleStorage(inputs),ids=new Set(before.properties.map(p=>p.sheetId));
  const stamp=new Date().toISOString().replace(/[-:.TZ]/g,'');
  const backups=before.sheets.filter(s=>['Schedule overview','Schedule records','Schedule milestones'].includes(s.title)).map((s,i)=>{
    let id=876700000+i;while(ids.has(id))id++;ids.add(id);return {source:s.title,sourceId:s.id,id,title:`Backup Parker colors ${stamp} ${i+1}`};
  });
  await fs.writeFile(path.join(root,`colors-before-${stamp}.json`),JSON.stringify(before),{mode:0o600});
  assert.deepEqual((await snapshot()).sheets,before.sheets,'Database changed; aborting correction.');
  const requests=backups.flatMap(b=>[{duplicateSheet:{sourceSheetId:b.sourceId,newSheetId:b.id,newSheetName:b.title}},{updateSheetProperties:{properties:{sheetId:b.id,hidden:true},fields:'hidden'}}]);
  requests.push(...sheet.requests,...scheduleStorageRequests(inputs,ids,tables));
  await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}});
  const after=await snapshot(),trim=rows=>rows.map(row=>{const copy=[...row];while(copy.at(-1)==='')copy.pop();return copy;});
  assert.deepEqual(after.sheets.find(s=>s.title===source.title).rows,trim(sheet.rows));
  assert.deepEqual(after.sheets.find(s=>s.title==='ganttData').rows,before.sheets.find(s=>s.title==='ganttData').rows);
  for(const [title,rows] of Object.entries(tables))assert.deepEqual(after.sheets.find(s=>s.title===title).rows,trim(rows));
  for(const backup of backups) {
    assert.equal(after.properties.find(p=>p.sheetId===backup.id).hidden,true);
    const {data}=await client.spreadsheets.values.get({spreadsheetId,range:`'${backup.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});
    assert.deepEqual(data.values,before.sheets.find(s=>s.title===backup.source).rows);
  }
  const receipt={...summary,version:result.version,applied:true,verified:true,backups};
  await fs.writeFile(path.join(root,`colors-applied-${stamp}.json`),JSON.stringify(receipt),{mode:0o600});
  console.log(JSON.stringify({...summary,version:result.version,applied:true,verified:true}));
} catch(error) {
  console.error(error instanceof assert.AssertionError?error.message.split('\n')[0]:`Color correction failed (${error.code||error.status||error.name}).`);process.exitCode=1;
}
