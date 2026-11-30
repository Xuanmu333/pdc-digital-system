import './lib/pdc-maintenance-env.mjs';
// Explicit, guarded installation of a freshly verified candidate. Never deletes old sheets.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { resolve, join } from 'node:path';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const { RESOURCE_DATABASE_COLUMNS: columns, RESOURCE_DATABASE_TABLES: tables, validateResourceDatabase } = await import('../src/lib/resource-database-model.ts');
const { readResourceDatabase } = await import('../src/lib/resource-database-store.ts');
const spreadsheetId = '1GMxINYpqPzCy4FZV3DGJylVCmsmy6cBR7qslE19_crw';
const legacy = ['PDI&II', 'PDIII', 'PDIV'];
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote = name => `'${name.replaceAll("'", "''")}'`;
const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
const options = { timeout: 30_000, retry: false };

async function main() {
  const directoryArg = process.argv.find(a => a.startsWith('--candidate-dir='));
  assert.ok(directoryArg, 'A verified candidate directory is required');
  const directory = resolve(directoryArg.slice('--candidate-dir='.length));
  const report = JSON.parse(await readFile(join(directory, 'report.json'), 'utf8'));
  const candidate = JSON.parse(await readFile(join(directory, 'candidate-database.json'), 'utf8')).data;
  assert.equal(process.env.RESOURCE_SPREADSHEET_ID, spreadsheetId);
  assert.equal(report.spreadsheetId, spreadsheetId);
  assert.ok(Date.now() - Date.parse(report.verifiedAt) < 30 * 60_000, 'Candidate must be verified within 30 minutes');
  validateResourceDatabase(candidate);
  const service = JSON.parse(execFileSync('../.tools/bin/gcloud', ['run', 'services', 'describe', 'pdc-program-management', '--project', 'pdc-digital-system', '--region', 'asia-east1', '--format=json'], { encoding: 'utf8' }));
  const env = Object.fromEntries(service.spec.template.spec.containers[0].env.map(e => [e.name, e.value]));
  assert.equal(env.RESOURCE_READ_ONLY, '1', 'Production must be in Resource maintenance mode');
  assert.equal(env.RESOURCE_STORAGE_MODE, 'legacy');
  assert.equal(env.RESOURCE_SPREADSHEET_ID, spreadsheetId);
  assert.equal(service.status.traffic.filter(t => t.percent > 0).length, 1);
  assert.equal(service.status.traffic.find(t => t.percent === 100)?.revisionName, service.status.latestReadyRevisionName);
  assert.match(service.status.latestReadyRevisionName, /resource-prep-/);
  const before = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  assert.deepEqual(before.sheets.map(s => s.properties.title).sort(), [...legacy].sort(), 'Unexpected or already migrated sheets');
  const readLegacy = async () => (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges: legacy.map(quote), valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data;
  const values = await readLegacy();
  assert.equal(hash(values), report.sourceHash, 'Source changed after verification');
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ ready: true, tables: report.tables, maintenanceVerified: true })); return; }
  await writeFile(join(directory, 'pre-migration-full-workbook.json'), JSON.stringify(before), { mode: 0o600 });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  const backupNames = legacy.map(name => `${name}_backup_${stamp}`);
  const backupIds = [730011, 730012, 730013];
  const ids = { projects: 730001, assignments: 730002, capacities: 730003, allocations: 730004, unitemized: 730005 };
  const manifest = { createdAt: new Date().toISOString(), spreadsheetId, sourceHash: report.sourceHash, backupNames, backupIds, tableIds: ids, maintenanceRevision: service.status.latestReadyRevisionName, verified: false };
  const saveManifest = () => writeFile(join(directory, 'migration-manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await saveManifest();
  await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: legacy.map((name, i) => ({ duplicateSheet: { sourceSheetId: before.sheets.find(s => s.properties.title === name).properties.sheetId, newSheetId: backupIds[i], newSheetName: backupNames[i] } })) } }, options);
  const copied = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  for (const [i, name] of legacy.entries()) {
    const original = before.sheets.find(s => s.properties.title === name);
    const copy = copied.sheets.find(s => s.properties.title === backupNames[i]);
    assert.deepEqual(copy.data, original.data, 'Native backup cell values, formulas or formatting mismatch');
    const merges = sheet => (sheet.merges ?? []).map(range => Object.fromEntries(Object.entries(range).filter(([key]) => key !== 'sheetId')));
    assert.deepEqual(merges(copy), merges(original));
  }
  manifest.backupVerified = true;
  await saveManifest();
  assert.equal(hash(await readLegacy()), report.sourceHash, 'Source changed during backup');
  const requests = [];
  for (const table of Object.keys(tables)) {
    const sheetId = ids[table], headers = columns[table], rows = [headers, ...candidate[table].map(row => headers.map(h => row[h]))];
    requests.push({ addSheet: { properties: { sheetId, title: tables[table], index: Object.keys(tables).indexOf(table), gridProperties: { rowCount: Math.max(100, rows.length + 20), columnCount: headers.length, frozenRowCount: 1, hideGridlines: true } } } });
    requests.push({ updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: rows.map(row => ({ values: row.map(value => ({ userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } })) })), fields: 'userEnteredValue' } });
    const range = { sheetId, startRowIndex: 0, endRowIndex: rows.length, startColumnIndex: 0, endColumnIndex: headers.length };
    requests.push({ repeatCell: { range, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10 }, verticalAlignment: 'MIDDLE', wrapStrategy: 'CLIP' } }, fields: 'userEnteredFormat' } });
    requests.push({ repeatCell: { range: { ...range, endRowIndex: 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .11, green: .17, blue: .26 }, horizontalAlignment: 'CENTER', textFormat: { fontFamily: 'Arial', fontSize: 10, bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: 'userEnteredFormat' } });
    requests.push({ setBasicFilter: { filter: { range } } }, { updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: rows.length }, properties: { pixelSize: 28 }, fields: 'pixelSize' } });
    headers.forEach((column, i) => {
      requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: column === 'roadmap_project_id' ? 550 : column.endsWith('_id') ? 300 : column === 'project_name' ? 210 : 165 }, fields: 'pixelSize' } });
      if (column === 'sort_order') requests.push({ repeatCell: { range: { ...range, startRowIndex: 1, startColumnIndex: i, endColumnIndex: i + 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '0' } } }, fields: 'userEnteredFormat.numberFormat' } });
    });
  }
  for (const sheetId of backupIds) requests.push({ updateSheetProperties: { properties: { sheetId, hidden: true }, fields: 'hidden' } });
  await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } }, options);
  const installed = (await readResourceDatabase(api, spreadsheetId)).data;
  assert.deepEqual(installed, candidate, 'Installed records differ from verified candidate');
  assert.equal(hash(await readLegacy()), report.sourceHash, 'Original source changed');
  manifest.verified = true; manifest.installedHash = hash(installed); await saveManifest();
  console.log(JSON.stringify({ verified: true, tables: report.tables, backupNames, directory, installedHash: manifest.installedHash }));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
