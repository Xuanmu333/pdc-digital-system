import './lib/pdc-maintenance-env.mjs';
// Read-only source inventory and private migration snapshot. Never logs credentials.
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import nextEnv from '@next/env';
import { google } from 'googleapis';
nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const spreadsheetId = '1SUxmW58TjHrko3i9Ujl91TPS-lAcFvEBkl7laSEvSvQ';
async function main() {
  if (process.env.COMPONENT_SPREADSHEET_ID !== spreadsheetId) throw new Error('Components workbook configuration mismatch');
  const api = google.sheets({ version: 'v4', auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'] }) });
  const workbook = (await api.spreadsheets.get({ spreadsheetId, includeGridData: true }, { timeout: 60_000, retry: false })).data;
  const directory = await mkdtemp(join(tmpdir(), 'pdc-component-migration-'));
  await writeFile(join(directory, 'source-full.json'), JSON.stringify(workbook), { mode: 0o600 });
  const tables = workbook.sheets.map(sheet => {
    const cells = sheet.data?.[0]?.rowData ?? [];
    const values = cells.map(row => (row.values ?? []).map(cell => cell.formattedValue ?? ''));
    while (values.length && values.at(-1).every(value => !value.trim())) values.pop();
    return { title: sheet.properties.title, hidden: sheet.properties.hidden ?? false, rows: Math.max(0, values.length - 1), headers: values[0] ?? [], formulas: cells.flatMap(r => r.values ?? []).filter(c => c.userEnteredValue?.formulaValue).length, merges: sheet.merges?.length ?? 0 };
  });
  const report = { spreadsheetId, workbook: workbook.properties.title, directory, sourceHash: createHash('sha256').update(JSON.stringify(workbook)).digest('hex'), tables };
  await writeFile(join(directory, 'inventory.json'), JSON.stringify(report, null, 2), { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
}
main().catch(error => { console.error(error.response?.data?.error?.message ?? error.message); process.exitCode = 1; });
