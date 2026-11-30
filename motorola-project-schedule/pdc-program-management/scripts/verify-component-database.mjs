import './lib/pdc-maintenance-env.mjs';
// Read-only against Google Sheets. Produces a private, verified migration candidate.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
registerHooks({ resolve(s, c, next) {
  if (s.startsWith('@/')) return next(pathToFileURL(resolve('src', `${s.slice(2)}.ts`)).href, c);
  if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c);
  return next(s, c);
} });
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const spreadsheetId = '1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function main() {
  assert.equal(process.env.COMPONENT_SPREADSHEET_ID, spreadsheetId);
  assert.equal(process.argv.length, 2, 'Read-only script; no apply mode');
  const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }) });
  const options = { timeout: 60_000, retry: false };
  const source = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  const roadmap = (await api.spreadsheets.values.get({ spreadsheetId: process.env.ROADMAP_SPREADSHEET_ID, range: "'Onepage'!A:B", valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data.values;
  assert.deepEqual(roadmap[0], ['project_id', 'project_name']);
  const { makeComponentCandidate, mergeCameraStandardView } = await import('./component-database-candidate.mjs');
  const { COMPONENT_DATABASE_TABLES, componentDatabaseTables, parseComponentDatabase } = await import('../src/lib/component-database-model.ts');
  const { COMPONENT_SHEETS } = await import('../src/lib/component-standard.ts');
  const candidate = makeComponentCandidate(source, roadmap.slice(1).map(r => ({ project_id: r[0], project_name: r[1] })));
  const tables = componentDatabaseTables(candidate.db);
  assert.deepEqual(parseComponentDatabase(tables), candidate.db, 'Database serialization changed records');
  // Compare the actual legacy and new application reader, including all presentation settings.
  const originalFactory = google.sheets;
  google.sheets = () => api;
  const readers = await import('../src/lib/component-sheets.ts');
  process.env.COMPONENT_STORAGE_MODE = 'legacy';
  const before = {};
  for (const { title } of COMPONENT_SHEETS) before[title] = await readers.readComponentTable(title, true);
  const overview = await readers.readComponentOverview(true);
  before.Camera = mergeCameraStandardView(before.Camera);
  overview.tables = overview.tables.map(t => t.sheet === 'Camera' ? mergeCameraStandardView(t) : t);
  const originalBatch = api.spreadsheets.values.batchGet;
  const ranges = source.sheets.map(s => `'${s.properties.title.replaceAll("'", "''")}'`);
  const current = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMATTED_VALUE' }, options)).data;
  const formulas = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMULA' }, options)).data;
  source.sheets.forEach((s, i) => {
    const rows = (s.data?.[0]?.rowData ?? []).map(r => (r.values ?? []).map(c => c.formattedValue ?? ''));
    const trim = values => { const out = values.map(r => { const row = [...r]; while (row.length && row.at(-1) === '') row.pop(); return row; }); while (out.length && !out.at(-1).length) out.pop(); return out; };
    assert.deepEqual(trim(current.valueRanges[i].values ?? []), trim(rows), `${s.properties.title} changed during verification`);
    // Sheets FORMULA renders a stored error with its message, unlike FORMATTED_VALUE.
    const entered = (s.data?.[0]?.rowData ?? []).map(r => (r.values ?? []).map(c => c.userEnteredValue?.formulaValue ?? c.effectiveValue?.numberValue ?? c.effectiveValue?.boolValue ?? c.effectiveValue?.stringValue ?? (c.effectiveValue?.errorValue ? `${c.formattedValue} (${c.effectiveValue.errorValue.message ?? ''})` : c.formattedValue ?? '')));
    assert.deepEqual(trim(formulas.valueRanges[i].values ?? []), trim(entered), `${s.properties.title} formula or underlying value changed`);
  });
  try {
    api.spreadsheets.values.batchGet = async ({ ranges }) => ({ data: { valueRanges: ranges.map(range => ({ values: tables[range.slice(1, -1).replaceAll("''", "'")] })) } });
    process.env.COMPONENT_STORAGE_MODE = 'normalized-v1';
    const withoutRevision = ({ revision: _, ...value }) => value;
    for (const { title } of COMPONENT_SHEETS) assert.deepEqual(withoutRevision(await readers.readComponentTable(title, true)), before[title], `Application view differs: ${title}`);
    assert.deepEqual(withoutRevision(await readers.readComponentOverview(true)), overview, 'Overview data/config differs');
  } finally { google.sheets = originalFactory; api.spreadsheets.values.batchGet = originalBatch; }
  const directory = await mkdtemp(join(tmpdir(), 'pdc-components-verified-'));
  const report = { spreadsheetId, verifiedAt: new Date().toISOString(), sourceHash: hash({ formatted: current, formulas }), directory, records: Object.fromEntries(Object.keys(COMPONENT_DATABASE_TABLES).map(c => [c, candidate.db.records[c].length])), projects: candidate.db.projects.length, linkedProjects: candidate.db.projects.filter(p => p.roadmap_project_id).length, fields: candidate.db.fields.length, derivedCells: Object.values(candidate.db.records).flat().reduce((n, r) => n + Object.keys(JSON.parse(r.derived_fields_json)).length, 0), issues: candidate.issues, assertions: ['All 11 source categories preserved', 'Exact values, blanks, row order, identifiers', 'Actual API reader equivalence for 10 detail pages and overview', 'Aggregation, badge colors, card order and filters unchanged', 'No spreadsheet formulas in new data', 'Primary keys, foreign keys and types validated', 'Source values and formulas unchanged'] };
  for (const [name, data] of Object.entries({ 'source-full': source, candidate: candidate.db, 'expected-views': candidate.expectedViews, report })) await writeFile(join(directory, `${name}.json`), JSON.stringify(data), { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
