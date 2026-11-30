import { readPlan, serializePlan, type Plan } from './schedule-generator-model';
import { ISSUE_FIELDS, SCHEDULE_TABLES, type StatusHistorySheet } from './schedule-dashboard';
import { parseIssueBlocksConfig, type IssueSheet } from './issue-blocks';

// Each row is one entity. JSON columns contain editor presentation/extension
// data, never a second copy of the schedule dates or an entire weekly report.
export const DATABASE_SCHEMA_VERSION = 1;
export const DATABASE_COLUMNS = {
  database_meta: ['schema_version', 'revision', 'library_revision'],
  projects: ['project_id', 'project_name', 'health_status', 'lifecycle_status', 'hw_owner', 'sw_owner', 'camera_owner'],
  schedules: ['schedule_id', 'project_id', 'record_type', 'schedule_name', 'revision', 'updated_at', 'settings_json', 'canvas_json', 'extensions_json'],
  timelines: ['schedule_id', 'timeline_id', 'identity_type', 'sort_order', 'name', 'domain', 'sw_region', 'sw_pd_json', 'is_main', 'visible', 'style_json'],
  milestones: ['schedule_id', 'milestone_id', 'identity_type', 'timeline_id', 'sort_order', 'standard_field_id', 'name', 'por_date', 'cwv_date', 'visible', 'excluded', 'hidden', 'note', 'style_json'],
  dependencies: ['schedule_id', 'dependency_id', 'sort_order', 'kind', 'source_id', 'source_type', 'target_id', 'target_type', 'offset_days', 'enabled', 'style_json'],
  holidays: ['schedule_id', 'sort_order', 'name', 'start_date', 'end_date', 'enabled', 'style_json'],
  standard_fields: ['field_id', 'category', 'sort_order', 'name', 'retired', 'overview_stage', 'aliases_json'],
  report_versions: ['report_version_id', 'project_id', 'domain', 'section', 'week_start', 'revision', 'saved_at', 'origin'],
  risk_items: ['report_version_id', 'item_id', 'sort_order', 'label', 'risk_level', 'comment', 'hidden', 'is_custom'],
  summary_blocks: ['report_version_id', 'block_id', 'sort_order', 'title', 'body', 'format_json', 'hidden', 'is_custom'],
} as const;
export type DatabaseTable = keyof typeof DATABASE_COLUMNS;
export type DatabaseCell = string | number | boolean;
export type DatabaseRow = Record<string, DatabaseCell>;
export type DatabaseData = Record<DatabaseTable, DatabaseRow[]>;
export const databaseTables = Object.keys(DATABASE_COLUMNS) as DatabaseTable[];
export const databaseSheetId = (table: DatabaseTable) => 3000 + databaseTables.indexOf(table);
export const emptyDatabase = (): DatabaseData => Object.fromEntries(databaseTables.map(table => [table, []])) as unknown as DatabaseData;
export const json = (value: unknown) => JSON.stringify(value ?? {});
export const object = (value: DatabaseCell | undefined): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(String(value || '{}'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid database object.');
  return parsed as Record<string, unknown>;
};
const omit = (value: object, keys: string[]) => Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));
const idType = (id: unknown) => typeof id === 'number' ? 'number' : 'string';
const identity = (id: DatabaseCell, type: DatabaseCell) => type === 'number' ? Number(id) : String(id);
const optionalBoolean = (value: unknown): DatabaseCell => typeof value === 'boolean' ? value : '';
const booleanProperty = (name: string, value: DatabaseCell) => value === '' ? {} : { [name]: value === true };
const sorted = (rows: DatabaseRow[]) => [...rows].sort((a, b) => Number(a.sort_order) - Number(b.sort_order));

