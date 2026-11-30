import './lib/pdc-maintenance-env.mjs';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const model = await import('../src/lib/resource-database-model.ts');
const store = await import('../src/lib/resource-database-store.ts');
const spreadsheetId = '1GMxINYpqPzCy4FZV3DGJylVCmsmy6cBR7qslE19_crw';
const canonical = view => Object.fromEntries(Object.entries(view).map(([key, rows]) => [key, rows.map(r => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined).sort())).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]));
async function main() {
  const directory = resolve(process.argv.find(a => a.startsWith('--candidate-dir=')).slice('--candidate-dir='.length));
  const roundtrip = process.argv.includes('--roundtrip');
  const candidate = JSON.parse(await readFile(join(directory, 'candidate-database.json'), 'utf8')).data;
  const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: [`https://www.googleapis.com/auth/spreadsheets${roundtrip ? '' : '.readonly'}`] }) });
  const before = (await store.readResourceDatabase(api, spreadsheetId)).data;
  assert.deepEqual(canonical(model.resourceDatabaseView(before)), canonical(model.resourceDatabaseView(candidate)));
  let wrote = false;
  if (roundtrip) {
    const service = JSON.parse(execFileSync('../.tools/bin/gcloud', ['run', 'services', 'describe', 'pdc-program-management', '--project', 'pdc-digital-system', '--region', 'asia-east1', '--format=json'], { encoding: 'utf8' }));
    const env = Object.fromEntries(service.spec.template.spec.containers[0].env.map(e => [e.name, e.value]));
    assert.equal(env.RESOURCE_READ_ONLY, '1', 'Roundtrip only during maintenance');
    assert.equal(env.RESOURCE_SPREADSHEET_ID, spreadsheetId);
    const view = model.resourceDatabaseView(before);
    const matches = row => row.group === 'pdi-ii' && row.period === '2026-11';
    const change = { scope: 'period', group: 'pdi-ii', period: '2026-11', capacities: view.capacities.filter(matches), allocations: view.allocations.filter(matches) };
    assert.ok(change.capacities.length && change.allocations.length);
    const expected = model.changeResourceDatabase(before, change, () => { throw new Error('Roundtrip must not create entities'); });
    assert.deepEqual(canonical(model.resourceDatabaseView(expected)), canonical(view), 'Roundtrip would change business data');
    process.env.RESOURCE_READ_ONLY = '0'; // This verification process only; production remains read-only.
    const original = api.spreadsheets.batchUpdate.bind(api.spreadsheets);
    api.spreadsheets.batchUpdate = (...args) => { wrote = true; return original(...args); };
    await store.writeResourceDatabase(api, spreadsheetId, change);
    assert.deepEqual((await store.readResourceDatabase(api, spreadsheetId)).data, expected);
    assert.ok(wrote, 'Expected a real atomic write, not a no-op');
  }
  const meta = (await api.spreadsheets.get({ spreadsheetId, ranges: Object.values(model.RESOURCE_DATABASE_TABLES), includeGridData: true })).data;
  let booleans = 0;
  for (const sheet of meta.sheets) for (const block of sheet.data ?? []) for (const row of block.rowData ?? []) for (const cell of row.values ?? []) {
    assert.equal(cell.dataValidation?.condition?.type === 'BOOLEAN', false, 'Checkbox validation found');
    assert.equal(Boolean(cell.userEnteredValue?.formulaValue), false, 'Normalized business cells must not be formulas');
    if (typeof cell.userEnteredValue?.boolValue === 'boolean') booleans++;
  }
  assert.equal(booleans, before.assignments.length);
  const result = { verifiedAt: new Date().toISOString(), equivalentToCandidate: true, typedBooleans: booleans, checkboxRules: 0, realAtomicWriteVerified: wrote };
  await writeFile(join(directory, roundtrip ? 'write-verification.json' : 'installed-verification.json'), JSON.stringify(result, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(result));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
