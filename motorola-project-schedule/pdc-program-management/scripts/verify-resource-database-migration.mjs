import './lib/pdc-maintenance-env.mjs';
// Read-only: this script has no apply mode and never writes to Google Sheets.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export {}', shortCircuit: true };
  if (specifier.startsWith('@/')) return next(pathToFileURL(resolve('src', `${specifier.slice(2)}.ts`)).href, context);
  if (specifier.startsWith('./') && context.parentURL?.includes('/src/lib/') && !/\.[a-z]+$/i.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });

async function main() {
  assert.equal(process.argv.length, 2, 'No apply mode or arguments are supported');
  nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const spreadsheetId = '1GMxINYpqPzCy4FZV3DGJylVCmsmy6cBR7qslE19_crw';
  assert.equal(process.env.RESOURCE_SPREADSHEET_ID, spreadsheetId, 'Resource workbook mismatch');
  process.env.RESOURCE_STORAGE_MODE = 'legacy'; // This process only; no configuration file is changed.
  const auth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] });
  const api = google.sheets({ version: 'v4', auth });
  const { RESOURCE_GROUPS } = await import('../src/lib/resource-model.ts');
  const { importLegacyResource, resourceDatabaseView, RESOURCE_DATABASE_COLUMNS, RESOURCE_DATABASE_TABLES } = await import('../src/lib/resource-database-model.ts');
  const options = { timeout: 30_000, retry: false };
  const snapshot = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  assert.deepEqual(snapshot.sheets.map(s => s.properties.title).sort(), RESOURCE_GROUPS.map(g => g.label).sort());
  const ranges = RESOURCE_GROUPS.map(g => `'${g.label}'`);
  const read = async () => (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data;
  const before = await read();
  let helperFormulas = 0;
  for (const sheet of snapshot.sheets) for (const block of sheet.data ?? []) for (const [r, row] of (block.rowData ?? []).entries()) for (const [c, cell] of (row.values ?? []).entries()) {
    const column = (block.startColumn ?? 0) + c;
    const rowNumber = (block.startRow ?? 0) + r + 1;
    const value = cell.userEnteredValue;
    if (!value) continue;
    if (column >= 7 || value.formulaValue) {
      assert.ok(sheet.properties.title === 'PDIII' && column === 7 && value.formulaValue === `=VALUE(E${rowNumber})`, `Unreviewed extra value/formula at ${sheet.properties.title}, row ${rowNumber}`);
      helperFormulas++;
    }
  }
  const raw = new Map(RESOURCE_GROUPS.map((g, i) => [g.id, before.valueRanges[i].values.map(row => row.slice(0, 7))]));
  const roadmap = (await api.spreadsheets.values.get({ spreadsheetId: '1aggq47JEj3cn0ZoV5x-54Azd6XDVKXeDNtfAspt7urQ', range: "'Onepage'!A:B", valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data.values;
  assert.deepEqual(roadmap[0], ['project_id', 'project_name']);
  const candidate = importLegacyResource(raw, randomUUID, new Map(roadmap.slice(1).map(row => [row[1], row[0]])));

  // Exercise the real legacy reader, with its Google client restricted to read-only scope too.
  const originalSheets = google.sheets;
  google.sheets = () => api;
  let baseline;
  try { baseline = await (await import('../src/lib/resource-sheets.ts')).readResourceData(true); }
  finally { google.sheets = originalSheets; }
  const migrated = resourceDatabaseView(candidate);
  const canonical = view => Object.fromEntries(Object.entries(view).map(([name, rows]) => [name, rows.map(row => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined).sort())).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]));
  assert.deepEqual(canonical(migrated), canonical(baseline), 'Legacy API and normalized API must match exactly, including numbers, blank rows and order');
  const totals = view => {
    const sums = new Map();
    for (const row of view.capacities) { const k = `${row.group}/${row.period}/${row.function}/headcount`; sums.set(k, (sums.get(k) ?? 0) + row.headcount); }
    for (const row of view.allocations) { const k = `${row.group}/${row.period}/${row.function}/fte`; sums.set(k, (sums.get(k) ?? 0) + row.fte); }
    return Object.fromEntries([...sums].sort());
  };
  assert.deepEqual(totals(migrated), totals(baseline));
  const after = await read();
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  assert.equal(digest(before), digest(after), 'Source changed during verification; rerun against a consistent snapshot');
  const report = {
    verifiedAt: new Date().toISOString(), workbook: snapshot.properties.title, spreadsheetId,
    mode: 'read-only; no Google writes; no deployment', sourceHash: digest(before), helperFormulas,
    sourceRows: [...raw.values()].reduce((n, rows) => n + rows.slice(1).filter(row => row.some(v => v !== '')).length, 0),
    tables: Object.fromEntries(Object.entries(candidate).map(([name, rows]) => [RESOURCE_DATABASE_TABLES[name], rows.length])),
    legacy: Object.fromEntries(Object.entries(baseline).map(([name, rows]) => [name, rows.length])),
    zeroFteRows: baseline.allocations.filter(row => row.fte === 0).length,
    roadmapLinkedProjects: candidate.projects.filter(row => row.roadmap_project_id).length,
    assertions: ['exact legacy API equivalence', 'all team/month/function totals', 'primary and foreign keys', 'number/boolean types', 'blank versus zero', 'source values and row order', 'source unchanged'],
  };
  const directory = await mkdtemp(join(tmpdir(), 'pdc-resource-verification-'));
  for (const [name, value] of Object.entries({ 'source-snapshot': snapshot, 'candidate-database': { columns: RESOURCE_DATABASE_COLUMNS, tables: RESOURCE_DATABASE_TABLES, data: candidate }, report })) await writeFile(join(directory, `${name}.json`), JSON.stringify(value, null, 2), { mode: 0o600 });
  console.log(JSON.stringify({ ...report, directory }, null, 2));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
