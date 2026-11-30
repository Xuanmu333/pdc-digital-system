import type { ScheduleSheet } from './schedule-generate-sheet';

export const TEMPLATE_HEADERS = ['project_id', 'project_name', 'project_version', 'updated_at', ...Array.from({ length: 10 }, (_, i) => `gantt_json_${i + 1}`)];
type Cell = string | number | boolean;
export type StoredSchedule = { row: number; id: string; name: string; version: number; updatedAt: Cell; json: string };
export class ScheduleStorageSchemaError extends Error {}
const text = (value: unknown) => String(value ?? '');
const sameHeader = (actual: Cell[], expected: string[]) => expected.length === actual.length && expected.every((name, i) => name === actual[i] || name === 'gantt_json_1' && actual[i] === 'gantt_json');
const OWNED_CHUNK_HEADERS = ['user_id', ...TEMPLATE_HEADERS, 'user_permission'];
const DUPLICATE_TAIL_HEADERS = [...TEMPLATE_HEADERS, 'gantt_json_10', 'user_permission'];
// Old clients could append an owned row after the header was partially migrated.
// Its owner/version/timestamp positions distinguish it from canonical rows.
const ownedRowInPartialSheet = (header: Cell[], row: Cell[]) => sameHeader(header.slice(0, DUPLICATE_TAIL_HEADERS.length), DUPLICATE_TAIL_HEADERS)
  && header.slice(DUPLICATE_TAIL_HEADERS.length).every(value => value === '')
  && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text(row[0]))
  && Number.isInteger(Number(row[3])) && Number(row[3]) > 0
  && typeof row[4] === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(row[4]) && Number.isFinite(Date.parse(row[4]));

/** Reads known legacy layouts without changing them or applying personal ACLs. */
export function readScheduleRows(rows: Cell[][]): StoredSchedule[] {
  if (!rows.length) return [];
  const header = [...rows[0]];
  while (header.at(-1) === '') header.pop();
  const legacy = ['user_id', 'project_id', 'project_name', 'gantt_json', 'updated_at', 'user_permission'];
  const duplicateTail = sameHeader(header, DUPLICATE_TAIL_HEADERS);
  if (!duplicateTail && ![TEMPLATE_HEADERS, OWNED_CHUNK_HEADERS, legacy].some(expected => sameHeader(header, expected))) throw new ScheduleStorageSchemaError('Unexpected schedule columns.');
  const seen = new Set<string>();
  return rows.slice(1).flatMap((row, index) => {
    if (!row.some(value => value !== '')) return [];
    if (row.slice(header.length).some(value => value !== '')) throw new ScheduleStorageSchemaError('Unexpected data outside schedule columns.');
    const ownedRow = ownedRowInPartialSheet(header, row), columns = ownedRow ? OWNED_CHUNK_HEADERS : header;
    const at = (field: string) => row[columns.indexOf(field)];
    // A partial ownership migration left this extra chunk header behind. Never
    // concatenate it twice or discard a different, potentially meaningful value.
    if (duplicateTail && !ownedRow && text(row[14]) && text(row[14]) !== text(row[13])) throw new ScheduleStorageSchemaError('Conflicting duplicate schedule JSON column; original data has not been changed.');
    const id = text(at('project_id')).trim();
    if (!id || seen.has(id)) throw new Error('Missing or duplicate schedule ID; resolve before removing ownership.');
    seen.add(id);
    const chunks = columns.length === 6 ? [at('gantt_json')] : Array.from({ length: 10 }, (_, i) => at(i === 0 && columns.includes('gantt_json') ? 'gantt_json' : `gantt_json_${i + 1}`));
    const json = chunks.map(text).join('');
    JSON.parse(json);
    const version = columns.length === 6 ? 1 : Number(at('project_version'));
    if (!Number.isInteger(version) || version < 1) throw new Error('Invalid schedule version.');
    return [{ row: index + 2, id, name: text(at('project_name')), version, updatedAt: at('updated_at') ?? '', json }];
  });
}

function chunks(json: string) {
  if (json.length > 450_000) throw new Error('Schedule exceeds storage capacity.');
  JSON.parse(json);
  let position = 0;
  const result = Array.from({ length: 10 }, () => {
    let end = Math.min(position + 45_000, json.length);
    const last = json.charCodeAt(end - 1);
    if (end < json.length && last >= 0xD800 && last <= 0xDBFF) end--;
    const part = json.slice(position, end); position = end; return part;
  });
  if (position < json.length) throw new Error('Schedule exceeds storage capacity.');
  return result;
}

