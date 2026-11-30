import type { sheets_v4 } from 'googleapis';
import type { RoadmapDatabase } from './roadmap-database-model';

const title = 'project_sync_queue';
const columns = ['project_id', 'project_name', 'is_cancelled', 'restore_requested'];

/** Written in the same batch as Roadmap, so a failed second-workbook save is retryable. */
export async function prepareProjectSync(sheets: sheets_v4.Sheets, spreadsheetId: string, before: RoadmapDatabase, after: RoadmapDatabase): Promise<sheets_v4.Schema$Request[]> {
  const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title,gridProperties.rowCount)' });
  const existing = metadata.data.sheets?.find(sheet => sheet.properties?.title === title)?.properties;
  const id = existing?.sheetId ?? 927041;
  const rows = after.projects.flatMap(project => {
    const entries = after.entries.filter(row => row.project_id === project.project_id);
    if (!entries.length) return [];
    const prior = before.entries.filter(row => row.project_id === project.project_id);
    const cancelled = entries.every(row => row.is_cancelled);
    return [[project.project_id, project.project_name, cancelled, !cancelled && prior.length > 0 && prior.every(row => row.is_cancelled)]];
  });
  const requests: sheets_v4.Schema$Request[] = [];
  if (!existing) requests.push({ addSheet: { properties: { sheetId: id, title, gridProperties: { rowCount: Math.max(1000, rows.length + 1), columnCount: columns.length, frozenRowCount: 1 } } } });
  else if ((existing.gridProperties?.rowCount ?? 0) < rows.length + 1) requests.push({ appendDimension: { sheetId: id, dimension: 'ROWS', length: rows.length + 1 - existing.gridProperties!.rowCount! } });
  requests.push({ updateCells: { range: { sheetId: id, startRowIndex: 0, startColumnIndex: 0, endColumnIndex: columns.length }, rows: [columns, ...rows].map(row => ({ values: row.map(value => ({ userEnteredValue: typeof value === 'boolean' ? { boolValue: value } : { stringValue: String(value) } })) })), fields: 'userEnteredValue' } });
  return requests;
}

export async function drainProjectSync(sheets: sheets_v4.Sheets, spreadsheetId: string) {
  const metadata = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
  if (!metadata.data.sheets?.some(sheet => sheet.properties?.title === title)) return;
  const result = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${title}'!A:D`, valueRenderOption: 'UNFORMATTED_VALUE' });
  const rows = result.data.values ?? [];
  if (JSON.stringify(rows[0]) !== JSON.stringify(columns)) throw new Error('Project synchronization queue headers changed.');
  if (rows.length < 2) return;
  const after: RoadmapDatabase = { projects: [], entries: [], prices: [], months: [], skus: [] };
  const before: RoadmapDatabase = structuredClone(after);
  for (const row of rows.slice(1)) {
    if (!row[0]) continue;
    if (typeof row[2] !== 'boolean' || typeof row[3] !== 'boolean') throw new Error('Invalid project synchronization state.');
    after.projects.push({ project_id: String(row[0]), project_name: String(row[1]) } as RoadmapDatabase['projects'][number]);
    const entry = { entry_id: String(row[0]), project_id: String(row[0]), price: 0, launch_month: '', is_cancelled: row[2], sort_order: 0 };
    after.entries.push(entry);
    if (row[3]) before.entries.push({ ...entry, is_cancelled: true });
  }
  const { synchronizeRoadmapProjects } = await import('./unified-database-store');
  await synchronizeRoadmapProjects(after, before);
  await sheets.spreadsheets.values.clear({ spreadsheetId, range: `'${title}'!A2:D` });
}
