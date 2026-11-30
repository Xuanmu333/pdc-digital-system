import './lib/pdc-maintenance-env.mjs';
// Pre-cutover integration test. Creates/deletes only its own temporary template;
// restores the database revision only after every business row matches baseline.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {registerHooks} from 'node:module';
import nextEnv from '@next/env';
import {google} from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(),false,{info(){},error(){}});
registerHooks({resolve(s,c,next){if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/'))return next(`${s}.ts`,c);return next(s,c);}});
async function main(){
const target='15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk';
if(!process.argv.includes('--inactive-database-confirmed'))throw Error('InactiveDatabaseRequired');
process.env.PDC_DATABASE_ID=target;
const {readUnifiedDatabase,executeUnifiedSchedule}=await import('../src/lib/unified-database-store.ts');
const {readPlan}=await import('../src/lib/schedule-generator-model.ts');
const before=structuredClone(await readUnifiedDatabase());
const id=`migration-test:${randomUUID()}`,name='Migration verification (temporary)';
const plan=readPlan({settings:{},holidays:[],timelines:[{id:'test-lane',name:'Test',milestones:[{id:'test-point',name:'Validation',date:'2026-11-01',cwvDate:'2026-11-02',deps:[]}]}]});
const start=Date.now();let created=false;
try{
  const saved=await executeUnifiedSchedule('saveGanttProject',[id,name,JSON.stringify(plan),'',0,false],'migration-test');assert.equal(saved.project_version,1);created=true;
  const loaded=await executeUnifiedSchedule('loadGanttProject',[id],'migration-test');assert.equal(readPlan(JSON.parse(loaded.gantt_json)).timelines[0].milestones[0].cwvDate,'2026-11-02');
  plan.timelines[0].milestones[0].cwvDate=null;
  const cleared=await executeUnifiedSchedule('saveGanttProject',[id,name,JSON.stringify(plan),'',1,false],'migration-test');assert.equal(cleared.project_version,2);
  const restored=await executeUnifiedSchedule('loadGanttProject',[id],'migration-test');assert.equal(readPlan(JSON.parse(restored.gantt_json)).timelines[0].milestones[0].cwvDate,null);
  const stale=await executeUnifiedSchedule('saveGanttProject',[id,name,JSON.stringify(plan),'',1,false],'migration-test');assert.equal(stale.conflict,true);
}finally{
  if(created)await executeUnifiedSchedule('deleteProject',[id],'migration-test');
}
const after=structuredClone(await readUnifiedDatabase());
assert.equal(after.database_meta[0].revision,before.database_meta[0].revision+3);
after.database_meta[0].revision=before.database_meta[0].revision;
assert.deepEqual(after,before);
await google.sheets({version:'v4',auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})}).spreadsheets.values.update({spreadsheetId:target,range:"'database_meta'!B2",valueInputOption:'RAW',requestBody:{values:[[before.database_meta[0].revision]]}});
console.log(JSON.stringify({templateSave:true,load:true,clearDate:true,staleVersionRejected:true,testTemplateRemoved:true,businessDataUnchanged:true,elapsedMs:Date.now()-start}));
}
main().catch(error=>{console.error(JSON.stringify({error:error.response?error.code||error.name:error.message,testFailure:true}));process.exitCode=1;});
