import { createHash } from 'node:crypto';
import type { sheets_v4 } from 'googleapis';
import { HW_MILESTONES } from './schedule-dashboard';
import { readScheduleRows } from './schedule-template-store';

type Cell = string | number | boolean;
export type StorageSheet = { title: string; id: number; rows: Cell[][]; rowCount: number; columnCount: number };
export const SOURCE_SHEETS = ['ganttData', 'Schedule overview'] as const;
export const STORAGE_HEADERS = {
  'Schedule records': ['record_key', 'source_sheet', 'schedule_id', 'schedule_name', 'roadmap_project', 'record_type', 'date_basis', 'schema_version', 'revision', 'updated_at', 'source_sha256', 'timeline_count', 'milestone_count'],
  'Schedule milestones': ['record_key', 'timeline_id', 'timeline_name', 'timeline_role', 'timeline_order', 'milestone_id', 'milestone_order', 'milestone_name', 'hw_milestone_code', 'legacy_date', 'por_date', 'cwv_date', 'visible', 'color', 'notes'],
  'HW milestone mapping': ['alias', 'hw_milestone_code', 'por_field', 'cwv_field'],
} as const;
const code = (field: string) => field.toLowerCase().replaceAll(' ', '_');
const aliasKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const aliases: Record<string, string[]> = { 'PEL Exit': ['PEL'], Pilot: ['OK2Pilot', 'OK2P'], Ramp: ['OK2Ramp', 'OK2R'], OK2Ship: ['OK2S'] };
export const DEFAULT_HW_MAPPING: Cell[][] = [
  [...STORAGE_HEADERS['HW milestone mapping']],
  ...HW_MILESTONES.flatMap(field => [field, ...(aliases[field] ?? [])].map(alias => [alias, code(field), field, `${field} CWV`])),
];
export const recordKey = (source: string, id: string) => createHash('sha256').update(JSON.stringify([source, id])).digest('hex');
const fingerprint = (row: Cell[], columns: number) => createHash('sha256').update(JSON.stringify(Array.from({ length: columns }, (_, i) => row[i] ?? ''))).digest('hex');
const text = (value: unknown) => value === null || value === undefined ? '' : String(value);
function date(value: unknown) {
  if (!value) return '';
  const result = text(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(Date.parse(result)) || new Date(result).toISOString().slice(0, 10) !== result) throw new Error('Invalid milestone date.');
  return result;
}

