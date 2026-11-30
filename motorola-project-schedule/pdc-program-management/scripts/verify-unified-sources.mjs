import './lib/pdc-maintenance-env.mjs';
// Read-only cutover gate: stop if either original or backup changed.
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import nextEnv from '@next/env';
import {google} from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const directory=process.argv.find(arg=>arg.startsWith('--backup-dir='))?.slice(13);
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const settings=book=>Object.fromEntries(['locale','timeZone','autoRecalc','iterativeCalculationSettings','spreadsheetTheme'].filter(key=>book.properties[key]!==undefined).map(key=>[key,book.properties[key]]));
const remap=(value,ids)=>Array.isArray(value)?value.map(item=>remap(item,ids)):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,key==='sheetId'&&ids.has(item)?ids.get(item):remap(item,ids)])):value;
const content=(book,ids=new Map())=>({settings:settings(book),sheets:remap(book.sheets,ids),namedRanges:remap(book.namedRanges||[],ids)});
const withoutColumnWidths=book=>{const copy=structuredClone(book);for(const sheet of copy.sheets)for(const block of sheet.data??[])for(const column of block.columnMetadata??[])delete column.pixelSize;return copy;};
const withoutDerivedLinkDisplay=book=>{const copy=structuredClone(book);for(const sheet of copy.sheets)for(const block of sheet.data??[])for(const row of block.rowData??[])for(const cell of row.values??[])if(cell.effectiveFormat)delete cell.effectiveFormat.hyperlinkDisplayType;return copy;};
const cellFields=['userEnteredValue','effectiveValue','userEnteredFormat','note','dataValidation','textFormatRuns','pivotTable','dataSourceTable','dataSourceFormula'];
const inputContent=book=>{
  const copy=structuredClone(book);
  for(const sheet of copy.sheets)for(const block of sheet.data??[]){
    for(const row of block.rowData??[]){row.values=(row.values??[]).map(cell=>Object.fromEntries(cellFields.filter(key=>cell[key]!==undefined).map(key=>[key,cell[key]])));while(row.values.length&&!Object.keys(row.values.at(-1)).length)row.values.pop();if(!row.values.length)delete row.values;}
    while(block.rowData?.length&&!Object.keys(block.rowData.at(-1)).length)block.rowData.pop();if(!block.rowData?.length)delete block.rowData;
  }
  return copy;
};
try{
  if(!directory||!path.isAbsolute(directory))throw Error('BackupDirectoryRequired');
  const manifest=JSON.parse(await fs.readFile(path.join(directory,'manifest.json'),'utf8'));
  if(manifest.backups.length!==2||manifest.backups.some(item=>!item.verified))throw Error('UnverifiedBackups');
  const sheets=google.sheets({version:'v4',timeout:60000,auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
  // Do not repeatedly download 100+ MB of Google's derived formatting for blank
  // cells. Keep all actual inputs, evaluated values and user-entered formatting.
  const snapshot=async id=>{
    const [meta,grid]=await Promise.all([
      sheets.spreadsheets.get({spreadsheetId:id,includeGridData:false}),
      sheets.spreadsheets.get({spreadsheetId:id,includeGridData:true,fields:`sheets(properties(sheetId),data(startRow,startColumn,rowData(values(${cellFields.join(',')})),rowMetadata,columnMetadata))`}),
    ]);
    for(const sheet of meta.data.sheets)sheet.data=grid.data.sheets.find(item=>item.properties.sheetId===sheet.properties.sheetId).data;
    return inputContent(meta.data);
  };
  const results=[];
  for(const entry of manifest.backups){
    const [source,backup]=await Promise.all([entry.sourceId,entry.backupId].map(snapshot));
    const original=inputContent(JSON.parse(await fs.readFile(path.join(directory,`${entry.sourceId}.json`),'utf8')));
    const exactSource=digest(content(source))===digest(content(original));
    // Google's derived hyperlink rendering flag can change without any input,
    // formula, cell value or user-entered formatting change.
    const sourceUnchanged=exactSource||digest(withoutDerivedLinkDisplay(content(source)))===digest(withoutDerivedLinkDisplay(content(original)));
    const mapped=content(backup,new Map(entry.copiedSheets.map(sheet=>[sheet.backupId,sheet.sourceId])));
    const exactBackup=digest(mapped)===digest(content(original));
    // A user resizing backup columns does not alter backed-up values, formulas,
    // styles or validation. Keep that layout edit; never overwrite it.
    const backupVerified=exactBackup||digest(withoutDerivedLinkDisplay(withoutColumnWidths(mapped)))===digest(withoutDerivedLinkDisplay(withoutColumnWidths(content(original))));
    results.push({sourceId:entry.sourceId,sourceUnchanged,backupVerified,sourceDerivedFormattingChanged:sourceUnchanged&&!exactSource,backupPresentationChanged:backupVerified&&!exactBackup});
  }
  const report={verified:results.every(item=>item.sourceUnchanged&&item.backupVerified),checkedAt:new Date().toISOString(),results};
  await fs.writeFile(path.join(directory,'cutover-check.json'),JSON.stringify(report,null,2),{mode:0o600});
  console.log(JSON.stringify(report,null,2));if(!report.verified)process.exitCode=1;
}catch(error){console.error(JSON.stringify({error:error.response?error.code||error.name:error.message}));process.exitCode=1;}
