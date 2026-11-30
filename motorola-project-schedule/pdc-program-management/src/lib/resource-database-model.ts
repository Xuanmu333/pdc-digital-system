import { RESOURCE_ARCHIVED_PROJECT, RESOURCE_GROUPS, isValidPeriod, resourceEntriesInOrder, type AllocationRecord, type ArchivedResourceProject, type CapacityRecord, type ResourceData, type ResourceGroupId, type ResourceProjectRow } from './resource-model';

export const RESOURCE_DATABASE_COLUMNS = {
  projects: ['resource_project_id', 'project_name', 'roadmap_project_id'],
  assignments: ['assignment_id', 'group_id', 'function_code', 'resource_project_id', 'is_archived'],
  capacities: ['group_id', 'period', 'function_code', 'headcount'],
  allocations: ['assignment_id', 'period', 'allocated_fte', 'source', 'sort_order'],
  unitemized: ['group_id', 'period', 'function_code', 'allocated_fte', 'sort_order'],
} as const;
export const RESOURCE_DATABASE_TABLES = {
  projects: 'resource_projects', assignments: 'resource_assignments', capacities: 'resource_capacities',
  allocations: 'resource_allocations', unitemized: 'resource_unitemized_allocations',
} as const;
export const RESOURCE_LEGACY_HEADERS = ['Period', 'Function', 'Current Headcount', 'Project', 'Allocated FTE', 'Archived', 'Source'];
export type ResourceView = Pick<ResourceData, 'capacities' | 'allocations' | 'projectRows' | 'archivedProjects'>;
type Base = { group_id: ResourceGroupId; period: string; function_code: string };
export type ResourceDatabase = {
  projects: { resource_project_id: string; project_name: string; roadmap_project_id: string }[];
  assignments: { assignment_id: string; group_id: ResourceGroupId; function_code: string; resource_project_id: string; is_archived: boolean }[];
  capacities: (Base & { headcount: number })[];
  allocations: { assignment_id: string; period: string; allocated_fte: number | ''; source: 'roadmap' | 'other' | ''; sort_order: number }[];
  unitemized: (Base & { allocated_fte: number; sort_order: number })[];
};
export type ResourceChange = {
  group: ResourceGroupId; capacities: CapacityRecord[]; allocations: AllocationRecord[];
} & ({ scope: 'period'; period: string } | { scope: 'year'; year: number; projectRows: ResourceProjectRow[]; archiveChanges: { function: string; project: string; archived: boolean }[] });
const key = (...values: unknown[]) => JSON.stringify(values);
const archiveKey = (row: ArchivedResourceProject) => key(row.group, row.function, row.project);
const validNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const nonempty = (value: unknown): value is string => typeof value === 'string' && !!value.trim() && !value.includes('\u0000');
const groupFunction = (group: string, fn: string) => RESOURCE_GROUPS.some(item => item.id === group && item.functions.some(name => name === fn));
const validPeriod = (group: string, period: string) => {
  const config = RESOURCE_GROUPS.find(item => item.id === group);
  return !!config && isValidPeriod(period, config.cadence);
};

export function validateResourceDatabase(db: ResourceDatabase) {
  const unique = (values: string[], label: string) => { if (new Set(values).size !== values.length) throw new Error(`Duplicate Resource ${label}`); };
  unique(db.projects.map(row => row.resource_project_id), 'project ID');
  unique(db.projects.map(row => row.project_name), 'project name');
  unique(db.assignments.map(row => row.assignment_id), 'assignment ID');
  unique(db.assignments.map(row => key(row.group_id, row.function_code, row.resource_project_id)), 'assignment');
  unique(db.capacities.map(row => key(row.group_id, row.period, row.function_code)), 'capacity');
  unique(db.allocations.map(row => key(row.assignment_id, row.period)), 'allocation');
  unique(db.unitemized.map(row => key(row.group_id, row.period, row.function_code)), 'unitemized allocation');
  const projectIds = new Set(db.projects.map(row => row.resource_project_id));
  const assignments = new Map(db.assignments.map(row => [row.assignment_id, row]));
  for (const row of db.projects) if (!nonempty(row.resource_project_id) || !nonempty(row.project_name) || row.project_name === RESOURCE_ARCHIVED_PROJECT || typeof row.roadmap_project_id !== 'string') throw new Error('Invalid Resource project');
  for (const row of db.assignments) if (!nonempty(row.assignment_id) || !groupFunction(row.group_id, row.function_code) || !projectIds.has(row.resource_project_id) || typeof row.is_archived !== 'boolean') throw new Error('Invalid Resource assignment');
  for (const row of [...db.capacities, ...db.unitemized]) if (!groupFunction(row.group_id, row.function_code) || !validPeriod(row.group_id, row.period) || !validNumber('headcount' in row ? row.headcount : row.allocated_fte)) throw new Error('Invalid Resource capacity or unitemized allocation');
  for (const row of db.allocations) {
    const assignment = assignments.get(row.assignment_id);
    if (!assignment || !validPeriod(assignment.group_id, row.period) || (row.allocated_fte !== '' && !validNumber(row.allocated_fte)) || !['', 'roadmap', 'other'].includes(row.source)) throw new Error('Invalid Resource allocation');
  }
  for (const row of [...db.allocations, ...db.unitemized]) if (!Number.isSafeInteger(row.sort_order) || row.sort_order < 0) throw new Error('Invalid Resource sort order');
}

