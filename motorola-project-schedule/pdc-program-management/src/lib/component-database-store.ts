import { randomUUID } from 'node:crypto';
import type { sheets_v4 } from 'googleapis';
import { COMPONENT_DATABASE_TABLES, COMPONENT_SYSTEM_COLUMNS, componentDatabaseTables, componentFields, componentTableView, derivedFields, parseComponentDatabase, validateComponentDatabase, type ComponentDatabase, type ComponentField, type ComponentProject, type ComponentRecord } from './component-database-model';
import type { ComponentTableSave } from './component-sheets';
import { isComponentProjectHeader } from './component-standard';

const OPTIONS = { timeout: 20_000, retry: false } as const;
export const normalizedComponentsEnabled = () => process.env.COMPONENT_STORAGE_MODE === 'normalized-v1';
const quote = (name: string) => `'${name.replaceAll("'", "''")}'`;
const tableNames = [...Object.keys(COMPONENT_SYSTEM_COLUMNS), ...Object.values(COMPONENT_DATABASE_TABLES)];
let epoch = 0;
let cache: { id: string; at: number; data: ComponentDatabase } | null = null;
let pending: { id: string; promise: Promise<ComponentDatabase> } | null = null;
export function invalidateComponentDatabase() { epoch++; cache = null; pending = null; }
export async function readComponentDatabase(api: sheets_v4.Sheets, id: string, force = false): Promise<ComponentDatabase> {
  if (!force && cache?.id === id && Date.now() - cache.at < 60_000) return structuredClone(cache.data);
  if (!force && pending?.id === id) return structuredClone(await pending.promise);
  const started = epoch;
  const promise = (async () => {
    const response = await api.spreadsheets.values.batchGet({ spreadsheetId: id, ranges: tableNames.map(quote), valueRenderOption: 'UNFORMATTED_VALUE' }, OPTIONS);
    const data = parseComponentDatabase(Object.fromEntries(tableNames.map((name, i) => [name, response.data.valueRanges?.[i]?.values ?? []])));
    if (started === epoch) cache = { id, at: Date.now(), data };
    return data;
  })();
  if (!force) pending = { id, promise };
  try { return structuredClone(await promise); } finally { if (pending?.promise === promise) pending = null; }
}

export function changeComponentRecords(db: ComponentDatabase, category: string, input: ComponentTableSave, roadmap: Array<{ project_id: string; project_name: string }> = []) {
  const current = componentFields(db, category);
  const records = db.records[category];
  if (!records) throw new Error('Unknown component category');
  if (input.columnLayout) {
    const sources = input.columnLayout.flatMap(c => c.source === null ? [] : [c.source]);
    if (sources.some(i => !Number.isInteger(i) || i < 0 || i >= current.length) || new Set(sources).size !== sources.length || input.columnLayout.some(c => !c.header.trim())) throw new Error('无效的列定义');
    const fields = input.columnLayout.map((column, index): ComponentField => column.source === null
      ? { category, field_key: `field_${randomUUID().replaceAll('-', '')}`, display_name: column.header.trim(), data_type: isComponentProjectHeader(column.header) ? 'project' : 'text', sort_order: index }
      : { ...current[column.source], display_name: column.header.trim(), sort_order: index });
    const keep = new Set(fields.map(f => f.field_key));
    for (const row of records) {
      const rules = derivedFields(row);
      for (const f of current) if (!keep.has(f.field_key)) { delete row[f.field_key]; delete rules[f.field_key]; }
      row.derived_fields_json = JSON.stringify(rules);
      for (const f of fields) row[f.field_key] ??= '';
    }
    db.fields = [...db.fields.filter(f => f.category !== category), ...fields];
  }
  const fields = componentFields(db, category);
  const rows = [...records].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));
  const newRow = () => Object.fromEntries([['record_id', randomUUID()], ['sort_order', rows.length], ['derived_fields_json', '{}'], ...fields.map(f => [f.field_key, ''])]) as ComponentRecord;
  const set = (row: ComponentRecord, field: ComponentField, value: string) => {
    const rules = derivedFields(row);
    delete rules[field.field_key]; row.derived_fields_json = JSON.stringify(rules);
    if (field.data_type === 'project' && value) {
      let p = db.projects.find(p => p.project_name === value);
      if (!p) {
        const master = roadmap.find(p => p.project_name === value);
        if (!master) throw new Error('项目不在 Roadmap 中，请刷新后重试');
        p = { project_id: randomUUID(), project_name: value, roadmap_project_id: master.project_id } satisfies ComponentProject;
        db.projects.push(p);
      }
      row[field.field_key] = p.project_id;
    } else if (value !== '' && field.data_type === 'number') {
      if (!value.trim() || !Number.isFinite(Number(value))) throw new Error(`${field.display_name} 需要填写数值`);
      row[field.field_key] = Number(value);
    } else if (value !== '' && field.data_type === 'boolean') {
      if (!/^(true|false)$/i.test(value)) throw new Error(`${field.display_name} 需要填写 TRUE 或 FALSE`);
      row[field.field_key] = value.toLowerCase() === 'true';
    } else row[field.field_key] = value;
  };
  for (const cell of input.cells) {
    if (!Number.isInteger(cell.row) || cell.row < 0 || cell.row > 100_000 || !Number.isInteger(cell.column) || !fields[cell.column]) throw new Error('无效的单元格位置');
    while (rows.length <= cell.row) rows.push(newRow());
    set(rows[cell.row], fields[cell.column], cell.value);
  }
  for (const values of input.rowsToAppend ?? []) {
    if (!values.some(v => v.trim())) continue;
    if (!fields.length) throw new Error('请先设置 Details 表头');
    const row = newRow(); rows.push(row);
    fields.forEach((f, i) => set(row, f, values[i] ?? ''));
  }
  db.records[category] = rows;
  validateComponentDatabase(db);
  return componentTableView(db, category);
}

