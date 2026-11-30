import './lib/pdc-maintenance-env.mjs';
// Read-only audit. No Google Sheets mutations or credentials in the output.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {registerHooks} from 'node:module';
import {google} from 'googleapis';
const root=new URL('../src/',import.meta.url);
registerHooks({resolve(s,c,next){
 if(s==='server-only')return next('data:text/javascript,export{}',c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',root).href,c);
 if(s.startsWith('.')&&!/\.(js|ts|mjs)$/.test(s)&&c.parentURL?.startsWith(root.href))return next(s+(s.endsWith('schedule-generate-legacy')?'.js':'.ts'),c);
 return next(s,c);
}});
const {readScheduleDashboardTables,readOnepageProjectMeta}=await import('../src/lib/sheets.ts');
const {readStandardMilestoneLibrary}=await import('../src/lib/standard-milestone-library-store.ts');
const {importLegacySchedules,timelineDomain}=await import('../src/lib/project-schedule.ts');
const {readPlan}=await import('../src/lib/schedule-generator-model.ts');
const {productCategory}=await import('../src/lib/schedule-product-category.ts');
const sheets=google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets.readonly']})});
try {
 const [tables,metadata,library,source]=await Promise.all([readScheduleDashboardTables(),readOnepageProjectMeta(),readStandardMilestoneLibrary(),sheets.spreadsheets.values.get({spreadsheetId:process.env.SCHEDULE_GENERATE_SPREADSHEET_ID||'1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM',range:"'Schedule overview'"})]);
 const rows=source.data.values??[],header=rows[0]??[],existing=new Map();
 for(const row of rows.slice(1)){
  const name=row[header.indexOf('project_name')],json=header.map((h,i)=>h.startsWith('gantt_json_')?row[i]||'':'').join('');
  if(name&&json){if(existing.has(name))throw Error('Duplicate published project');existing.set(name,readPlan(JSON.parse(json)));}
 }
 const names=new Set([...existing.keys(),...Object.keys(tables['SW Schedule']),...Object.keys(tables['Camera Schedule'])]);
 const conflicts=[],unassigned=[],unknown=[],unmapped=[],reviewed=[];let swDates=0,cameraDates=0;
 for(const project of names){
  const family=metadata[project]?.productFamily||'',category=productCategory(family);
  const legacy={hw:tables['HW Schedule'][project]??{},sw:tables['SW Schedule'][project]??{},camera:tables['Camera Schedule'][project]??{}};
  const result=importLegacySchedules(project,existing.get(project)??null,legacy,library.catalog,category);conflicts.push(...result.conflicts);
  if(['Santos_26','Parker_27'].includes(project))reviewed.push({project,category,lanes:result.plan.timelines.filter(l=>timelineDomain(l)===(project==='Santos_26'?'SW':'Camera')).map(l=>({name:l.name,region:l.swRegion,pd:l.swPd,activeFields:l.milestones.filter(p=>!p.scheduleExcluded&&!p.standardHidden).length,archivedFields:l.milestones.filter(p=>p.scheduleExcluded).map(p=>p.name),archivedDates:l.milestones.filter(p=>p.scheduleExcluded).reduce((n,p)=>n+Number(!!p.date)+Number(!!p.cwvDate),0)}))});
  for(const lane of result.plan.timelines){
   const domain=timelineDomain(lane);if(domain!=='SW'&&domain!=='Camera')continue;
   const active=lane.milestones.filter(p=>!p.scheduleExcluded&&!p.standardHidden);
   const count=active.reduce((n,p)=>n+Number(!!p.date)+Number(!!p.cwvDate),0);
   if(domain==='SW')swDates+=count;else cameraDates+=count;
   if(domain==='SW'&&count&&!(lane.swPd??[]).length)unassigned.push({project,region:lane.swRegion});
   if(domain==='SW'&&count&&!category)unknown.push({project,family});
   for(const p of active)if(!p.standardFieldId&&(p.date||p.cwvDate))unmapped.push({project,timeline:lane.name,field:p.name});
  }
 }
 const report={readOnly:true,projects:names.size,swDates,cameraDates,conflicts,unassigned,unknown,unmapped,reviewed};
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'pdc-domain-audit-'));
 await fs.writeFile(path.join(directory,'audit.json'),JSON.stringify(report,null,2),{mode:0o600});
 console.log(JSON.stringify({...report,reportPath:path.join(directory,'audit.json')},null,2));
}catch(error){console.error(`Schedule audit failed (${error.code||error.name}). No data was written.`);process.exitCode=1;}
