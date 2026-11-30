import { HW_MILESTONES, type MainSchedule } from './schedule-dashboard';
import { projectOverviewPhase } from './project-overview-phase';
import type { StandardCatalog } from './standard-milestone-library';
import { allMilestones, copyPlan, dateOffset, dateString, day, emptyPlan, findMilestone, MAIN_MILESTONE_NAMES, readPlan, sameId, type Plan } from './schedule-generator-model';

const metadata = new Set(['Project', 'Owner', 'Status', 'Phase']);
const canonical = (field: string) => ({ 'PEL Exit': 'PEL', Pilot: 'OK2Pilot', Ramp: 'OK2Ramp' })[field] ?? field;
const code = (field: string) => field.toLowerCase().replaceAll(' ', '_');
const key = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
export const mainDateField = (id: string, basis: 'POR' | 'CWV') => `main:${encodeURIComponent(id)}:${basis}`;
export type MainDateEdit = { milestoneId: string; basis: 'POR' | 'CWV'; value: string | null };

export function mainTimeline(plan: Plan) {
  const lanes = plan.timelines.filter(lane => lane.isMain || key(lane.name) === 'main');
  if (lanes.length > 1) throw new Error('Multiple Main timelines require review.');
  return lanes[0];
}

function date(value: unknown): string | null {
  if (value === '' || value === null || value === undefined) return null;
  if (typeof value === 'number') return dateString(Date.UTC(1899, 11, 30) + Math.round(value * 86_400_000));
  const input = String(value).trim();
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(input);
  const iso = slash ? `${slash[3].length === 2 ? '20' : ''}${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}` : input;
  return dateString(day(iso));
}

export function hardwareRecords(rows: unknown[][]) {
  const header = (rows[0] ?? []).map(value => String(value ?? '').trim());
  if (header[0] !== 'Project' || new Set(header.filter(Boolean)).size !== header.filter(Boolean).length) throw new Error('Ambiguous HW Schedule columns.');
  const records: Record<string, Record<string, string>> = {};
  const allowed = new Set([...metadata, ...HW_MILESTONES.flatMap(field => [field, `${field} CWV`])]);
  for (const row of rows.slice(1)) {
    const project = String(row[0] ?? '').trim();
    if (!project) { if (row.some(value => String(value ?? '').trim())) throw new Error('HW row has no project.'); continue; }
    if (records[project]) throw new Error('Duplicate HW project.');
    const record: Record<string, string> = {};
    row.forEach((value, i) => {
      const field = header[i];
      if ((!field || !allowed.has(field)) && String(value ?? '').trim()) throw new Error('Unmapped HW field requires review.');
      if (field) record[field] = metadata.has(field) ? String(value ?? '').trim() : date(value) ?? '';
    });
    records[project] = record;
  }
  return records;
}

/** First import only: existing Generator dates win; missing dates and stages come from HW. */
export function mergeHardwareMain(project: string, hardware: Record<string, string>, existing?: Plan | null) {
  const plan = existing ? copyPlan(existing) : emptyPlan();
  if (plan.settings.roadmapProject && plan.settings.roadmapProject !== project) throw new Error('Project mismatch.');
  plan.settings.roadmapProject = project;
  let main = mainTimeline(plan);
  if (!main) {
    const ids = new Set(plan.timelines.map(lane => String(lane.id))); let id = 'main';
    while (ids.has(id)) id += ':hw';
    main = { id, name: 'Main', isMain: true, milestones: [] }; plan.timelines.unshift(main);
  }
  main.isMain = true;
  const conflicts: { milestone: string; basis: string; hardware: string; generator: string }[] = [];
  const used = new Set(allMilestones(plan).map(point => String(point.id)));
  for (const field of HW_MILESTONES) {
    const name = canonical(field), hwCode = code(field);
    const matches = main.milestones.filter(point => key(point.name) === key(name) || point.hwMilestoneCode === hwCode);
    if (matches.length > 1) throw new Error(`Ambiguous Main stage: ${name}.`);
    let point = matches[0];
    if (!point) {
      let id = `hw:${hwCode}`; while (used.has(id)) id += ':hw'; used.add(id);
      point = { id, name, date: null, cwvDate: null, deps: [], hwMilestoneCode: hwCode };
      const next = main.milestones.findIndex(item => MAIN_MILESTONE_NAMES.indexOf(item.name) > MAIN_MILESTONE_NAMES.indexOf(name));
      if (next < 0) main.milestones.push(point); else main.milestones.splice(next, 0, point);
    }
    for (const basis of ['POR', 'CWV'] as const) {
      const source = date(hardware[basis === 'POR' ? field : `${field} CWV`]);
      const property = basis === 'POR' ? 'date' : 'cwvDate', current = point[property];
      if (source && current && source !== current) conflicts.push({ milestone: point.name, basis, hardware: source, generator: current });
      if (source && !current) point[property] = source;
    }
  }
  return { plan, conflicts };
}

