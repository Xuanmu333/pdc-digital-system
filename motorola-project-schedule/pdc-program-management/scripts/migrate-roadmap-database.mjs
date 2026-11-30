import './lib/pdc-maintenance-env.mjs';
// Default is read-only. Apply only after the compatible release is serving all traffic with writes paused.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info(){}, error(){} });
const root = new URL('../src/', import.meta.url);
registerHooks({ resolve(s,c,next) {
  if(s==='server-only')return next('data:text/javascript,export{}',c);
  if(s.startsWith('@/'))return next(new URL(`${s.slice(2)}.ts`,root).href,c);
  if(s.startsWith('.')&&!/\.(ts|mjs|js)$/.test(s)&&c.parentURL?.startsWith(root.href))return next(`${s}.ts`,c);
  return next(s,c);
}});
const model = await import('../src/lib/roadmap-database-model.ts');
const store = await import('../src/lib/roadmap-database-store.ts');
const sheetsLib = await import('../src/lib/sheets.ts');
const id='1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ';
const api=google.sheets({version:'v4',timeout:30000,auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote=title=>`'${title.replaceAll("'","''")}'`;
const titles=store.roadmapTableTitles();
const arg=name=>process.argv.find(v=>v.startsWith(`--${name}=`))?.slice(name.length+3);
const stamp=arg('stamp')??'20261105';
const apply=process.argv.includes('--apply');
const tableIds={entries:1107167747,projects:1544391795,prices:620001,months:620002,skus:620003};
const backupIds={Roadmap:620011,Onepage:620012};
const backups=Object.fromEntries(Object.keys(backupIds).map(name=>[name,`${name}_backup_${stamp}`]));
const getValues=async(render='UNFORMATTED_VALUE')=>(await api.spreadsheets.values.batchGet({spreadsheetId:id,ranges:['Roadmap','Onepage'],valueRenderOption:render})).data.valueRanges.map(r=>r.values??[]);
try{
  assert.equal(process.env.ROADMAP_SPREADSHEET_ID,id,'Wrong configured Roadmap workbook');
  const before=(await api.spreadsheets.get({spreadsheetId:id,includeGridData:true})).data;
  if(before.sheets.some(s=>s.properties.title===titles.prices))throw new Error('Already migrated; do not reapply. Verify using readRoadmapDatabase.');
  assert.equal(before.sheets.length,2,'Unexpected sheets: review migration scope');
  for(const sheet of before.sheets){
    assert(!sheet.charts?.length&&!sheet.pivotTables?.length&&!sheet.filterViews?.length,'Unreviewed native features');
    for(const block of sheet.data??[])for(const row of block.rowData??[])for(const cell of row.values??[])assert(!cell.userEnteredValue?.formulaValue,'Formula would be flattened');
  }
  const [raw,formatted,legacyView,unified]=await Promise.all([getValues(),getValues('FORMATTED_VALUE'),sheetsLib.readRoadmap(id),api.spreadsheets.values.get({spreadsheetId:process.env.PDC_DATABASE_ID,range:"'projects'!A:B"})]);
  const ids=new Map((unified.data.values??[]).slice(1).map(row=>[String(row[1]),String(row[0])]));
  const candidate=model.importRoadmapMatrix(raw[0],randomUUID,formatted[1],ids);
  assert.deepEqual(model.roadmapDatabaseView(candidate),legacyView,'Roadmap view changed');
  const restored=model.onepageDatabaseRows(candidate);
  const oldHeaders=formatted[1][0];
  for(const row of formatted[1].slice(1)){
    if(!row.some(v=>String(v??'').trim()))continue;
    const expected=Object.fromEntries(oldHeaders.map((h,i)=>[h,String(row[i]??'').trim()]));
    expected.SKU=[...new Set(expected.SKU.split(',').map(v=>v.trim()).filter(Boolean))].join(', ');
    assert.deepEqual(restored.find(r=>r.Project===expected.Project),expected,`Onepage changed: ${expected.Project}`);
  }
  const summary={tables:Object.fromEntries(Object.keys(titles).map(t=>[titles[t],candidate[t].length])),reusedProjectIds:candidate.projects.filter(p=>ids.get(p.project_name)===p.project_id).length,cancelled:candidate.entries.filter(r=>r.is_cancelled).length,verifiedRoadmapView:true,verifiedOnepageValues:true};
  if(!apply){console.log(JSON.stringify({mode:'dry-run',...summary}));process.exit(0);}
  assert(process.argv.includes('--maintenance-confirmed'),'Pause production writes before applying');
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-roadmap-backup-'));await fs.chmod(directory,0o700);
  await fs.writeFile(path.join(directory,'source.json'),JSON.stringify(before),{mode:0o600});
  await fs.writeFile(path.join(directory,'candidate.json'),JSON.stringify(candidate),{mode:0o600});
  const manifest={sourceId:id,createdAt:new Date().toISOString(),directory,backups,backupIds,summary,verified:false};
  const saveManifest=()=>fs.writeFile(path.join(directory,'manifest.json'),JSON.stringify(manifest,null,2),{mode:0o600});await saveManifest();
  // Native copies preserve formatting, merges and original typed values.
  await api.spreadsheets.batchUpdate({spreadsheetId:id,requestBody:{requests:before.sheets.map(sheet=>({duplicateSheet:{sourceSheetId:sheet.properties.sheetId,newSheetId:backupIds[sheet.properties.title],newSheetName:backups[sheet.properties.title]}}))}});
  const copies=await api.spreadsheets.values.batchGet({spreadsheetId:id,ranges:Object.values(backups).map(quote),valueRenderOption:'UNFORMATTED_VALUE'});
  assert.deepEqual(copies.data.valueRanges.map(r=>r.values??[]),raw,'Backup values mismatch');
  const copiedBook=(await api.spreadsheets.get({spreadsheetId:id,includeGridData:true})).data;
  for(const original of before.sheets){
    const copy=copiedBook.sheets.find(s=>s.properties.title===backups[original.properties.title]);
    assert.deepEqual(copy.data,original.data,'Backup cell metadata mismatch');
    const merges=s=>(s.merges??[]).map(range=>Object.fromEntries(Object.entries(range).filter(([key])=>key!=='sheetId')));
    assert.deepEqual(merges(copy),merges(original),'Backup merged ranges mismatch');
  }
  manifest.backupVerified=true;manifest.sourceValueHash=digest(raw);await saveManifest();
  assert.deepEqual(await getValues(),raw,'Source changed during backup; migration stopped');
  const requests=[];
  for(const key of ['prices','months','skus'])requests.push({addSheet:{properties:{sheetId:tableIds[key],title:titles[key],gridProperties:{rowCount:Math.max(100,candidate[key].length+20),columnCount:model.ROADMAP_COLUMNS[key].length}}}});
  for(const key of Object.keys(titles)){
    const sid=tableIds[key],columns=model.ROADMAP_COLUMNS[key],rows=[columns,...candidate[key].map(row=>columns.map(c=>row[c]))];
    const original=before.sheets.find(s=>s.properties.sheetId===sid);
    if(original){
      for(const range of original.merges??[])requests.push({unmergeCells:{range}});
      requests.push({updateCells:{range:{sheetId:sid},fields:'userEnteredValue,userEnteredFormat,dataValidation,note'}});
      // Only this explicitly migrated table is resized; its original is preserved in a native backup.
    }
    requests.push({updateSheetProperties:{properties:{sheetId:sid,gridProperties:{rowCount:Math.max(100,rows.length+20),columnCount:columns.length,frozenRowCount:1,hideGridlines:true}},fields:'gridProperties'}});
    requests.push({updateCells:{start:{sheetId:sid,rowIndex:0,columnIndex:0},rows:rows.map(row=>({values:row.map(value=>({userEnteredValue:typeof value==='number'?{numberValue:value}:typeof value==='boolean'?{boolValue:value}:{stringValue:value}}))})),fields:'userEnteredValue'}});
    const range={sheetId:sid,startRowIndex:0,endRowIndex:rows.length,startColumnIndex:0,endColumnIndex:columns.length};
    requests.push({repeatCell:{range,cell:{userEnteredFormat:{textFormat:{fontFamily:'Arial',fontSize:10},wrapStrategy:'CLIP',verticalAlignment:'MIDDLE',numberFormat:{type:'TEXT'}}},fields:'userEnteredFormat'}},{repeatCell:{range:{...range,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:.11,green:.17,blue:.26},textFormat:{fontFamily:'Arial',fontSize:10,bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat.backgroundColor,userEnteredFormat.textFormat'}},{setBasicFilter:{filter:{range}}},{updateDimensionProperties:{range:{sheetId:sid,dimension:'ROWS',startIndex:0,endIndex:rows.length},properties:{pixelSize:28},fields:'pixelSize'}});
    columns.forEach((column,i)=>{
      requests.push({updateDimensionProperties:{range:{sheetId:sid,dimension:'COLUMNS',startIndex:i,endIndex:i+1},properties:{pixelSize:column.endsWith('_id')?240:column==='project_name'?190:column.endsWith('_spec')?260:155},fields:'pixelSize'}});
      if(['price','sort_order'].includes(column))requests.push({repeatCell:{range:{...range,startRowIndex:1,startColumnIndex:i,endColumnIndex:i+1},cell:{userEnteredFormat:{numberFormat:{type:'NUMBER',pattern:column==='price'?'0.##':'0'}}},fields:'userEnteredFormat.numberFormat'}});
    });
  }
  for(const sheetId of Object.values(backupIds))requests.push({updateSheetProperties:{properties:{sheetId,hidden:true},fields:'hidden'}});
  await api.spreadsheets.batchUpdate({spreadsheetId:id,requestBody:{requests}});
  const installed=(await store.readRoadmapDatabase(api,id,'Roadmap')).data;
  assert.deepEqual(installed,candidate,'Installed normalized records mismatch');
  assert.deepEqual(model.roadmapDatabaseView(installed),legacyView);
  assert.deepEqual(model.onepageDatabaseRows(installed),restored);
  manifest.verified=true;manifest.installedHash=digest(installed);await saveManifest();
  console.log(JSON.stringify({mode:'applied',...summary,directory,backups,verified:true}));
}catch(error){console.error(JSON.stringify({error:error.response?.data?.error?.message??error.message,code:error.code??null}));process.exitCode=1;}
