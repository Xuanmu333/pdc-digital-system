import './lib/pdc-maintenance-env.mjs';
// Normalize confirmed Main aliases; --apply writes only after snapshot comparison.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { google } from 'googleapis';
import { readScheduleRows, createSharedTemplateService } from '../src/lib/schedule-template-store.ts';
import { standardizeMainNames } from './lib/standardize-main-names.mjs';
import { readPlan, allMilestones } from '../src/lib/schedule-generator-model.ts';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
const hook = registerHooks({resolve(specifier, context, next) {
  if (['./schedule-dashboard', './schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts')) return next(`${specifier}.ts`, context);
  return next(specifier, context);
}});
const { buildScheduleStorage, scheduleStorageRequests } = await import('../src/lib/schedule-storage.ts');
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
const trim = rows => rows.map(row=>{const next=[...row];while(next.at(-1)==='')next.pop();return next;});
try {
  const before=await snapshot(), inputs=structuredClone(before.sheets), changes=[], unresolved=[], requests=[], expected=[];
  for(const source of inputs.filter(s=>['ganttData','Schedule overview'].includes(s.title))) {
    const adapter=new ScheduleSheet(source.id,source.rows);
    for(const record of readScheduleRows(source.rows)) {
      const row=source.rows[record.row-1];
      const raw=JSON.parse(record.json),result=standardizeMainNames(raw);
      if(result.unresolved.length)unresolved.push({schedule:record.name,names:result.unresolved});
      if(!result.changes.length)continue;
      const prior=readPlan(raw), after=readPlan(result.data);
      for(const point of allMilestones(prior)) {
        const next=allMilestones(after).find(p=>String(p.id)===String(point.id));assert.ok(next,'Original milestone missing.');
        for(const field of ['date','cwvDate','color','dotColor','note','visible'])assert.deepEqual(next[field],point[field],`Original field changed: ${field}`);
      }
      const fromVersion=record.version;
      const service=createScheduleService({openById:()=>({getSheetByName:()=>adapter})},{getActiveUser:()=>({getEmail:()=>String(row[0])})},spreadsheetId);
      const saved=source.title==='ganttData'?createSharedTemplateService(adapter).saveGanttProject(record.id,record.name,JSON.stringify(result.data),fromVersion):service.saveGanttProject(record.id,record.name,JSON.stringify(result.data),String(row[0]),fromVersion,false);
      assert.equal(saved.ok,true,'Version conflict.');
      expected.push({sheet:source.title,id:record.id,data:result.data,version:saved.project_version});
      changes.push({sheet:source.title,schedule:record.name,fromVersion,version:saved.project_version,changes:result.changes});
    }
    requests.push(...adapter.requests);
  }
  const tables=buildScheduleStorage(inputs),ids=new Set(before.properties.map(s=>s.sheetId));
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-main-names-'));await fs.chmod(root,0o700);
  await fs.writeFile(path.join(root,'snapshot.json'),JSON.stringify(before),{mode:0o600});
  await fs.writeFile('/private/tmp/pdc-main-names-path',root);
  const apply=process.argv.includes('--apply');
  if(apply&&changes.length) {
    const stamp=new Date().toISOString().replace(/[-:.TZ]/g,''),backups=[];
    for(const sheet of before.sheets.filter(s=>['ganttData','Schedule overview','Schedule records','Schedule milestones'].includes(s.title))) {
      let id=877800000;while(ids.has(id))id++;ids.add(id);
      backups.push({source:sheet.title,id,title:`Backup Main names ${stamp} ${backups.length+1}`,sourceId:sheet.id});
    }
    assert.deepEqual((await snapshot()).sheets,before.sheets,'Data changed during preparation; no write performed.');
    const backupRequests=backups.flatMap(b=>[{duplicateSheet:{sourceSheetId:b.sourceId,newSheetId:b.id,newSheetName:b.title}},{updateSheetProperties:{properties:{sheetId:b.id,hidden:true},fields:'hidden'}}]);
    await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[...backupRequests,...requests,...scheduleStorageRequests(inputs,ids,tables)]}});
    const after=await snapshot();
    for(const source of inputs.filter(s=>['ganttData','Schedule overview'].includes(s.title)))assert.deepEqual(after.sheets.find(s=>s.title===source.title).rows,trim(source.rows),'Source read-back mismatch.');
    for(const [title,rows]of Object.entries(tables))assert.deepEqual(after.sheets.find(s=>s.title===title).rows,trim(rows),'Index read-back mismatch.');
    for(const item of expected){const record=readScheduleRows(after.sheets.find(s=>s.title===item.sheet).rows).find(r=>r.id===item.id);assert.equal(record.version,item.version);assert.deepEqual(JSON.parse(record.json),item.data);}
    for(const backup of backups){assert.equal(after.properties.find(s=>s.sheetId===backup.id).hidden,true);const {data}=await client.spreadsheets.values.get({spreadsheetId,range:`'${backup.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});assert.deepEqual(data.values,before.sheets.find(s=>s.title===backup.source).rows,'Backup read-back mismatch.');}
    await fs.writeFile(path.join(root,'receipt.json'),JSON.stringify({verified:true,changes,unresolved,backups}),{mode:0o600});
  }
  await fs.writeFile(path.join(root,'preview.json'),JSON.stringify({changes,unresolved}),{mode:0o600});
  console.log(JSON.stringify({applied:apply&&changes.length>0,verified:apply&&changes.length>0,changedSchedules:changes.length,changes,unresolved},null,2));
}catch(error){console.error(error instanceof assert.AssertionError?error.message.split('\n')[0]:`Main normalization failed (${error.code||error.status||error.name}).`);process.exitCode=1;}