export function encodeSchedule(schedule: DatabaseRow, input: Plan): Pick<DatabaseData, 'schedules' | 'timelines' | 'milestones' | 'dependencies' | 'holidays'> {
  // Canonicalization is also used by the current editor when saving. Disabled
  // historical dependencies remain separate records and retain their direction.
  const plan = readPlan(JSON.parse(serializePlan(input)));
  const scheduleId = schedule.schedule_id;
  const result = { schedules: [] as DatabaseRow[], timelines: [] as DatabaseRow[], milestones: [] as DatabaseRow[], dependencies: [] as DatabaseRow[], holidays: [] as DatabaseRow[] };
  result.schedules.push({ ...schedule, settings_json: json(plan.settings), canvas_json: json(omit(plan.generator, ['connections', 'timelineLinks'])), extensions_json: json(omit(plan, ['timelines', 'holidays', 'settings', 'generator'])) });
  plan.timelines.forEach((lane, order) => {
    result.timelines.push({ schedule_id: scheduleId, timeline_id: String(lane.id), identity_type: idType(lane.id), sort_order: order, name: lane.name, domain: String(lane.scheduleDomain ?? (lane.isMain ? 'Main' : '')), sw_region: String(lane.swRegion ?? ''), sw_pd_json: json(lane.swPd ?? []), is_main: optionalBoolean(lane.isMain), visible: optionalBoolean(lane.visible), style_json: json(omit(lane, ['id', 'name', 'milestones', 'scheduleDomain', 'swRegion', 'swPd', 'isMain', 'visible'])) });
    lane.milestones.forEach((point, index) => {
      result.milestones.push({ schedule_id: scheduleId, milestone_id: String(point.id), identity_type: idType(point.id), timeline_id: String(lane.id), sort_order: index, standard_field_id: String(point.standardFieldId ?? ''), name: point.name, por_date: point.date ?? '', cwv_date: point.cwvDate ?? '', visible: optionalBoolean(point.visible), excluded: optionalBoolean(point.scheduleExcluded), hidden: optionalBoolean(point.standardHidden), note: point.note ?? '', style_json: json(omit(point, ['id', 'name', 'date', 'porDate', 'cwvDate', 'deps', 'standardFieldId', 'visible', 'scheduleExcluded', 'standardHidden', 'note'])) });
      point.deps.filter(dep => dep.enabled === false).forEach((dep, i) => result.dependencies.push({ schedule_id: scheduleId, dependency_id: `disabled:${point.id}:${i}`, sort_order: i, kind: 'disabled', source_id: String(dep.targetId), source_type: idType(dep.targetId), target_id: String(point.id), target_type: idType(point.id), offset_days: dep.type === 'to' ? -dep.duration : dep.duration, enabled: false, style_json: json(omit(dep, ['targetId', 'duration', 'enabled'])) }));
    });
  });
  plan.generator.connections.forEach((edge, index) => result.dependencies.push({ schedule_id: scheduleId, dependency_id: edge.id, sort_order: index, kind: 'dependency', source_id: String(edge.source), source_type: idType(edge.source), target_id: String(edge.target), target_type: idType(edge.target), offset_days: edge.offset, enabled: true, style_json: json(omit(edge, ['id', 'source', 'target', 'offset'])) }));
  (plan.generator.timelineLinks ?? []).forEach((edge, index) => result.dependencies.push({ schedule_id: scheduleId, dependency_id: `visual:${index}`, sort_order: index, kind: 'visual', source_id: String(edge.source), source_type: idType(edge.source), target_id: String(edge.target), target_type: idType(edge.target), offset_days: 0, enabled: true, style_json: json(omit(edge, ['source', 'target'])) }));
  plan.holidays.forEach((holiday, index) => result.holidays.push({ schedule_id: scheduleId, sort_order: index, name: holiday.name, start_date: holiday.start, end_date: holiday.end, enabled: holiday.enabled !== false, style_json: json(omit(holiday, ['name', 'start', 'end', 'enabled'])) }));
  return result;
}

export function decodeSchedule(data: DatabaseData, schedule: DatabaseRow): Plan {
  const select = (table: DatabaseTable) => sorted(data[table].filter(row => row.schedule_id === schedule.schedule_id));
  const nodes = select('milestones'), edges = select('dependencies');
  const plan = {
    ...object(schedule.extensions_json), settings: object(schedule.settings_json),
    timelines: select('timelines').map(lane => ({ ...object(lane.style_json), id: identity(lane.timeline_id, lane.identity_type), name: String(lane.name), ...booleanProperty('isMain', lane.is_main), ...booleanProperty('visible', lane.visible), ...(lane.domain ? { scheduleDomain: lane.domain } : {}), ...(lane.sw_region ? { swRegion: lane.sw_region, swPd: JSON.parse(String(lane.sw_pd_json)) } : {}),
      milestones: nodes.filter(node => node.timeline_id === lane.timeline_id).map(node => ({ ...object(node.style_json), id: identity(node.milestone_id, node.identity_type), name: String(node.name), date: node.por_date || null, cwvDate: node.cwv_date || null, ...(node.standard_field_id ? { standardFieldId: node.standard_field_id } : {}), ...booleanProperty('visible', node.visible), ...booleanProperty('scheduleExcluded', node.excluded), ...booleanProperty('standardHidden', node.hidden), ...(node.note ? { note: node.note } : {}),
        deps: edges.filter(edge => edge.kind === 'disabled' && edge.target_id === node.milestone_id).map(edge => ({ ...object(edge.style_json), targetId: identity(edge.source_id, edge.source_type), type: object(edge.style_json).type ?? (Number(edge.offset_days) < 0 ? 'to' : 'from'), duration: Math.abs(Number(edge.offset_days)), enabled: false })) })), })),
    holidays: select('holidays').map(row => ({ ...object(row.style_json), name: row.name, start: row.start_date, end: row.end_date, enabled: row.enabled })),
    generator: { ...object(schedule.canvas_json), connections: edges.filter(edge => edge.kind === 'dependency').map(edge => ({ ...object(edge.style_json), id: edge.dependency_id, source: identity(edge.source_id, edge.source_type), target: identity(edge.target_id, edge.target_type), offset: Number(edge.offset_days) })), timelineLinks: edges.filter(edge => edge.kind === 'visual').map(edge => ({ ...object(edge.style_json), source: identity(edge.source_id, edge.source_type), target: identity(edge.target_id, edge.target_type) })) },
  };
  return readPlan(JSON.parse(serializePlan(readPlan(plan))));
}