export function buildResourceDatabase(view: ResourceView, makeId: () => string, roadmapIds = new Map<string, string>(), previous?: ResourceDatabase): ResourceDatabase {
  const db: ResourceDatabase = { projects: previous ? structuredClone(previous.projects) : [], assignments: previous ? structuredClone(previous.assignments) : [], capacities: [], allocations: [], unitemized: [] };
  const archived = new Set(view.archivedProjects.map(archiveKey));
  const assignmentFor = (item: AllocationRecord | ResourceProjectRow | ArchivedResourceProject) => {
    let project = db.projects.find(row => row.project_name === item.project);
    if (!project) { project = { resource_project_id: makeId(), project_name: item.project, roadmap_project_id: roadmapIds.get(item.project) ?? '' }; db.projects.push(project); }
    let assignment = db.assignments.find(row => row.group_id === item.group && row.function_code === item.function && row.resource_project_id === project.resource_project_id);
    if (!assignment) { assignment = { assignment_id: makeId(), group_id: item.group, function_code: item.function, resource_project_id: project.resource_project_id, is_archived: false }; db.assignments.push(assignment); }
    return assignment;
  };
  db.capacities = view.capacities.map(row => ({ group_id: row.group, period: row.period, function_code: row.function, headcount: row.headcount }));
  for (const [index, item] of resourceEntriesInOrder(view.allocations, view.projectRows).entries()) {
    if (item.project === RESOURCE_ARCHIVED_PROJECT) {
      if (!('fte' in item)) throw new Error('Unitemized allocation must have a numeric amount');
      db.unitemized.push({ group_id: item.group, period: item.period, function_code: item.function, allocated_fte: item.fte, sort_order: item.order ?? index });
    } else db.allocations.push({ assignment_id: assignmentFor(item).assignment_id, period: item.period, allocated_fte: 'fte' in item ? item.fte : '', source: item.source ?? '', sort_order: item.order ?? index });
  }
  for (const item of view.archivedProjects) assignmentFor(item);
  const names = new Map(db.projects.map(row => [row.resource_project_id, row.project_name]));
  for (const row of db.assignments) row.is_archived = archived.has(key(row.group_id, row.function_code, names.get(row.resource_project_id)));
  validateResourceDatabase(db);
  return db;
}

export function resourceDatabaseView(db: ResourceDatabase): ResourceView {
  validateResourceDatabase(db);
  const names = new Map(db.projects.map(row => [row.resource_project_id, row.project_name]));
  const assignments = new Map(db.assignments.map(row => [row.assignment_id, row]));
  const view: ResourceView = { capacities: db.capacities.map(row => ({ group: row.group_id, period: row.period, function: row.function_code, headcount: row.headcount })), allocations: [], projectRows: [], archivedProjects: [] };
  for (const row of db.allocations) {
    const assignment = assignments.get(row.assignment_id)!;
    const base = { group: assignment.group_id, period: row.period, function: assignment.function_code, project: names.get(assignment.resource_project_id)!, source: row.source || undefined, order: row.sort_order };
    if (row.allocated_fte === '') view.projectRows.push(base);
    else view.allocations.push({ ...base, fte: row.allocated_fte });
  }
  for (const row of db.unitemized) view.allocations.push({ group: row.group_id, period: row.period, function: row.function_code, project: RESOURCE_ARCHIVED_PROJECT, fte: row.allocated_fte, source: undefined, order: row.sort_order });
  for (const row of db.assignments) if (row.is_archived) view.archivedProjects.push({ group: row.group_id, function: row.function_code, project: names.get(row.resource_project_id)! });
  const groupOrder = (group: string) => RESOURCE_GROUPS.findIndex(item => item.id === group);
  for (const rows of [view.allocations, view.projectRows]) rows.sort((a, b) => groupOrder(a.group) - groupOrder(b.group) || a.order! - b.order!);
  return view;
}

