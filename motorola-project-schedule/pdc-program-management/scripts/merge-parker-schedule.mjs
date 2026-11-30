import './lib/pdc-maintenance-env.mjs';
// One-off Parker merge. Read-only audit until an explicit --apply run.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { google } from 'googleapis';
import { registerHooks } from 'node:module';
import { mergeParkerPlans } from './lib/merge-parker-plans.mjs';
import { allMilestones, findMilestone, serializePlan } from '../src/lib/schedule-generator-model.ts';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
const hook = registerHooks({resolve(specifier, context, next) {
  if (['./schedule-dashboard', './schedule-template-store'].includes(specifier) && context.parentURL?.endsWith('/schedule-storage.ts')) return next(`${specifier}.ts`, context);
  if (specifier === './schedule-generator-model' && context.parentURL?.endsWith('/schedule-overview.ts')) return next(`${specifier}.ts`, context);
  return next(specifier, context);
}});
const { buildScheduleStorage, scheduleStorageRequests } = await import('../src/lib/schedule-storage.ts');
const { executeOverview, overviewPlan } = await import('../src/lib/schedule-overview.ts');
hook.deregister();

const spreadsheetId = process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM';
const client = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
const sourceTitles = ['ganttData', 'Schedule overview', 'Schedule records', 'Schedule milestones', 'HW milestone mapping'];
async function snapshot() {
  const { data } = await client.spreadsheets.get({ spreadsheetId, fields: 'properties.title,sheets.properties' });
  const sheets = await Promise.all(data.sheets.filter(sheet => sourceTitles.includes(sheet.properties.title)).map(async ({ properties: p }) => {
    const { data: cells } = await client.spreadsheets.values.get({ spreadsheetId, range: `'${p.title}'`, valueRenderOption: 'UNFORMATTED_VALUE' });
    return { title: p.title, id: p.sheetId, rowCount: p.gridProperties.rowCount, columnCount: p.gridProperties.columnCount, rows: cells.values || [] };
  }));
  return { title: data.properties.title, properties: data.sheets.map(sheet => sheet.properties), sheets };
}
function planning(row) { const raw = JSON.parse(row.slice(5, 15).join('')); return raw.module === 'planning' ? raw.planningData : raw; }
const key = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
try {
  const apply = process.argv.includes('--apply');
  const preparedRoot = apply ? await fs.readFile('/private/tmp/pdc-parker-merge-path', 'utf8') : null;
  if (apply) {
    try { const done = JSON.parse(await fs.readFile(path.join(preparedRoot, 'applied.json'), 'utf8')); console.log(JSON.stringify({ alreadyApplied: true, project: done.project })); process.exit(0); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const before = apply ? JSON.parse(await fs.readFile(path.join(preparedRoot, 'snapshot.json'), 'utf8')) : await snapshot();
  const source = before.sheets.find(sheet => sheet.title === 'ganttData');
  assert.ok(source, 'Missing source table.');
  const hits = source.rows.slice(1).filter(row => /^parker_(por|cwv)$/i.test(String(row[2]).trim()));
  assert.equal(hits.length, 2, 'Expected exactly two Parker source records.');
  const roadmapId = process.env.ROADMAP_SPREADSHEET_ID;
  assert.ok(roadmapId, 'Missing Roadmap configuration.');
  const { data: roadmap } = await client.spreadsheets.values.get({ spreadsheetId: roadmapId, range: "'Roadmap'!A1:ZZ500", valueRenderOption: 'UNFORMATTED_VALUE' });
  const projects = [...new Set((roadmap.values || []).flat().flatMap(value => String(value).split(/\n/)).map(value => value.trim()).filter(value => /parker/i.test(value)))];
  const root = preparedRoot || await fs.mkdtemp(path.join(os.tmpdir(), 'pdc-parker-merge-')); await fs.chmod(root, 0o700);
  await fs.writeFile(path.join(root, 'snapshot.json'), JSON.stringify(before), { mode: 0o600 });
  await fs.writeFile('/private/tmp/pdc-parker-merge-path', root);
  assert.deepEqual(projects, ['Parker_27'], 'Roadmap project is ambiguous.');
  const por = hits.find(row => key(row[2]) === 'parker_por'), cwv = hits.find(row => key(row[2]) === 'parker_cwv');
  const { plan, summary } = mergeParkerPlans(planning(por), planning(cwv), 'Parker_27');
  plan.mergeSources = { sheet: 'ganttData', por: { id: por[1], version: por[3] }, cwv: { id: cwv[1], version: cwv[3] } };
  const ids = new Set(before.properties.map(item => item.sheetId));
  const allocate = () => { let id=876600000; while(ids.has(id))id++; ids.add(id); return id; };
  const overviewBefore = before.sheets.find(sheet => sheet.title === 'Schedule overview');
  assert.ok(!overviewBefore?.rows.slice(1).some(row => row[1] === 'schedule-overview:Parker_27'), 'Parker already has a published schedule; inspect before overwriting.');
  const overview = new ScheduleSheet(overviewBefore?.id ?? allocate(), structuredClone(overviewBefore?.rows || []));
  const service = createScheduleService({ openById: () => ({ getSheetByName: () => overview }) }, { getActiveUser: () => ({ getEmail: () => 'schedule-overview@internal.invalid' }) }, spreadsheetId);
  assert.equal(executeOverview(service, 'Parker_27', overviewPlan('Parker_27', plan), 0).ok, true);
  const sourceNext = new ScheduleSheet(source.id, structuredClone(source.rows));
  const archivedRows = source.rows.flatMap((row,index) => hits.includes(row) ? [index + 1] : []).sort((a,b) => b-a);
  assert.equal(archivedRows.length, 2);
  archivedRows.forEach(row => sourceNext.deleteRow(row));
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '');
  const backupTabs = before.sheets.map((sheet,i) => ({ source: sheet.title, title: `Backup Parker ${stamp} ${i+1}`, id: allocate(), sourceId: sheet.id }));
  const inputs = before.sheets.filter(sheet => sheet.title !== 'Schedule overview').map(sheet => sheet.title === 'ganttData' ? { ...sheet, rows: sourceNext.rows } : sheet);
  inputs.push({ title: 'Schedule overview', id: overview.id, rows: overview.rows, rowCount: overviewBefore?.rowCount ?? 1000, columnCount: overviewBefore?.columnCount ?? 16 });
  const tables = buildScheduleStorage(inputs);
  const requests = backupTabs.flatMap(tab => [{duplicateSheet:{sourceSheetId:tab.sourceId,newSheetName:tab.title,newSheetId:tab.id}},{updateSheetProperties:{properties:{sheetId:tab.id,hidden:true},fields:'hidden'}}]);
  if (!overviewBefore) requests.push({addSheet:{properties:{sheetId:overview.id,title:'Schedule overview',gridProperties:{rowCount:1000,columnCount:16}}}});
  requests.push(...overview.requests,...sourceNext.requests,...scheduleStorageRequests(inputs,ids,tables));
  for (const original of allMilestones(plan)) {
    const loaded = findMilestone(executeOverview(service, 'Parker_27').plan, original.id);
    assert.equal(loaded.date, original.date); assert.equal(loaded.cwvDate, original.cwvDate);
  }
  await fs.writeFile(path.join(root, 'merged-plan.json'), serializePlan(plan), {mode:0o600});
  await fs.writeFile(path.join(root, 'merge-summary.json'), JSON.stringify({...summary,backupTabs}), {mode:0o600});
  if (apply) {
    const current = await snapshot();
    assert.deepEqual(current.sheets, before.sheets, 'Database changed since the prepared audit. Re-run the dry run.');
    await client.spreadsheets.batchUpdate({spreadsheetId,requestBody:{requests}});
    const after = await snapshot(),trim = rows => rows.map(row => {const copy=[...row];while(copy.at(-1)==='')copy.pop();return copy;});
    assert.deepEqual(after.sheets.find(sheet=>sheet.title==='ganttData').rows, trim(sourceNext.rows));
    assert.deepEqual(after.sheets.find(sheet=>sheet.title==='Schedule overview').rows, trim(overview.rows));
    for (const [title,rows] of Object.entries(tables)) assert.deepEqual(after.sheets.find(sheet=>sheet.title===title).rows,trim(rows),`Read-back mismatch: ${title}`);
    for (const tab of backupTabs) {
      const meta=after.properties.find(sheet=>sheet.sheetId===tab.id);assert.equal(meta.hidden,true);
      const {data:backup}=await client.spreadsheets.values.get({spreadsheetId,range:`'${tab.title}'`,valueRenderOption:'UNFORMATTED_VALUE'});
      assert.deepEqual(backup.values,before.sheets.find(sheet=>sheet.title===tab.source).rows,`Backup mismatch: ${tab.source}`);
    }
    const savedRow = after.sheets.find(sheet=>sheet.title==='Schedule overview').rows.find(row=>row[1]==='schedule-overview:Parker_27');
    const saved = planning(savedRow);
    for(const original of allMilestones(plan)) {const loaded=allMilestones(saved).find(point=>String(point.id)===String(original.id));assert.equal(loaded.porDate,original.date);assert.equal(loaded.cwvDate,original.cwvDate);}
    await fs.writeFile(path.join(root,'applied.json'),JSON.stringify({project:'Parker_27',summary,backupTabs,verified:true}),{mode:0o600});
  }
  console.log(JSON.stringify({database:before.title,...summary,backupTabs:backupTabs.map(tab=>({source:tab.source,title:tab.title})),sourceRowsArchived:archivedRows.length,applied:apply,verified:apply},null,2));
} catch (error) {
  console.error(error instanceof assert.AssertionError ? error.message.split('\n')[0] : `Parker audit failed (${error.code || error.status || error.name}).`);
  process.exitCode = 1;
}
