import './lib/pdc-maintenance-env.mjs';
// Narrow one-time repair: the three verified missing projects only. No reports or schedules are created.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
registerHooks({ resolve(s,c,next) {
  if(s==='server-only') return {url:'data:text/javascript,export {}',shortCircuit:true};
  if(s.startsWith('@/')) return next(pathToFileURL(resolve('src',`${s.slice(2)}.ts`)).href,c);
  if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`,c);
  return next(s,c);
}});
try {
  assert.deepEqual(process.argv.slice(2),['--apply']);
  assert.equal(process.env.PDC_DATABASE_ID,'15SE1GOVjXgeCfgQ6wMROsO8LLncuJwcxiLm-MDAeKOk');
  assert.equal(process.env.ROADMAP_SPREADSHEET_ID,'1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ');
  const {readRoadmapDatabase}=await import('../src/lib/roadmap-database-store.ts');
  const {readUnifiedDatabase,synchronizeRoadmapProjects}=await import('../src/lib/unified-database-store.ts');
  const sheets=google.sheets({version:'v4',timeout:30000,auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets']})});
  const roadmap=(await readRoadmapDatabase(sheets,process.env.ROADMAP_SPREADSHEET_ID,'Roadmap')).data;
  const before=await readUnifiedDatabase();
  const names=['Shanghai_27','Mario_27','Miata_27'];
  const projects=roadmap.projects.filter(row=>names.includes(row.project_name));
  assert.equal(projects.length,3);
  assert.ok(projects.every(project=>!before.projects.some(row=>row.project_name===project.project_name || row.project_id===project.project_id)), 'Already repaired or project identity changed; inspect before rerunning.');
  const entries=roadmap.entries.filter(row=>projects.some(project=>project.project_id===row.project_id));
  assert.ok(entries.every(row=>row.is_cancelled===false));
  const directory=await mkdtemp(join(tmpdir(),'pdc-project-sync-backup-'));
  const snapshot=(await sheets.spreadsheets.get({spreadsheetId:process.env.PDC_DATABASE_ID,includeGridData:true})).data;
  await writeFile(join(directory,'product-status-full-workbook.json'),JSON.stringify(snapshot),{mode:0o600});
  await writeFile(join(directory,'roadmap-source.json'),JSON.stringify(roadmap),{mode:0o600});
  const result=await synchronizeRoadmapProjects({...roadmap,projects,entries});
  assert.deepEqual(result,{added:3,completed:0,restored:0});
  const after=await readUnifiedDatabase();
  assert.deepEqual(after.projects.slice(0,before.projects.length),before.projects,'Existing project rows changed');
  for(const table of Object.keys(before).filter(key=>!['database_meta','projects'].includes(key))) assert.deepEqual(after[table],before[table],`Unexpected change to ${table}`);
  assert.deepEqual(after.projects.slice(before.projects.length).map(row=>row.project_name).sort(),[...names].sort());
  await writeFile(join(directory,'verification.json'),JSON.stringify({verified:true,names,result,rows:after.projects.length}),{mode:0o600});
  console.log(JSON.stringify({verified:true,names,result,projectRows:after.projects.length,backup:directory}));
} catch(error) { console.error(error.response?.data?.error?.message || error.message);process.exitCode=1; }
