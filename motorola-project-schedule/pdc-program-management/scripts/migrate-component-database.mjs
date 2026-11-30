import './lib/pdc-maintenance-env.mjs';
// Install only after a verified candidate and a deployed Components maintenance gate.
// Existing sheets are never renamed, hidden or deleted by this script.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash, randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { resolve, join } from 'node:path';
import nextEnv from '@next/env';
import { google } from 'googleapis';
import { componentDatabaseTables, parseComponentDatabase } from '../src/lib/component-database-model.ts';
registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const spreadsheetId = '1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ';
const quote = name => `'${name.replaceAll("'", "''")}'`;
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function main() {
  const arg = process.argv.find(a => a.startsWith('--candidate-dir='));
  assert.ok(arg, 'Supply --candidate-dir from a fresh successful verification');
  const directory = resolve(arg.slice('--candidate-dir='.length));
  const report = JSON.parse(await readFile(join(directory, 'report.json'), 'utf8'));
  const candidate = JSON.parse(await readFile(join(directory, 'candidate.json'), 'utf8'));
  const original = JSON.parse(await readFile(join(directory, 'source-full.json'), 'utf8'));
  assert.equal(report.spreadsheetId, spreadsheetId);
  assert.equal(process.env.COMPONENT_SPREADSHEET_ID, spreadsheetId);
  assert.ok(Date.now() - Date.parse(report.verifiedAt) < 30 * 60_000, 'Reverify the live source; candidate is stale');
  const tables = componentDatabaseTables(candidate);
  assert.deepEqual(parseComponentDatabase(tables), candidate);
  const service = JSON.parse(execFileSync('../.tools/bin/gcloud', ['run', 'services', 'describe', 'pdc-program-management', '--project', 'pdc-digital-system', '--region', 'asia-east1', '--format=json'], { encoding: 'utf8' }));
  const env = Object.fromEntries(service.spec.template.spec.containers[0].env.map(e => [e.name, e.value]));
  assert.equal(env.COMPONENT_READ_ONLY, '1', 'Deploy the Components write gate first');
  assert.equal(env.COMPONENT_STORAGE_MODE, 'legacy');
  assert.equal(env.COMPONENT_SPREADSHEET_ID, spreadsheetId);
  assert.equal(service.status.traffic.filter(t => t.percent > 0).length, 1);
  assert.equal(service.status.traffic.find(t => t.percent === 100)?.revisionName, service.status.latestReadyRevisionName);
  assert.match(service.status.latestReadyRevisionName, /components-prep-/);
  const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
  const options = { timeout: 60_000, retry: false };
  const before = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  assert.deepEqual(before.sheets.map(s => s.properties.title), original.sheets.map(s => s.properties.title), 'Unexpected/previously installed sheets');
  const ranges = original.sheets.map(s => quote(s.properties.title));
  const readSource = async () => ({
    formatted: (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMATTED_VALUE' }, options)).data,
    formulas: (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption: 'FORMULA' }, options)).data,
  });
  assert.equal(hash(await readSource()), report.sourceHash, 'Source changed after verification');
  if (!process.argv.includes('--apply')) { console.log(JSON.stringify({ ready: true, maintenanceVerified: true, tableCount: Object.keys(tables).length })); return; }
  await writeFile(join(directory, 'pre-install-full-backup.json'), JSON.stringify(before), { mode: 0o600 });
  const used = new Set(before.sheets.map(s => s.properties.sheetId));
  const nextId = () => { let id; do { id = randomInt(1_000_000, 2_000_000_000); } while (used.has(id)); used.add(id); return id; };
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  const backups = before.sheets.map(s => ({ sourceId: s.properties.sheetId, title: `${s.properties.title}_backup_${stamp}`, id: nextId() }));
  const manifest = { spreadsheetId, sourceHash: report.sourceHash, backupVerified: false, installedVerified: false, maintenanceRevision: service.status.latestReadyRevisionName, backups, tables: {} };
  const saveManifest = () => writeFile(join(directory, 'migration-manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await saveManifest();
  await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: backups.map(b => ({ duplicateSheet: { sourceSheetId: b.sourceId, newSheetId: b.id, newSheetName: b.title } })) } }, options);
  const copied = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, options)).data;
  backups.forEach(b => {
    const source = before.sheets.find(s => s.properties.sheetId === b.sourceId), copy = copied.sheets.find(s => s.properties.sheetId === b.id);
    assert.deepEqual(copy.data, source.data, 'Backup data/formatting mismatch');
    const merges = s => (s.merges ?? []).map(({ sheetId: _, ...range }) => range);
    assert.deepEqual(merges(copy), merges(source));
  });
  manifest.backupVerified = true; await saveManifest();
  assert.equal(hash(await readSource()), report.sourceHash, 'Source changed during backup');
  const requests = [];
  for (const [title, rows] of Object.entries(tables)) {
    const sheetId = nextId(), width = rows[0].length;
    manifest.tables[title] = sheetId;
    requests.push({ addSheet: { properties: { title, sheetId, gridProperties: { rowCount: Math.max(100, rows.length + 20), columnCount: width, frozenRowCount: 1, hideGridlines: true } } } });
    requests.push({ updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: rows.map(row => ({ values: row.map(v => ({ userEnteredValue: typeof v === 'number' ? { numberValue: v } : typeof v === 'boolean' ? { boolValue: v } : { stringValue: v } })) })), fields: 'userEnteredValue' } });
    const range = { sheetId, startRowIndex: 0, endRowIndex: rows.length, startColumnIndex: 0, endColumnIndex: width };
    requests.push({ repeatCell: { range, cell: { userEnteredFormat: { textFormat: { fontFamily: 'Arial', fontSize: 10 }, verticalAlignment: 'MIDDLE', wrapStrategy: 'CLIP' } }, fields: 'userEnteredFormat' } });
    requests.push({ repeatCell: { range: { ...range, endRowIndex: 1 }, cell: { userEnteredFormat: { backgroundColor: { red: .11, green: .17, blue: .26 }, textFormat: { fontFamily: 'Arial', fontSize: 10, bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: 'userEnteredFormat' } });
    requests.push({ setBasicFilter: { filter: { range } } });
    rows[0].forEach((column, i) => requests.push({ updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: i, endIndex: i + 1 }, properties: { pixelSize: Math.max(column.endsWith('_id') ? 300 : 170, Math.min(460, column.length * 8 + 24)) }, fields: 'pixelSize' } }));
  }
  requests.push(...backups.map(b => ({ updateSheetProperties: { properties: { sheetId: b.id, hidden: true }, fields: 'hidden' } })));
  await saveManifest();
  await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } }, options);
  const names = Object.keys(tables), installed = (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges: names.map(quote), valueRenderOption: 'UNFORMATTED_VALUE' }, options)).data;
  assert.deepEqual(parseComponentDatabase(Object.fromEntries(names.map((n, i) => [n, installed.valueRanges[i].values]))), candidate, 'Installed records differ');
  assert.equal(hash(await readSource()), report.sourceHash, 'Legacy source changed');
  manifest.installedVerified = true; await saveManifest();
  console.log(JSON.stringify({ installedVerified: true, directory, nativeBackups: backups.length, tables: names.length, cutover: 'NOT performed' }));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
