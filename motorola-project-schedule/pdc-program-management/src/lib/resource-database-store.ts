import { randomUUID } from 'node:crypto';
import type { sheets_v4 } from 'googleapis';
import { changeResourceDatabase, RESOURCE_DATABASE_COLUMNS, RESOURCE_DATABASE_TABLES, validateResourceDatabase, type ResourceChange, type ResourceDatabase } from './resource-database-model';

type Table = keyof ResourceDatabase;
const OPTIONS = { timeout: 12_000, retry: false } as const;
export const normalizedResourceEnabled = () => process.env.RESOURCE_STORAGE_MODE === 'normalized-v1';

export async function readResourceDatabase(api: sheets_v4.Sheets, spreadsheetId: string) {
  const metadata = await api.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties)' }, OPTIONS);
  const properties = metadata.data.sheets?.map(sheet => sheet.properties!) ?? [];
  const tables = Object.keys(RESOURCE_DATABASE_TABLES) as Table[];
  if (tables.some(table => !properties.some(sheet => sheet.title === RESOURCE_DATABASE_TABLES[table]))) throw new Error('Resource 数据库表不完整；不会回退到旧数据。');
  const values = await api.spreadsheets.values.batchGet({ spreadsheetId, ranges: tables.map(table => `'${RESOURCE_DATABASE_TABLES[table]}'`), valueRenderOption: 'UNFORMATTED_VALUE' }, OPTIONS);
  const data = {} as ResourceDatabase;
  tables.forEach((table, index) => {
    const rows = values.data.valueRanges?.[index]?.values ?? [];
    const columns = RESOURCE_DATABASE_COLUMNS[table];
    if (JSON.stringify(rows[0]) !== JSON.stringify(columns)) throw new Error(`Resource 字段不匹配: ${RESOURCE_DATABASE_TABLES[table]}`);
    const records = rows.slice(1).filter(row => row.some(value => value !== '')).map(row => {
      if (row.length > columns.length) throw new Error('Unknown Resource database column');
      return Object.fromEntries(columns.map((column, i) => [column, row[i] ?? '']));
    });
    Object.assign(data, { [table]: records });
  });
  validateResourceDatabase(data);
  return { data, properties };
}

const queues = new Map<string, Promise<unknown>>();
// Atomic batch + one application writer instance; Sheets is not a transactional SQL database.
export async function writeResourceDatabase(api: sheets_v4.Sheets, spreadsheetId: string, change: ResourceChange) {
  if (process.env.RESOURCE_READ_ONLY === '1') throw new Error('Resource 正在维护，请稍后重试。');
  const run = async () => {
    const { data: before, properties } = await readResourceDatabase(api, spreadsheetId);
    const after = changeResourceDatabase(before, change, randomUUID);
    const requests: sheets_v4.Schema$Request[] = [];
    for (const table of Object.keys(RESOURCE_DATABASE_TABLES) as Table[]) {
      if (JSON.stringify(before[table]) === JSON.stringify(after[table])) continue;
      const sheet = properties.find(item => item.title === RESOURCE_DATABASE_TABLES[table])!;
      const height = Math.max(before[table].length, after[table].length) + 1;
      if (height > sheet.gridProperties!.rowCount!) requests.push({ appendDimension: { sheetId: sheet.sheetId, dimension: 'ROWS', length: height - sheet.gridProperties!.rowCount! } });
      requests.push({ updateCells: {
        range: { sheetId: sheet.sheetId, startRowIndex: 1, endRowIndex: height, startColumnIndex: 0, endColumnIndex: RESOURCE_DATABASE_COLUMNS[table].length },
        rows: after[table].map(row => ({ values: RESOURCE_DATABASE_COLUMNS[table].map(column => {
          const value = (row as unknown as Record<string, string | number | boolean>)[column];
          return { userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } };
        }) })), fields: 'userEnteredValue',
      } });
    }
    if (requests.length) await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } }, OPTIONS);
  };
  const request = (queues.get(spreadsheetId) ?? Promise.resolve()).catch(() => {}).then(run);
  queues.set(spreadsheetId, request);
  try { await request; } finally { if (queues.get(spreadsheetId) === request) queues.delete(spreadsheetId); }
}