export function sharedTemplateRows(rows: Cell[][]): Cell[][] {
  return [[...TEMPLATE_HEADERS], ...readScheduleRows(rows).map(record => [record.id, record.name, record.version, record.updatedAt, ...chunks(record.json)])];
}

/** Authorization belongs to the API's page permissions, never the creator email. */
export function createSharedTemplateService(sheet: ScheduleSheet) {
  const records = () => readScheduleRows(sheet.rows);
  const find = (id: string) => records().find(record => record.id === id);
  const write = (record: StoredSchedule) => {
    if (!sheet.rows.length) sheet.getRange(1, 1, 1, TEMPLATE_HEADERS.length).setValues([[...TEMPLATE_HEADERS]]);
    const existing = sheet.rows[record.row - 1] ?? [];
    const header = ownedRowInPartialSheet(sheet.rows[0], existing) ? OWNED_CHUNK_HEADERS : sheet.rows[0];
    const values = Array.from({ length: header.length }, (_, i) => existing[i] ?? '');
    if (header.length === 6) throw new Error('Migrate the legacy single-cell layout before saving.');
    const fields: Record<string, Cell> = { project_id: record.id, project_name: record.name, project_version: record.version, updated_at: record.updatedAt };
    const parts = chunks(record.json);
    parts.forEach((value, i) => { fields[`gantt_json_${i + 1}`] = value; });
    if (header.includes('gantt_json')) fields.gantt_json = parts[0];
    // Keep old deployments readable until the explicit schema cutover.
    if (header.includes('user_id') && !values[0]) {
      fields.user_id = 'schedule-templates@internal.invalid';
      fields.user_permission = 'everyone read';
    }
    header.forEach((field, i) => { if (text(field) in fields) values[i] = fields[text(field)]; });
    sheet.getRange(record.row, 1, 1, header.length).setValues([values.slice(0, header.length)]);
  };
  return {
    getProjectList: () => records().map(record => ({ project_id: record.id, project_name: record.name, project_version: record.version, updated_at: record.updatedAt })),
    loadGanttProject: (id: string) => {
      const record = find(id);
      if (!record) throw new Error('Schedule not found.');
      return { project_id: record.id, project_name: record.name, project_version: record.version, updated_at: record.updatedAt, gantt_json: record.json };
    },
    saveGanttProject: (id: string, name: string, json: string, baseVersion = 0, force = false) => {
      if (!id.trim() || !name.trim()) throw new Error('Schedule ID and name are required.');
      chunks(json);
      const previous = find(id), version = previous?.version ?? 0;
      if (!force && version !== baseVersion) return { ok: false, conflict: true, deleted: !previous, project_version: version };
      const record = { id, name, json, version: version + 1, updatedAt: new Date().toISOString(), row: previous?.row ?? sheet.rows.length + (sheet.rows.length ? 1 : 2) };
      write(record);
      return { ok: true, project_id: id, project_version: record.version, updated_at: record.updatedAt };
    },
    renameProject: (id: string, name: string) => {
      const previous = find(id);
      if (!previous || !name.trim()) throw new Error('Schedule and name are required.');
      write({ ...previous, name: name.trim(), version: previous.version + 1, updatedAt: new Date().toISOString() });
      return { ok: true };
    },
    deleteProject: (id: string) => {
      const previous = find(id);
      if (!previous) throw new Error('Schedule not found.');
      sheet.deleteRow(previous.row);
      return { ok: true };
    },
  };
}

export function runSharedTemplateAction(sheet: ScheduleSheet, action: string, args: unknown[]) {
  const service = createSharedTemplateService(sheet);
  switch (action) {
    case 'getProjectList': return service.getProjectList();
    case 'loadGanttProject': return service.loadGanttProject(text(args[0]));
    // Ignore the retired owner argument from previously loaded clients.
    case 'saveGanttProject': return service.saveGanttProject(text(args[0]), text(args[1]), text(args[2]), Number(args[4] ?? 0), args[5] === true || args[5] === 'true');
    case 'renameProject': return service.renameProject(text(args[0]), text(args[1]));
    case 'deleteProject': return service.deleteProject(text(args[0]));
    default: throw new Error('Unsupported template action.');
  }
}
