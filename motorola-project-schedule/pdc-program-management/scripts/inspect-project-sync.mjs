import './lib/pdc-maintenance-env.mjs';
// Read-only verification. Never calls a write or rename operation.
import { registerHooks } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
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
  const {readRoadmapDatabase}=await import('../src/lib/roadmap-database-store.ts');
  const {readUnifiedDatabase}=await import('../src/lib/unified-database-store.ts');
  const {syncProjectMaster}=await import('../src/lib/project-master.ts');
  const {planProjectRename}=await import('../src/lib/project-rename-store.ts');
  const sheets=google.sheets({version:'v4',timeout:30000,auth:new google.auth.GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets.readonly']})});
  const roadmap=await readRoadmapDatabase(sheets,process.env.ROADMAP_SPREADSHEET_ID,'Roadmap');
  const original=await readUnifiedDatabase(), copy=structuredClone(original);
  const counts=syncProjectMaster(copy,roadmap.data);
  console.log(JSON.stringify({mode:'read-only',counts,missing:copy.projects.filter(row=>!original.projects.some(old=>old.project_id===row.project_id)).map(row=>row.project_name)}));
  const changes=await planProjectRename(sheets,process.env.ROADMAP_SPREADSHEET_ID,process.argv[2] || 'Mario_27','Project_rename_validation_only');
  console.log(JSON.stringify({renamePreflight:'passed',cells:changes.length,workbooks:new Set(changes.map(row=>row.spreadsheetId)).size}));
} catch(error) { console.error(error.response?.data?.error?.message || error.message);process.exitCode=1; }