/** Derived, queryable fields. Original JSON remains the lossless source of truth. */
export function buildScheduleStorage(sheets: Pick<StorageSheet, 'title' | 'rows'>[]) {
  const previous = sheets.find(sheet => sheet.title === 'Schedule records')?.rows ?? [];
  const mapping = sheets.find(sheet => sheet.title === 'HW milestone mapping')?.rows ?? DEFAULT_HW_MAPPING;
  if (JSON.stringify(mapping[0]) !== JSON.stringify(STORAGE_HEADERS['HW milestone mapping'])) throw new Error('Unexpected HW mapping columns.');
  const hw = new Map<string, string>();
  for (const row of mapping.slice(1).filter(row => row.some(value => value !== ''))) {
    const [alias, id, por, cwv] = row.map(text);
    if (!alias || !HW_MILESTONES.some(field => por === field && id === code(field) && cwv === `${field} CWV`)) throw new Error('Invalid HW milestone mapping.');
    const key = aliasKey(alias);
    if (hw.has(key) && hw.get(key) !== id) throw new Error('Ambiguous HW milestone alias.');
    hw.set(key, id);
  }
  const priorHeader = previous[0]?.map(text) ?? [...STORAGE_HEADERS['Schedule records']];
  const oldHeader: string[] = [...STORAGE_HEADERS['Schedule records']]; oldHeader.splice(2, 0, 'owner_id');
  if (previous.length && ![STORAGE_HEADERS['Schedule records'], oldHeader].some(header => JSON.stringify(previous[0]) === JSON.stringify(header))) throw new Error('Unexpected schedule record columns.');
  const priorRecords = new Map<string, { key: string; basis: string }>();
  for (const row of previous.slice(1)) {
    const identity = JSON.stringify([text(row[priorHeader.indexOf('source_sheet')]), text(row[priorHeader.indexOf('schedule_id')])]);
    if (priorRecords.has(identity)) throw new Error('Ambiguous prior schedule identity.');
    priorRecords.set(identity, { key: text(row[0]), basis: text(row[priorHeader.indexOf('date_basis')]) });
  }
  const priorPoints = sheets.find(sheet => sheet.title === 'Schedule milestones')?.rows ?? [];
  if (priorPoints.length && JSON.stringify(priorPoints[0]) !== JSON.stringify(STORAGE_HEADERS['Schedule milestones'])) throw new Error('Unexpected milestone columns.');
  const priorCodes = new Map(priorPoints.slice(1).map(row => [JSON.stringify([row[0], row[5]]), text(row[8])]));
  const validCodes = new Set(HW_MILESTONES.map(code));
  const records: Cell[][] = [[...STORAGE_HEADERS['Schedule records']]];
  const milestones: Cell[][] = [[...STORAGE_HEADERS['Schedule milestones']]];
  const seenRecords = new Set<string>();
  for (const source of sheets.filter(sheet => SOURCE_SHEETS.some(title => title === sheet.title))) {
    const header = source.rows[0];
    if (!header) continue;
    for (const record of readScheduleRows(source.rows)) {
      const prior = priorRecords.get(JSON.stringify([source.title, record.id]));
      const key = prior?.key || recordKey(source.title, record.id);
      if (seenRecords.has(key)) throw new Error('Duplicate schedule identifier.');
      seenRecords.add(key);
      const row = source.rows[record.row - 1];
      const raw = JSON.parse(record.json);
      const plan = raw.module === 'planning' ? raw.planningData : raw;
      if (!Array.isArray(plan.timelines)) throw new Error('Unsupported schedule JSON; original data has not been changed.');
      const basis = plan.settings?.dateBasis || prior?.basis || 'POR';
      if (basis !== 'POR' && basis !== 'CWV') throw new Error('Invalid date basis.');
      const lanes = plan.timelines;
      const main = lanes.filter((lane: { isMain?: boolean; name?: string }) => lane.isMain || aliasKey(text(lane.name)) === 'main');
      const ids = new Set<string>(), laneIds = new Set<string>();
      for (const [laneIndex, lane] of lanes.entries()) {
        const laneId = text(lane.id);
        if (!laneId || laneIds.has(laneId)) throw new Error('Missing or duplicate timeline identifier.');
        laneIds.add(laneId);
        // A conflicting Main flag/name is retained for review, never guessed.
        const role = main.length === 1 && main[0] === lane ? 'main' : 'custom';
        for (const [pointIndex, point] of lane.milestones.entries()) {
          const id = text(point.id);
          if (!id || ids.has(id)) throw new Error('Missing or duplicate milestone identifier.');
          ids.add(id);
          const legacy = date(point.date);
          const por = point.porDate === undefined ? (basis === 'POR' ? legacy : '') : date(point.porDate);
          const cwv = point.cwvDate === undefined ? (basis === 'CWV' ? legacy : '') : date(point.cwvDate);
          const hwCode = role !== 'main' ? '' : point.hwMilestoneCode !== undefined ? text(point.hwMilestoneCode) : priorCodes.get(JSON.stringify([key, id])) || hw.get(aliasKey(text(point.name))) || '';
          if (hwCode && !validCodes.has(hwCode)) throw new Error('Invalid standard HW milestone code.');
          milestones.push([key, laneId, text(lane.name), role, laneIndex, id, pointIndex, text(point.name), hwCode, legacy, por, cwv, lane.visible !== false && point.visible !== false, text(point.color ?? point.dotColor), text(point.note)]);
        }
      }
      records.push([key, source.title, record.id, record.name, text(plan.settings?.roadmapProject), source.title === 'ganttData' ? 'template' : 'overview', basis, 3, record.version, record.updatedAt, fingerprint(row, header.length), lanes.length, ids.size]);
    }
  }
  return { 'Schedule records': records, 'Schedule milestones': milestones, 'HW milestone mapping': mapping };
}

/** Rebuild both indexes in the same atomic batch as the source write. */
export function scheduleStorageRequests(sheets: StorageSheet[], usedIds: Set<number>, tables = buildScheduleStorage(sheets)): sheets_v4.Schema$Request[] {
  const requests: sheets_v4.Schema$Request[] = [];
  for (const [title, rows] of Object.entries(tables)) {
    const existing = sheets.find(sheet => sheet.title === title);
    if (existing && title === 'HW milestone mapping') continue;
    let id = existing?.id ?? 876500000;
    if (!existing) { while (usedIds.has(id)) id++; usedIds.add(id); }
    const rowCount = Math.max(100, rows.length), columnCount = rows[0].length;
    if (!existing) requests.push({ addSheet: { properties: { sheetId: id, title, gridProperties: { rowCount, columnCount, frozenRowCount: 1 } } } });
    else if (existing.rowCount < rowCount || existing.columnCount < columnCount) requests.push({ updateSheetProperties: { properties: { sheetId: id, gridProperties: { rowCount: Math.max(existing.rowCount, rowCount), columnCount: Math.max(existing.columnCount, columnCount) } }, fields: 'gridProperties.rowCount,gridProperties.columnCount' } });
    requests.push({ updateCells: { range: { sheetId: id, startRowIndex: 0, endRowIndex: Math.max(rows.length, existing?.rows.length ?? 0), startColumnIndex: 0, endColumnIndex: Math.max(columnCount, existing?.rows[0]?.length ?? 0) }, fields: 'userEnteredValue', rows: rows.map(row => ({ values: row.map(value => ({ userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } })) })) } });
  }
  return requests;
}