export function encodeReport(version: DatabaseRow, record: Record<string, string>): Pick<DatabaseData, 'report_versions' | 'risk_items' | 'summary_blocks'> {
  const result = { report_versions: [version], risk_items: [] as DatabaseRow[], summary_blocks: [] as DatabaseRow[] };
  const sheet = `${version.domain} ${version.section === 'heatmap' ? 'Heatmap' : 'Issues'}` as StatusHistorySheet;
  if (!(sheet in SCHEDULE_TABLES)) throw new Error('Unknown report section.');
  if (version.section === 'heatmap') {
    const config = object(record['Options Config']);
    const comments = object(record['Comments Config']);
    const hidden = Array.isArray(config.hidden) ? config.hidden : [], order = Array.isArray(config.order) ? config.order as string[] : [];
    const custom = Array.isArray(config.custom) ? config.custom as { id: string; label: string; risk: string | null }[] : [];
    const fields = SCHEDULE_TABLES[sheet].filter(field => field !== 'Project' && !field.endsWith(' Label') && !field.endsWith(' Config'));
    const items = [...fields.map(field => ({ id: field, label: record[`${field} Label`] || '', risk: record[field] || '', custom: false })), ...custom.map(item => ({ ...item, custom: true }))];
    for (const [index, item] of items.entries()) result.risk_items.push({ report_version_id: version.report_version_id, item_id: item.id, sort_order: order.includes(item.id) ? order.indexOf(item.id) : order.length + index, label: item.label, risk_level: item.risk ?? '', comment: String(comments[item.id] ?? ''), hidden: hidden.includes(item.id), is_custom: item.custom });
  } else {
    const issueSheet = sheet as IssueSheet, config = parseIssueBlocksConfig(record['Blocks Config'] ?? '', issueSheet);
    const blocks = [...ISSUE_FIELDS[issueSheet].map(field => ({ id: `default:${field}`, title: config.titles[field] ?? field, body: record[field] ?? '', format: record[`${field} Format`] ?? '', custom: false })), ...config.custom.map(block => ({ ...block, custom: true }))];
    blocks.forEach((block, index) => result.summary_blocks.push({ report_version_id: version.report_version_id, block_id: block.id, sort_order: config.order.includes(block.id) ? config.order.indexOf(block.id) : config.order.length + index, title: block.title, body: block.body, format_json: block.format, hidden: config.hidden.includes(block.id), is_custom: block.custom }));
  }
  for (const rows of [result.risk_items, result.summary_blocks]) sorted(rows).forEach((row, index) => { row.sort_order = index; });
  return result;
}

export function decodeReport(data: DatabaseData, version: DatabaseRow): Record<string, string> {
  const record: Record<string, string> = {};
  if (version.section === 'heatmap') {
    const rows = sorted(data.risk_items.filter(row => row.report_version_id === version.report_version_id));
    const comments: Record<string, string> = {};
    for (const row of rows) {
      if (!row.is_custom) { record[String(row.item_id)] = String(row.risk_level); record[`${row.item_id} Label`] = String(row.label); }
      if (row.comment) comments[String(row.item_id)] = String(row.comment);
    }
    record['Options Config'] = json({ hidden: rows.filter(row => row.hidden).map(row => row.item_id), order: rows.map(row => row.item_id), custom: rows.filter(row => row.is_custom).map(row => ({ id: row.item_id, label: row.label, risk: row.risk_level })) });
    record['Comments Config'] = json(comments);
  } else {
    const rows = sorted(data.summary_blocks.filter(row => row.report_version_id === version.report_version_id));
    const titles: Record<string, string> = {};
    for (const row of rows.filter(row => !row.is_custom)) {
      const field = String(row.block_id).slice('default:'.length);
      record[field] = String(row.body); record[`${field} Format`] = String(row.format_json); titles[field] = String(row.title);
    }
    record['Blocks Config'] = json({ version: 1, titles, hidden: rows.filter(row => row.hidden).map(row => row.block_id), order: rows.map(row => row.block_id), custom: rows.filter(row => row.is_custom).map(row => ({ id: row.block_id, title: row.title, body: row.body, format: row.format_json })) });
  }
  return record;
}

