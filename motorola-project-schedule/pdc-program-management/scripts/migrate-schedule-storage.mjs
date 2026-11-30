import './lib/pdc-maintenance-env.mjs';
// Dry run by default. --apply creates remote backups before changing derived tables.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { google } from 'googleapis';
import { readScheduleRows } from '../src/lib/schedule-template-store.ts';
const hook = registerHooks({resolve(specifier, context, next) {
  return next(['./schedule-dashboard', './schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts') ? `${specifier}.ts` : specifier, context);
}});
const { SOURCE_SHEETS, STORAGE_HEADERS, buildScheduleStorage, scheduleStorageRequests, recordKey } = await import('../src/lib/schedule-storage.ts');
hook.deregister();
const client = google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
const spreadsheetId = process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM';
const names = [...SOURCE_SHEETS,...Object.keys(STORAGE_HEADERS)];
async function snapshot() {
  const {data} = await client.spreadsheets.get({spreadsheetId,fields:'properties.title,sheets.properties'});
  const sheets = await Promise.all(data.sheets.filter(sheet=>names.includes(sheet.properties.title)).map(async sheet=>{
    const p=sheet.properties;
    const {data:cells}=await client.spreadsheets.values.get({spreadsheetId,range:`'${p.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});
    return {title:p.title,id:p.sheetId,rowCount:p.gridProperties.rowCount,columnCount:p.gridProperties.columnCount,rows:cells.values||[]};
  }));
  return {sheets,ids:new Set(data.sheets.map(sheet=>sheet.properties.sheetId)),title:data.properties.title};
}
try {
  const before=await snapshot();
  const cwvName=process.argv.find(arg=>arg.startsWith('--cwv-template='))?.slice('--cwv-template='.length);
  const inputs=structuredClone(before.sheets);
  if(cwvName) {
    const source=inputs.find(sheet=>sheet.title==='ganttData');
    const hits=source?readScheduleRows(source.rows).filter(row=>row.name===cwvName):[];
    if(hits.length!==1) throw new Error('The confirmed CWV template must identify exactly one record.');
    const key=recordKey('ganttData',hits[0].id);
    let records=inputs.find(sheet=>sheet.title==='Schedule records');
    if(!records){records={title:'Schedule records',rows:[[...STORAGE_HEADERS['Schedule records']]]};inputs.push(records);}
    const header=records.rows[0];
    let row=records.rows.slice(1).find(row=>row[header.indexOf('source_sheet')]==='ganttData'&&row[header.indexOf('schedule_id')]===hits[0].id);
    if(!row){row=header.map(()=> '');row[0]=key;row[header.indexOf('source_sheet')]='ganttData';row[header.indexOf('schedule_id')]=hits[0].id;records.rows.push(row);}
    row[header.indexOf('date_basis')]='CWV';
  }
  const tables=buildScheduleStorage(inputs);
  const writeRequests=scheduleStorageRequests(before.sheets,before.ids,tables);
  const summary={database:before.title,records:tables['Schedule records'].length-1,timelines:tables['Schedule records'].slice(1).reduce((n,r)=>n+Number(r[11]),0),milestones:tables['Schedule milestones'].length-1,cwvRecords:tables['Schedule records'].slice(1).filter(r=>r[6]==='CWV').length,hwMapped:tables['Schedule milestones'].slice(1).filter(r=>r[8]).length,hwUnmappedMain:[...new Set(tables['Schedule milestones'].slice(1).filter(r=>r[3]==='main'&&!r[8]).map(r=>r[7]))],applied:false};
  // Main milestone IDs, labels and order define each project's future HW fields.
  // The fixed-name mapping is only for legacy data and cannot gate migration.
  if(process.argv.includes('--apply')) {
    assert.deepEqual((await snapshot()).sheets,before.sheets,'Database changed during the audit; retry with a fresh snapshot.');
    const stamp=new Date().toISOString().replace(/[-:.TZ]/g,'');
    const backups=before.sheets.map((sheet,i)=>({duplicateSheet:{sourceSheetId:sheet.id,newSheetName:`Backup ${stamp} ${i+1}`}}));
    const backup=await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:backups}});
    const hide=backup.data.replies.map(reply=>({updateSheetProperties:{properties:{sheetId:reply.duplicateSheet.properties.sheetId,hidden:true},fields:'hidden'}}));
    // Source records, dates, ACL and revision values are deliberately untouched.
    await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests:[...hide,...writeRequests]}});
    const after=await snapshot();
    for(const source of before.sheets.filter(sheet=>SOURCE_SHEETS.includes(sheet.title))) assert.deepEqual(after.sheets.find(s=>s.title===source.title).rows,source.rows,'Source data changed.');
    const trimRows=rows=>rows.map(row=>{const copy=[...row];while(copy.at(-1)==='')copy.pop();return copy;});
    for(const [title,expected] of Object.entries(tables)) assert.deepEqual(after.sheets.find(sheet=>sheet.title===title).rows,trimRows(expected),`Verification failed for ${title}.`);
    summary.applied=true;summary.backupTabs=backups.length;summary.verified=true;
  }
  console.log(JSON.stringify(summary,null,2));
} catch(error) {
  // Google API error objects may contain authorization headers; never print them.
  console.error(error instanceof assert.AssertionError?'Schedule storage verification failed.':error.message);
  process.exitCode=1;
}
