import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const directory = dirname(fileURLToPath(import.meta.url));
const project = resolve(directory, '../motorola-project-schedule/pdc-program-management');
const require = createRequire(resolve(project, 'package.json'));
const { google } = require('googleapis');
const envFile = resolve(project, '.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
const auth = new google.auth.GoogleAuth({
  ...(keyFile ? { keyFile: resolve(project, keyFile) } : {}),
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
export const sheets = google.sheets({ version: 'v4', auth });
export const options = { timeout: 15000, retry: false };
export const spreadsheetId = '1SPN5QLEAo6YKhGSpGfPf-RKV_c6CFlvraQ3MFnTZ1sY';
export const headers = ['ID', 'Parent ID', 'Task', 'Start Date', 'End Date', 'Progress', 'Owner', 'Notes'];
const DAY = 86400000;
const epoch = Date.UTC(1899, 11, 30);
export class PlanError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validateTasks(tasks) {
  if (!Array.isArray(tasks) || tasks.length > 100) throw new PlanError('A plan supports up to 100 tasks.');
  const ids = new Set();
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || !/^[a-zA-Z0-9_-]{1,80}$/.test(task.id || '') || ids.has(task.id)) throw new PlanError('Task IDs are duplicated or invalid. Please reload.');
    ids.add(task.id);
    for (const [key, max] of [['name', 100], ['owner', 100], ['notes', 2000], ['parentId', 80]]) {
      if (typeof task[key] !== 'string' || task[key].length > max) throw new PlanError('Please check the length of names, owners and notes.');
    }
    if (!task.name.trim()) throw new PlanError('Please name every task.');
    if (!validDate(task.startDate) || !validDate(task.endDate)) throw new PlanError(`Dates for ${task.name} must use YYYY-MM-DD.`);
    if (task.startDate > task.endDate) throw new PlanError(`The end date for ${task.name} cannot precede its start date.`);
    if (!Number.isInteger(task.progress) || task.progress < 0 || task.progress > 100) throw new PlanError('Progress must be an integer from 0 to 100.');
  }
  for (const task of tasks.filter(t => t.parentId)) {
    const parent = tasks.find(t => t.id === task.parentId);
    if (!parent || parent.id === task.id || parent.parentId) throw new PlanError('Every subtask must belong to a valid workstream.');
    if (task.startDate < parent.startDate || task.endDate > parent.endDate) throw new PlanError(`Dates for ${task.name} must fall within ${parent.name}.`);
  }
  return tasks.map(t => ({ id: t.id, parentId: t.parentId, name: t.name.trim(), startDate: t.startDate, endDate: t.endDate, progress: t.progress, owner: t.owner.trim(), notes: t.notes.trim() }));
}
export function encodeTasks(tasks) {
  return [headers, ...tasks.map(t => [t.id, t.parentId, t.name, (Date.parse(t.startDate) - epoch) / DAY, (Date.parse(t.endDate) - epoch) / DAY, t.progress / 100, t.owner, t.notes])];
}
export function decodeRows(raw) {
  if (!raw.length) return [];
  if (headers.some((h, i) => raw[0]?.[i] !== h)) throw new PlanError('The sheet structure has changed. Keep these eight columns: ID, Parent ID, Task, Start Date, End Date, Progress, Owner, Notes.', 409);
  const date = value => typeof value === 'number' && Number.isFinite(value) ? new Date(epoch + value * DAY).toISOString().slice(0, 10) : String(value || '');
  return validateTasks(raw.slice(1).filter(row => row.some(v => v !== '')).map(row => ({
    id: String(row[0] || ''), parentId: String(row[1] || ''), name: String(row[2] || ''),
    startDate: date(row[3]), endDate: date(row[4]), progress: Math.round(Number(row[5] ?? 0) * 100), owner: String(row[6] || ''), notes: String(row[7] || ''),
  })));
}
const revisionOf = raw => createHash('sha256').update(JSON.stringify(raw)).digest('hex');
const range = title => `'${title.replaceAll("'", "''")}'!A1:H2001`;
export async function readPlan(sheetId = 0) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId, fields: 'properties.title,sheets.properties(sheetId,title,gridProperties)' }, options);
  const target = meta.data.sheets.find(s => s.properties.sheetId === sheetId)?.properties;
  if (!target) throw new PlanError('Plan worksheet not found. Check whether it was deleted.', 404);
  const response = await sheets.spreadsheets.values.get({ spreadsheetId, range: range(target.title), valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' }, options);
  const raw = response.data.values || [];
  return { tasks: decodeRows(raw), revision: revisionOf(raw), source: { title: meta.data.properties.title.trim(), tab: target.title, url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit#gid=${sheetId}` }, raw, target };
}
export async function savePlan(tasks, revision, sheetId = 0) {
  const clean = validateTasks(tasks);
  const current = await readPlan(sheetId);
  if (revision !== current.revision) throw new PlanError('The sheet has newer changes. Refresh the latest plan before saving. Your draft is preserved.', 409);
  const values = encodeTasks(clean);
  const length = Math.max(values.length, current.raw.length, 2);
  const rows = Array.from({ length }, (_, index) => ({ values: Array.from({ length: 8 }, (_, column) => {
    const value = values[index]?.[column];
    return value === undefined || value === '' ? {} : { userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value } };
  }) }));
  const requests = [];
  if (current.target.gridProperties.rowCount < length || current.target.gridProperties.columnCount < 8) requests.push({ updateSheetProperties: { properties: { sheetId, gridProperties: { rowCount: Math.max(length, current.target.gridProperties.rowCount), columnCount: Math.max(8, current.target.gridProperties.columnCount) } }, fields: 'gridProperties.rowCount,gridProperties.columnCount' } });
  requests.push({ updateCells: { range: { sheetId, startRowIndex: 0, endRowIndex: length, startColumnIndex: 0, endColumnIndex: 8 }, rows, fields: 'userEnteredValue' } });
  if (!current.raw.length) requests.push(
    { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
    { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 8 }, cell: { userEnteredFormat: { backgroundColor: { red: .09, green: .15, blue: .23 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } } } }, fields: 'userEnteredFormat' } },
    { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 8 }, properties: { pixelSize: 150 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 2, endIndex: 3 }, properties: { pixelSize: 230 }, fields: 'pixelSize' } },
    { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 7, endIndex: 8 }, properties: { pixelSize: 300 }, fields: 'pixelSize' } },
  );
  requests.push(
    { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: length, startColumnIndex: 3, endColumnIndex: 5 }, cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }, fields: 'userEnteredFormat.numberFormat' } },
    { repeatCell: { range: { sheetId, startRowIndex: 1, endRowIndex: length, startColumnIndex: 5, endColumnIndex: 6 }, cell: { userEnteredFormat: { numberFormat: { type: 'PERCENT', pattern: '0%' } } }, fields: 'userEnteredFormat.numberFormat' } },
  );
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } }, options);
  const saved = await readPlan(sheetId);
  if (JSON.stringify(saved.tasks) !== JSON.stringify(clean)) throw new PlanError('Save verification failed. Refresh to check the sheet. Your draft is preserved.', 502);
  return saved;
}
// Isolated integration checks create their own disposable tab, never modify the plan tab.
export async function createTestSheet(title) {
  const response = await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ addSheet: { properties: { title } } }] } }, options);
  return response.data.replies[0].addSheet.properties.sheetId;
}
export async function deleteTestSheet(sheetId) {
  if (sheetId === 0) throw new Error('Plan tab cannot be deleted by the test helper.');
  await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests: [{ deleteSheet: { sheetId } }] } }, options);
}
