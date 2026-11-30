import './lib/pdc-maintenance-env.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';
import { createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { google } from 'googleapis';
registerHooks({ resolve(s, c, next) {
  if (s.startsWith('@/')) return next(pathToFileURL(resolve('src', `${s.slice(2)}.ts`)).href, c);
  if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c);
  return next(s, c);
} });
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
async function main() {
  assert.equal(process.argv.length, 3, 'Supply the verified candidate directory; this script is read-only');
  const directory = resolve(process.argv[2]);
  const load = async name => JSON.parse(await readFile(join(directory, `${name}.json`), 'utf8'));
  const [candidate, expected, original, report, manifest] = await Promise.all(['candidate', 'expected-views', 'source-full', 'report', 'migration-manifest'].map(load));
  assert.equal(manifest.installedVerified, true); assert.equal(manifest.backupVerified, true);
  const spreadsheetId = '1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ';
  assert.equal(report.spreadsheetId, spreadsheetId); assert.equal(process.env.COMPONENT_SPREADSHEET_ID, spreadsheetId);
  const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }) });
  const options = { timeout: 60_000, retry: false }, quote = n => `'${n.replaceAll("'", "''")}'`;
  const names = Object.keys(manifest.tables);
  const result = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges: names.map(quote), valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data;
  const { parseComponentDatabase } = await import('../src/lib/component-database-model.ts');
  assert.deepEqual(parseComponentDatabase(Object.fromEntries(names.map((n, i) => [n, result.valueRanges[i].values]))), candidate);
  const grid = (await api.spreadsheets.get({ spreadsheetId, ranges: names.map(quote), includeGridData: true }, options)).data;
  for (const sheet of grid.sheets) for (const block of sheet.data ?? []) for (const row of block.rowData ?? []) for (const cell of row.values ?? []) {
    assert.ok(!cell.userEnteredValue?.formulaValue, 'Database must not contain spreadsheet formulas');
    assert.notEqual(cell.dataValidation?.condition?.type, 'BOOLEAN', 'No checkbox presentation in database');
    assert.ok(!cell.effectiveValue?.errorValue, 'Unexpected live formula error');
  }
  const ranges = original.sheets.map(s => quote(s.properties.title));
  const formatted = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMATTED_VALUE' }, options)).data;
  const formulas = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMULA' }, options)).data;
  assert.equal(createHash('sha256').update(JSON.stringify({ formatted, formulas })).digest('hex'), report.sourceHash, 'Original data changed');
  google.sheets = () => api;
  process.env.COMPONENT_STORAGE_MODE = 'normalized-v1';
  const readers = await import('../src/lib/component-sheets.ts');
  const { COMPONENT_SHEETS } = await import('../src/lib/component-standard.ts');
  for (const { title } of COMPONENT_SHEETS) {
    const actual = await readers.readComponentTable(title);
    assert.deepEqual({ headers: actual.headers, rows: actual.rows }, expected[title]);
    assert.equal(actual.revision, candidate.revision);
  }
  const overview = await readers.readComponentOverview();
  for (const table of overview.tables) assert.deepEqual({ headers: table.headers, rows: table.rows }, expected[table.sheet]);
  console.log(JSON.stringify({ verified: true, normalizedTables: names.length, records: Object.values(candidate.records).reduce((n, rows) => n + rows.length, 0), fields: candidate.fields.length, nativeBackups: manifest.backups.length, allDetailReaders: true, overview: true, sourceUnchanged: true, noFormulasOrCheckboxes: true }));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