const writes = new Map<string, Promise<unknown>>();
export async function mutateComponentDatabase(api: sheets_v4.Sheets, id: string, revision: string | undefined, change: (db: ComponentDatabase) => void | Promise<void>) {
  if (process.env.COMPONENT_READ_ONLY === '1') throw new Error('Components 数据迁移中，请稍后再保存');
  if (!revision) throw new Error('页面版本已过期，请刷新后重新编辑');
  const run = async () => {
    const before = await readComponentDatabase(api, id, true);
    if (before.revision !== revision) throw new Error('Components 已被其他人修改，请刷新后重新编辑');
    const after = structuredClone(before);
    await change(after);
    after.revision = randomUUID();
    const oldTables = componentDatabaseTables(before), nextTables = componentDatabaseTables(after);
    const metadata = await api.spreadsheets.get({ spreadsheetId: id, fields: 'sheets.properties(sheetId,title,gridProperties)' }, OPTIONS);
    const requests: sheets_v4.Schema$Request[] = [];
    for (const [name, values] of Object.entries(nextTables)) {
      if (JSON.stringify(oldTables[name]) === JSON.stringify(values)) continue;
      const sheet = metadata.data.sheets?.find(s => s.properties?.title === name)?.properties;
      if (sheet?.sheetId == null) throw new Error(`缺少 ${name}`);
      const height = Math.max(values.length, oldTables[name].length), width = Math.max(values[0].length, oldTables[name][0].length);
      if (height > (sheet.gridProperties?.rowCount ?? 0)) requests.push({ appendDimension: { sheetId: sheet.sheetId, dimension: 'ROWS', length: height - (sheet.gridProperties?.rowCount ?? 0) } });
      if (width > (sheet.gridProperties?.columnCount ?? 0)) requests.push({ appendDimension: { sheetId: sheet.sheetId, dimension: 'COLUMNS', length: width - (sheet.gridProperties?.columnCount ?? 0) } });
      requests.push({ updateCells: { range: { sheetId: sheet.sheetId, startRowIndex: 0, endRowIndex: height, startColumnIndex: 0, endColumnIndex: width }, rows: values.map(row => ({ values: row.map(value => ({ userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } })) })), fields: 'userEnteredValue' } });
    }
    // A single Sheets batch commits data, settings and revision together. Never retry an uncertain write automatically.
    try { await api.spreadsheets.batchUpdate({ spreadsheetId: id, requestBody: { requests } }, OPTIONS); }
    finally { invalidateComponentDatabase(); }
    return after.revision;
  };
  const request = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
  writes.set(id, request);
  try { return await request; } finally { if (writes.get(id) === request) writes.delete(id); }
}