export function validateDatabase(data: DatabaseData): void {
  const unique = (rows: DatabaseRow[], fields: string[]) => {
    const keys = rows.map(row => json(fields.map(field => row[field])));
    if (new Set(keys).size !== keys.length) throw new Error(`Duplicate database identity: ${fields.join(',')}`);
  };
  unique(data.projects, ['project_id']); unique(data.projects, ['project_name']); unique(data.schedules, ['schedule_id']);
  unique(data.schedules.filter(row => row.record_type === 'project'), ['project_id']);
  unique(data.timelines, ['schedule_id', 'timeline_id']); unique(data.milestones, ['schedule_id', 'milestone_id']);
  unique(data.dependencies, ['schedule_id', 'kind', 'dependency_id']); unique(data.standard_fields, ['field_id']);
  unique(data.report_versions, ['report_version_id']); unique(data.report_versions, ['project_id', 'domain', 'section', 'week_start', 'revision', 'origin']);
  unique(data.risk_items, ['report_version_id', 'item_id']); unique(data.summary_blocks, ['report_version_id', 'block_id']);
  const projects = new Set(data.projects.map(row => row.project_id)), schedules = new Set(data.schedules.map(row => row.schedule_id)), reports = new Set(data.report_versions.map(row => row.report_version_id));
  const lanes = new Set(data.timelines.map(row => json([row.schedule_id, row.timeline_id]))), nodes = new Set(data.milestones.map(row => json([row.schedule_id, row.milestone_id])));
  if (data.schedules.some(row => row.project_id && !projects.has(row.project_id)) || data.report_versions.some(row => !projects.has(row.project_id))) throw new Error('Missing project reference.');
  if (['timelines', 'milestones', 'dependencies', 'holidays'].some(table => data[table as DatabaseTable].some(row => !schedules.has(row.schedule_id)))) throw new Error('Missing schedule reference.');
  if (data.milestones.some(row => !lanes.has(json([row.schedule_id, row.timeline_id])))) throw new Error('Missing timeline reference.');
  if (data.dependencies.some(row => row.kind !== 'disabled' && (!nodes.has(json([row.schedule_id, row.source_id])) || !nodes.has(json([row.schedule_id, row.target_id]))))) throw new Error('Missing dependency reference.');
  if ([...data.risk_items, ...data.summary_blocks].some(row => !reports.has(row.report_version_id))) throw new Error('Missing report reference.');
  const standardFields = new Set(data.standard_fields.map(row => row.field_id));
  if (data.milestones.some(row => row.standard_field_id && !standardFields.has(row.standard_field_id))) throw new Error('Missing standard field reference.');
  const allowed = (table: DatabaseTable, field: string, values: DatabaseCell[]) => {
    if (data[table].some(row => !values.includes(row[field]))) throw new Error(`Invalid database value: ${table}.${field}`);
  };
  allowed('schedules', 'record_type', ['project', 'template']);
  allowed('report_versions', 'domain', ['HW', 'SW', 'Camera']);
  allowed('report_versions', 'section', ['heatmap', 'summary']);
  allowed('report_versions', 'origin', ['weekly', 'legacy_undated']);
  allowed('risk_items', 'risk_level', ['', 'low', 'middle', 'high']);
  if (data.report_versions.some(row => row.origin === 'weekly' ? !row.week_start || new Date(`${row.week_start}T00:00:00Z`).getUTCDay() !== 1 : row.week_start !== '')) throw new Error('Invalid report week.');
  if (data.schedules.some(row => row.record_type === 'project' ? !row.project_id : row.project_id !== '')) throw new Error('Invalid schedule project identity.');
  for (const table of databaseTables) for (const row of data[table]) for (const [field, value] of Object.entries(row)) {
    if (!(DATABASE_COLUMNS[table] as readonly string[]).includes(field)) throw new Error(`Unknown database field: ${table}.${field}`);
    if (typeof value === 'string' && value.length > 45_000) throw new Error(`Database cell too large: ${table}.${field}`);
    if (!['string', 'number', 'boolean'].includes(typeof value) || typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Invalid cell type: ${table}.${field}`);
    if (['revision', 'library_revision', 'schema_version'].includes(field) && (!Number.isInteger(value) || Number(value) < 0)) throw new Error(`Invalid revision: ${table}`);
    if (['por_date', 'cwv_date', 'start_date', 'end_date', 'week_start'].includes(field) && value && (!/^\d{4}-\d{2}-\d{2}$/.test(String(value)) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value)) throw new Error(`Invalid date: ${table}.${field}`);
  }
}
