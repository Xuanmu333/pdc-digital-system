import './lib/pdc-maintenance-env.mjs';
// Final, explicitly authorized cleanup. Removes only replaced business tables;
// keeps source files, hidden historical backups and the full backup workbooks.
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import nextEnv from '@next/env';
import {google} from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(),false,{info(){},error(){}});
const arg=name=>process.argv.find(value=>value.startsWith(`--${name}=`))?.slice(name.length+3);
const target='15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk';
const titles={
  '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM':['ganttData','Schedule records','Schedule milestones','HW milestone mapping','Schedule overview','Standard Milestones'],
  '1S6TstiTcW6zMFT55KShgl162YcpU-XSXEeuF9iNSGUw':['HW Schedule','SW Schedule','Camera Schedule','HW Heatmap','SW Heatmap','Camera Heatmap','HW Issues','SW Issues','Camera Issues','Status Versions'],
};
try{
  const directory=arg('backup-dir'),revision=arg('active-revision');
  if(!directory||!path.isAbsolute(directory)||!revision?.startsWith('pdc-program-management-'))throw Error('VerifiedBackupAndActiveRevisionRequired');
  const manifest=JSON.parse(await fs.readFile(path.join(directory,'manifest.json'),'utf8'));
  // Capture cloud configuration in memory only; never print environment values.
  const cloud=(type,name)=>JSON.parse(execFileSync('../.tools/bin/gcloud',['run',type,'describe',name,'--project','pdc-digital-system','--region','asia-east1','--format=json'],{encoding:'utf8',maxBuffer:4_000_000}));
  const service=cloud('services','pdc-program-management');
  if(service.status.traffic.some(item=>item.tag)||!service.status.traffic.some(item=>item.revisionName===revision&&item.percent===100))throw Error('OldRevisionsStillReachable');
  const active=cloud('revisions',revision),env=active.spec.containers[0].env;
  if(env.find(item=>item.name==='PDC_DATABASE_ID')?.value!==target||env.find(item=>item.name==='PDC_SCHEDULE_READ_ONLY')?.value==='1'||!active.status.conditions.some(item=>item.type==='Ready'&&item.status==='True'))throw Error('UnifiedDatabaseNotActive');
  // Freshly verify both source files and both full backups before deleting anything.
  execFileSync(process.execPath,['scripts/verify-unified-sources.mjs',`--backup-dir=${directory}`],{stdio:'pipe',timeout:120000});
  const check=JSON.parse(await fs.readFile(path.join(directory,'cutover-check.json'),'utf8'));
  if(!check.verified||Date.now()-Date.parse(check.checkedAt)>30000)throw Error('SourcesChangedOrBackupUnverified');
  const result={applied:false,activeRevision:revision,unifiedDatabase:target,removed:[],preservedSourceFiles:true,preservedFullBackups:true};
  if(!process.argv.includes('--apply')){console.log(JSON.stringify({...result,planned:titles}));process.exit(0);}
  const sheets=google.sheets({version:'v4',timeout:30000,auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
  for(const entry of manifest.backups){
    const expected=titles[entry.sourceId];if(!expected)throw Error('UnexpectedSourceFile');
    const metadata=(await sheets.spreadsheets.get({spreadsheetId:entry.sourceId,fields:'sheets.properties'})).data;
    const remove=expected.map(title=>{
      const sheet=metadata.sheets.find(sheet=>sheet.properties.title===title)?.properties;
      if(!sheet||!entry.copiedSheets.some(copy=>copy.title===title&&copy.sourceId===sheet.sheetId))throw Error('SourceIdentityChanged');
      return sheet;
    });
    const noticeId=999990000;if(metadata.sheets.some(sheet=>sheet.properties.sheetId===noticeId||sheet.properties.title==='Migration notice'))throw Error('ExistingMigrationNoticeRequiresReview');
    const values=[['Migration status','Unified database','Full backup','Verified at'],['Migrated — use unified database',`https://docs.google.com/spreadsheets/d/${target}/edit`,`https://docs.google.com/spreadsheets/d/${entry.backupId}/edit`,check.checkedAt]];
    await sheets.spreadsheets.batchUpdate({spreadsheetId:entry.sourceId,requestBody:{requests:[
      {addSheet:{properties:{sheetId:noticeId,title:'Migration notice',index:0,gridProperties:{rowCount:20,columnCount:4,frozenRowCount:1}}}},
      {updateCells:{start:{sheetId:noticeId,rowIndex:0,columnIndex:0},rows:values.map(row=>({values:row.map(value=>({userEnteredValue:{stringValue:value}}))})),fields:'userEnteredValue'}},
      ...remove.map(sheet=>({deleteSheet:{sheetId:sheet.sheetId}})),
    ]}});
    const after=(await sheets.spreadsheets.get({spreadsheetId:entry.sourceId,fields:'sheets.properties'})).data;
    if(after.sheets.some(sheet=>expected.includes(sheet.properties.title)))throw Error('OldTableRemovalNotConfirmed');
    const kept=metadata.sheets.filter(sheet=>!expected.includes(sheet.properties.title));
    if(kept.some(sheet=>!after.sheets.some(item=>item.properties.sheetId===sheet.properties.sheetId&&item.properties.title===sheet.properties.title)))throw Error('UnexpectedSourceTableChange');
    result.removed.push({sourceId:entry.sourceId,tables:expected,retainedHistoricalSheets:kept.length});
    await fs.writeFile(path.join(directory,'retirement.json'),JSON.stringify(result,null,2),{mode:0o600});
  }
  result.applied=true;await fs.writeFile(path.join(directory,'retirement.json'),JSON.stringify(result,null,2),{mode:0o600});
  console.log(JSON.stringify(result,null,2));
}catch(error){console.error(JSON.stringify({error:error.response?error.code||error.name:error.code||error.message,cleanupIncomplete:true}));process.exitCode=1;}
