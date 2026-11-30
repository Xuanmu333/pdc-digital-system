import './lib/pdc-maintenance-env.mjs';
// Read-only migration preflight. Prints counts and field names, never source content.
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const root = new URL('../src/', import.meta.url);
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !/\.(js|ts|mjs)$/.test(specifier) && context.parentURL?.startsWith(root.href)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });
const { readScheduleRows } = await import('../src/lib/schedule-template-store.ts');
const { readPlan } = await import('../src/lib/schedule-generator-model.ts');
const { buildScheduleStorage } = await import('../src/lib/schedule-storage.ts');
const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }) });
const titles = ['ganttData', 'Schedule overview', 'Schedule records', 'Schedule milestones', 'HW milestone mapping', 'Standard Milestones'];

try {
  const response = await api.spreadsheets.values.batchGet({
    spreadsheetId: process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || '1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM',
    ranges: titles.map(title => `'${title}'`), valueRenderOption: 'UNFORMATTED_VALUE',
  });
  const inputs = titles.map((title, i) => ({ title, rows: response.data.valueRanges[i].values || [] }));
  const prior = inputs.find(sheet => sheet.title === 'Schedule records').rows;
  const header = prior[0];
  const summary = { templates: 0, publishedSchedules: 0, timelines: 0, milestones: 0, connections: 0, holidays: 0, annotations: 0, shapes: 0, archivedMilestones: 0, canonicalReadFailures: 0, maxPlanCharacters: 0 };
  const properties = { root: new Set(), timeline: new Set(), milestone: new Set(), settings: new Set() };
  for (const source of inputs.slice(0, 2)) for (const record of readScheduleRows(source.rows)) {
    summary[source.title === 'ganttData' ? 'templates' : 'publishedSchedules']++;
    summary.maxPlanCharacters = Math.max(summary.maxPlanCharacters, record.json.length);
    const raw = JSON.parse(record.json);
    let plan = raw.module === 'planning' ? raw.planningData : raw;
    const basis = prior.find(row => row[header.indexOf('source_sheet')] === source.title && row[header.indexOf('schedule_id')] === record.id)?.[header.indexOf('date_basis')];
    if (!plan.settings?.dateBasis && basis) plan = { ...plan, settings: { ...plan.settings, dateBasis: basis } };
    for (const key of Object.keys(plan)) properties.root.add(key);
    for (const key of Object.keys(plan.settings || {})) properties.settings.add(key);
    for (const lane of plan.timelines || []) {
      summary.timelines++;
      for (const key of Object.keys(lane)) properties.timeline.add(key);
      for (const point of lane.milestones || []) {
        summary.milestones++;
        for (const key of Object.keys(point)) properties.milestone.add(key);
        if (point.standardHidden || point.scheduleExcluded) summary.archivedMilestones++;
      }
    }
    summary.connections += (plan.generator?.connections || []).length;
    summary.annotations += (plan.generator?.annotations || []).length;
    summary.shapes += (plan.generator?.shapes || []).length;
    summary.holidays += (plan.holidays || []).length;
    try { readPlan(plan); } catch { summary.canonicalReadFailures++; }
  }
  const rebuilt = buildScheduleStorage(inputs);
  // Sheets drops trailing empty cells; compare padded rows, not raw array lengths.
  const normalize = rows => rows.map(row => Array.from({ length: rows[0].length }, (_, i) => row[i] ?? ''));
  for (const title of ['Schedule records', 'Schedule milestones']) summary[`${title}MatchesSource`] = JSON.stringify(normalize(rebuilt[title])) === JSON.stringify(normalize(inputs.find(sheet => sheet.title === title).rows));
  console.log(JSON.stringify({ readOnly: true, summary, properties: Object.fromEntries(Object.entries(properties).map(([key, values]) => [key, [...values].sort()])) }, null, 2));
  if (summary.canonicalReadFailures) process.exitCode = 1;
} catch (error) {
  console.error(`Migration preflight failed (${error.code || error.name}). No data was written.`);
  process.exitCode = 1;
}
