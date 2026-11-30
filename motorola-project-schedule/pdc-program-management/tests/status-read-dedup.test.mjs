import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';
import { SCHEDULE_TABLES } from '../src/lib/schedule-dashboard.ts';

const header = ['Key', 'Project', 'Section', 'Week', 'Data', 'Saved At'];
const row = (project, risk) => [JSON.stringify([project, 'HW Heatmap', '2026-11-02']), project, 'HW Heatmap', '2026-11-02', JSON.stringify({ ME: risk }), ''];
const state = { tableReads: 0, historyReads: 0, rows: [header, row('A', 'low'), row('B', 'high')] };
const api = { spreadsheets: {
  get: async () => ({ data: { sheets: [{ properties: { title: 'Status Versions', sheetId: 1 } }] } }),
  values: {
    batchGet: async () => { state.tableReads++; return { data: { valueRanges: Object.values(SCHEDULE_TABLES).map(fields => ({ values: [[...fields]] })) } }; },
    get: async ({ range }) => {
      if (range.endsWith('!A1:F1')) return { data: { values: [header] } };
      assert.ok(range.endsWith('!A:F')); state.historyReads++;
      return { data: { values: [...state.rows] } };
    },
    append: async ({ requestBody }) => { state.rows.push(...requestBody.values); return { data: {} }; },
  },
} };
globalThis.__statusReadDedup = api;
const oldId = process.env.SCHEDULE_SPREADSHEET_ID;
process.env.SCHEDULE_SPREADSHEET_ID = 'test-status-read';
const root = new URL('../src/', import.meta.url);
const hook = registerHooks({ resolve(s, c, next) {
  if (s === 'googleapis') return next('data:text/javascript,' + encodeURIComponent('export const google={auth:{GoogleAuth:class{}},sheets:()=>globalThis.__statusReadDedup}'), c);
  if (s.startsWith('@/')) return next(new URL(s.slice(2) + '.ts', root).href, c);
  if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.startsWith(root.href)) return next(`${s}.ts`, c);
  return next(s, c);
} });
const { readScheduleDashboardTables, readProjectStatusVersions, saveStatusVersions } = await import('../src/lib/sheets.ts');
hook.deregister();
after(() => { delete globalThis.__statusReadDedup; if (oldId === undefined) delete process.env.SCHEDULE_SPREADSHEET_ID; else process.env.SCHEDULE_SPREADSHEET_ID = oldId; });

test('dashboard and project schedule share one Sheets batch read', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => readScheduleDashboardTables()));
  assert.equal(state.tableReads, 1);
  assert.ok(results.every(result => result === results[0]));
  await readScheduleDashboardTables();
  assert.equal(state.tableReads, 1);
});

test('all projects share one history read, preserve isolation, and refresh after saving', async () => {
  const [a, b, again] = await Promise.all([readProjectStatusVersions('A'), readProjectStatusVersions('B'), readProjectStatusVersions('A')]);
  assert.equal(state.historyReads, 1);
  assert.equal(a['HW Heatmap']['2026-11-02'].ME, 'low');
  assert.equal(b['HW Heatmap']['2026-11-02'].ME, 'high');
  assert.deepEqual(again, a);
  await saveStatusVersions('A', '2026-11-02', [{ sheet: 'HW Heatmap', record: { ME: 'middle' } }]);
  const saved = await readProjectStatusVersions('A');
  assert.equal(saved['HW Heatmap']['2026-11-02'].ME, 'middle');
  assert.equal(state.historyReads, 2);
});