export function mainSchedule(plan: Plan, version: number, catalog?: StandardCatalog): MainSchedule {
  return { version, ...(catalog ? { overviewPhase: projectOverviewPhase(plan, catalog) } : {}), columns: (mainTimeline(plan)?.milestones ?? []).filter(point => !point.standardHidden && !point.scheduleExcluded).map(point => ({ id: String(point.id), name: point.name, porField: mainDateField(String(point.id), 'POR'), cwvField: mainDateField(String(point.id), 'CWV') })) };
}

/** Published Main replaces every legacy date, including deliberate blanks or removed stages. */
export function projectHardwareMain(hardware: Record<string, string>, plan: Plan) {
  const record = Object.fromEntries(Object.entries(hardware).filter(([field]) => metadata.has(field)));
  const points = (mainTimeline(plan)?.milestones ?? []).filter(point => !point.standardHidden && !point.scheduleExcluded);
  for (const point of points) {
    record[mainDateField(String(point.id), 'POR')] = point.date ?? '';
    record[mainDateField(String(point.id), 'CWV')] = point.cwvDate ?? '';
  }
  // Older summary consumers use business stage codes, never array positions or duplicate labels.
  for (const field of HW_MILESTONES) {
    const matches = points.filter(point => key(point.name) === key(canonical(field)) || point.hwMilestoneCode === code(field));
    record[field] = matches.length === 1 ? matches[0].date ?? '' : '';
    record[`${field} CWV`] = matches.length === 1 ? matches[0].cwvDate ?? '' : '';
  }
  return record;
}

/** One project revision for a batch; no propagation or changes to other timelines/actual dates. */
export function patchMainDates(input: Plan, edits: MainDateEdit[]) {
  const plan = readPlan(input), main = mainTimeline(plan), seen = new Set<string>();
  if (!main || !edits.length || edits.length > 200) throw new Error('Invalid Main edits.');
  for (const edit of edits) {
    if (typeof edit.milestoneId !== 'string' || !['POR', 'CWV'].includes(edit.basis) || !(edit.value === null || typeof edit.value === 'string')) throw new Error('Invalid Main edit.');
    const identity = JSON.stringify([edit.milestoneId, edit.basis]);
    if (seen.has(identity)) throw new Error('Duplicate Main edit.'); seen.add(identity);
    const point = main.milestones.find(point => sameId(point.id, edit.milestoneId));
    if (!point) throw new Error('Main milestone no longer exists. Refresh before saving.');
    point[edit.basis === 'POR' ? 'date' : 'cwvDate'] = edit.value === null || edit.value === '' ? null : dateString(day(edit.value));
  }
  for (const edge of plan.generator.connections) {
    const source = findMilestone(plan, edge.source), target = findMilestone(plan, edge.target);
    if (source?.date && target?.date) edge.offset = dateOffset(source.date, target.date, plan.holidays);
  }
  return plan;
}