export function importLegacyResource(raw: Map<ResourceGroupId, unknown[][]>, makeId: () => string, roadmapIds = new Map<string, string>()) {
  const view: ResourceView = { capacities: [], allocations: [], projectRows: [], archivedProjects: [] };
  const seenArchive = new Set<string>();
  for (const group of RESOURCE_GROUPS) {
    const rows = raw.get(group.id);
    if (!rows || JSON.stringify(rows[0]) !== JSON.stringify(RESOURCE_LEGACY_HEADERS)) throw new Error(`Unexpected Resource headers: ${group.label}`);
    for (const [order, row] of rows.slice(1).entries()) {
      if (!row.some(value => value !== '' && value !== undefined && value !== null)) continue;
      if (row.length > 7) throw new Error('Unreviewed extra Resource columns');
      const [period, fn, headcount, name, fte, archived, source] = Array.from({ length: 7 }, (_, index) => String(row[index] ?? '').trim());
      if (!groupFunction(group.id, fn) || !validPeriod(group.id, period)) throw new Error(`Invalid Resource period/function: ${group.label}, row ${order + 2}`);
      if (!['', 'TRUE', 'FALSE', 'true', 'false'].includes(archived) || !['', 'Roadmap', 'Other'].includes(source)) throw new Error('Unknown Resource archive/source value');
      const number = (value: string) => { const n = Number(value); if (!value || !validNumber(n)) throw new Error('Invalid Resource number'); return n; };
      if (headcount) view.capacities.push({ group: group.id, period, function: fn, headcount: number(headcount) });
      if (!name && (fte || source || archived)) throw new Error('Resource attributes without project');
      if (!name && !headcount) throw new Error('Resource row has no data');
      if (name) {
        const item = { group: group.id, period, function: fn, project: name, source: source === 'Other' ? 'other' as const : source === 'Roadmap' ? 'roadmap' as const : undefined, order };
        if (name === RESOURCE_ARCHIVED_PROJECT && (source || archived.toUpperCase() === 'TRUE')) throw new Error('Unitemized total has project attributes');
        if (fte) view.allocations.push({ ...item, fte: number(fte) }); else view.projectRows.push(item);
        if (archived.toUpperCase() === 'TRUE' && !seenArchive.has(archiveKey(item))) { view.archivedProjects.push({ group: group.id, function: fn, project: name }); seenArchive.add(archiveKey(item)); }
      }
    }
  }
  return buildResourceDatabase(view, makeId, roadmapIds);
}

export function changeResourceDatabase(db: ResourceDatabase, change: ResourceChange, makeId: () => string): ResourceDatabase {
  validateResourceDatabase(db);
  const view = resourceDatabaseView(db);
  if (change.scope === 'year' ? !Number.isInteger(change.year) || change.year < 2000 || change.year > 2100 : !validPeriod(change.group, change.period)) throw new Error('Invalid Resource save scope');
  const inScope = (row: { group: string; period: string }) => row.group === change.group && (change.scope === 'year' ? row.period.startsWith(`${change.year}-`) : row.period === change.period);
  const inputs = [...change.capacities, ...change.allocations, ...(change.scope === 'year' ? change.projectRows : [])];
  if (inputs.some(row => !inScope(row))) throw new Error('Resource save contains out-of-scope rows');
  view.capacities = [...view.capacities.filter(row => !inScope(row)), ...change.capacities];
  const oldOrders = new Map(resourceEntriesInOrder(view.allocations, view.projectRows).map(row => [key(row.group, row.period, row.function, row.project), row.order]));
  let nextOrder = Math.max(-1, ...resourceEntriesInOrder(view.allocations, view.projectRows).map(row => row.order ?? -1)) + 1;
  const withOrder = <T extends AllocationRecord | ResourceProjectRow>(row: T): T => ({ ...row, order: row.order ?? oldOrders.get(key(row.group, row.period, row.function, row.project)) ?? nextOrder++ });
  view.allocations = [...view.allocations.filter(row => !inScope(row)), ...change.allocations.map(withOrder)];
  if (change.scope === 'year') {
    view.projectRows = [...view.projectRows.filter(row => !inScope(row)), ...change.projectRows.map(withOrder)];
    for (const item of change.archiveChanges) {
      if (!groupFunction(change.group, item.function) || !nonempty(item.project) || item.project === RESOURCE_ARCHIVED_PROJECT || typeof item.archived !== 'boolean') throw new Error('Invalid Resource archive change');
      const target = { group: change.group, function: item.function, project: item.project };
      view.archivedProjects = view.archivedProjects.filter(row => archiveKey(row) !== archiveKey(target));
      if (item.archived) view.archivedProjects.push(target);
    }
  } else {
    const allocated = new Set(change.allocations.map(row => key(row.function, row.project)));
    view.projectRows = view.projectRows.filter(row => !inScope(row) || !allocated.has(key(row.function, row.project)));
  }
  return buildResourceDatabase(view, makeId, new Map(), db);
}
