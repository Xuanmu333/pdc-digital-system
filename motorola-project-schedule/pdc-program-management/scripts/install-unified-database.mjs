import './lib/pdc-maintenance-env.mjs';
// Install only into the user-provided, inactive unified database. Never writes
// to either original source or backup. Refuses unrecognized destination data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
registerHooks({resolve(s,c,next){if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/'))return next(`${s}.ts`,c);return next(s,c);}});
const {databaseTables,DATABASE_COLUMNS,databaseSheetId,validateDatabase,emptyDatabase}=await import('../src/lib/unified-database-model.ts');
const argument=name=>process.argv.find(value=>value.startsWith(`--${name}=`))?.slice(name.length+3);
const target='15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk';
const sheets=google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
const normalized=data=>databaseTables.map(table=>[table,data[table].map(row=>DATABASE_COLUMNS[table].map(field=>row[field]??''))]);
const digest=data=>createHash('sha256').update(JSON.stringify(normalized(data))).digest('hex');
async function readTarget(){
  const result=await sheets.spreadsheets.values.batchGet({spreadsheetId:target,ranges:databaseTables.map(table=>`'${table}'`),valueRenderOption:'UNFORMATTED_VALUE'}),data=emptyDatabase();
  databaseTables.forEach((table,index)=>{const rows=result.data.valueRanges[index].values??[];
    if(JSON.stringify(rows[0])!==JSON.stringify(DATABASE_COLUMNS[table]))throw Error('TargetHeaderMismatch');
    data[table]=rows.slice(1).filter(row=>row.some(value=>value!=='')).map(row=>Object.fromEntries(DATABASE_COLUMNS[table].map((field,i)=>[field,row[i]??''])));
  }); return data;
}
try{
  const directory=argument('candidate-dir'); if(!directory||!path.isAbsolute(directory))throw Error('CandidateDirectoryRequired');
  const candidate=JSON.parse(await fs.readFile(path.join(directory,'candidate.json'),'utf8')); validateDatabase(candidate);
  const validation=JSON.parse(await fs.readFile(path.join(directory,'validation.json'),'utf8')); if(!validation.readOnly||validation.productionChanged)throw Error('InvalidCandidateValidation');
  const result={target,candidateDirectory:directory,hash:digest(candidate),counts:Object.fromEntries(databaseTables.map(table=>[table,candidate[table].length])),verified:false,productionChanged:false};
  if(!process.argv.includes('--apply')){console.log(JSON.stringify(result));process.exit(0);}
  if(process.env.PDC_DATABASE_ID===target)throw Error('DestinationIsActiveLocally');
  const book=(await sheets.spreadsheets.get({spreadsheetId:target,includeGridData:true})).data;
  const blank=book.sheets.length===1&&book.sheets[0].properties.title==='Sheet1'&&(book.sheets[0].data??[]).every(block=>(block.rowData??[]).every(row=>(row.values??[]).every(cell=>!cell.userEnteredValue&&!cell.note)));
  if(!blank){
    const previousPath=argument('previous-import');if(!previousPath||!path.isAbsolute(previousPath))throw Error('DestinationNotBlank');
    const previous=JSON.parse(await fs.readFile(previousPath,'utf8'));
    if(!previous.verified||previous.target!==target||digest(await readTarget())!==previous.hash)throw Error('DestinationChangedSinceVerifiedImport');
    if(book.sheets.length!==databaseTables.length)throw Error('UnexpectedDestinationTables');
    if(databaseTables.some(table=>!book.sheets.some(sheet=>sheet.properties.title===table&&sheet.properties.sheetId===databaseSheetId(table))))throw Error('TableIdentityMismatch');
  }
  const requests=databaseTables.map(table=>{
    const properties={sheetId:databaseSheetId(table),title:table,gridProperties:{rowCount:Math.max(100,candidate[table].length+100),columnCount:Math.max(12,DATABASE_COLUMNS[table].length),frozenRowCount:1}};
    return blank?{addSheet:{properties}}:{updateSheetProperties:{properties,fields:'gridProperties.rowCount'}};
  });
  if(blank)for(const table of databaseTables)requests.push({repeatCell:{range:{sheetId:databaseSheetId(table),startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:0.94,green:0.96,blue:0.99},textFormat:{bold:true}}},fields:'userEnteredFormat'}});
  await sheets.spreadsheets.batchUpdate({spreadsheetId:target,requestBody:{requests}});
  for(const table of databaseTables){
    const values=[DATABASE_COLUMNS[table],...candidate[table].map(row=>DATABASE_COLUMNS[table].map(field=>row[field]??''))];
    // Clear only our previously verified inactive table, including obsolete tail rows.
    if(!blank)await sheets.spreadsheets.values.clear({spreadsheetId:target,range:`'${table}'`,requestBody:{}});
    for(let i=0;i<values.length;i+=1000)await sheets.spreadsheets.values.update({spreadsheetId:target,range:`'${table}'!A${i+1}`,valueInputOption:'RAW',requestBody:{values:values.slice(i,i+1000)}});
  }
  const restored=await readTarget();validateDatabase(restored);if(digest(restored)!==result.hash)throw Error('TargetReadbackMismatch');
  if(blank)await sheets.spreadsheets.batchUpdate({spreadsheetId:target,requestBody:{requests:[{deleteSheet:{sheetId:book.sheets[0].properties.sheetId}}]}});
  result.verified=true; result.verifiedAt=new Date().toISOString();
  await fs.writeFile(path.join(directory,'import.json'),JSON.stringify(result,null,2),{mode:0o600});
  console.log(JSON.stringify(result,null,2));
}catch(error){console.error(JSON.stringify({error:error.response?error.code||error.name:error.message,productionChanged:false}));process.exitCode=1;}
