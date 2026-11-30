import { randomUUID } from 'node:crypto';
import { google, type sheets_v4 } from 'googleapis';
import { createProjectTableRead } from "./project-table-read";
import { createReadCache } from './read-cache';
import { DATABASE_COLUMNS, DATABASE_SCHEMA_VERSION, databaseTables, databaseSheetId, emptyDatabase, encodeSchedule, decodeSchedule, encodeReport, decodeReport, validateDatabase, type DatabaseData, type DatabaseRow, type DatabaseTable } from './unified-database-model';
import { SCHEDULE_TABLES, type ScheduleTablesData, type StatusHistorySheet } from './schedule-dashboard';
import { STANDARD_CATEGORIES, updateStandardCatalog, type StandardCatalog, type StandardFields } from './standard-milestone-library';
import { readPlan, serializePlan, type Plan } from './schedule-generator-model';
import { mergeHardwareMain, patchMainDates, type MainDateEdit } from './schedule-main';
import { syncProjectMaster, renameUnifiedProject } from './project-master';
import type { RoadmapDatabase } from './roadmap-database-model';
import { invalidateScheduleDashboard } from './schedule-dashboard-revision';
import { StandardSyncConflict, syncStandardScheduleRecords } from './sync-standard-schedule-records';

const databaseId = () => { if (!process.env.PDC_DATABASE_ID) throw new Error('Unified database is not configured.'); return process.env.PDC_DATABASE_ID; };
let client: sheets_v4.Sheets | undefined;
const api = () => client ??= google.sheets({ version: 'v4', timeout: 30_000, auth: new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/spreadsheets'] }) });
let pending: Promise<unknown> = Promise.resolve();
export class DatabaseVersionConflict extends Error {}

async function loadDatabase(tables: readonly DatabaseTable[] = databaseTables, limits: Partial<Record<DatabaseTable,number>> = {}): Promise<DatabaseData> {
  const response = await api().spreadsheets.values.batchGet({ spreadsheetId: databaseId(), ranges: tables.map(table => `'${table}'` + (limits[table] ? `!A:${String.fromCharCode(64+limits[table]!)}` : '')), valueRenderOption: 'UNFORMATTED_VALUE' });
  const data = emptyDatabase();
  tables.forEach((table, index) => {
    const rows = response.data.valueRanges?.[index]?.values ?? [], columns = DATABASE_COLUMNS[table].slice(0,limits[table]);
    if (JSON.stringify(rows[0]) !== JSON.stringify(columns)) throw new Error(`Unified database header mismatch: ${table}`);
    data[table] = rows.slice(1).filter(row => row.some(value => value !== '')).map(row => Object.fromEntries(columns.map((field, i) => [field, row[i] ?? ''])));
  });
  if (data.database_meta.length !== 1 || data.database_meta[0].schema_version !== DATABASE_SCHEMA_VERSION) throw new Error('Unsupported unified database schema.');
  return data;
}
const reads = createReadCache(30_000, loadDatabase, 5_000);
const projection = (...tables: DatabaseTable[]) => createReadCache(30_000, () => loadDatabase(['database_meta', ...tables]), 5_000);
const catalogReads = projection('standard_fields');
const directoryReads = projection('projects', 'schedules');
const planReads = projection('projects', 'schedules', 'timelines', 'milestones', 'dependencies', 'holidays');
// The overview needs CWV milestones, not dependencies, holidays or report contents.
const phaseReads = createReadCache(30_000, () => loadDatabase(['database_meta','projects','schedules','timelines','milestones'],{projects:2,schedules:6,milestones:12}), 5_000);
const planChildren=['timelines','milestones','dependencies','holidays'] as const;
let planIndex: ReturnType<typeof createProjectTableRead> | undefined;
async function singlePlan(name:string, byProject:boolean){
  const directory=await directoryReads.get();
  const projectId=byProject?projectRow(directory,name)?.project_id:undefined;
  const row=byProject ? directory.schedules.find(r=>r.record_type==='project'&&r.project_id===projectId)
    : directory.schedules.find(r=>r.record_type==='template'&&r.schedule_id===name);
  if(!row)return directory;
  planIndex??=createProjectTableRead(api().spreadsheets,databaseId(),planChildren);
  const grids=await planIndex.get(String(row.schedule_id)),data={...directory};
  planChildren.forEach((table,i)=>{
    const columns=DATABASE_COLUMNS[table];
    if(JSON.stringify(grids[i][0])!==JSON.stringify(columns))throw Error("Invalid schedule schema: "+table);
    data[table]=grids[i].slice(1).flatMap(r=>[Object.fromEntries(columns.map((key,k)=>[key,r[k]??'']))]);
  });
  return data;
}
const metadataReads = projection('projects');
const reportIndex = createReadCache(30_000, async () => {
  const children = ['risk_items','summary_blocks'] as const;
  const [data, response] = await Promise.all([
    loadDatabase(['database_meta','projects','report_versions']),
    api().spreadsheets.values.batchGet({spreadsheetId:databaseId(),ranges:children.flatMap(t=>[`'${t}'!1:1`,`'${t}'!A2:A`]),valueRenderOption:'UNFORMATTED_VALUE'}),
  ]);
  const keys = children.map((table,i)=>{
    if(JSON.stringify(response.data.valueRanges?.[2*i]?.values?.[0])!==JSON.stringify(DATABASE_COLUMNS[table])) throw new Error('Invalid report schema');
    const ids=response.data.valueRanges?.[2*i+1]?.values??[];
    return {table,ids};
  });
  return {data,keys};
},5_000);
type ReportSnapshot = Awaited<ReturnType<typeof reportIndex.get>>;
const reportPages=new WeakMap<ReportSnapshot,Map<string,Promise<DatabaseData>>>();
async function reportsFor(project?:string, origin: 'weekly'|'legacy_undated'=project===undefined?'legacy_undated':'weekly'):Promise<DatabaseData>{
  const index=await reportIndex.get();
  const projectId=project===undefined?undefined:projectRow(index.data,project)?.project_id;
  const cache=reportPages.get(index)??new Map<string,Promise<DatabaseData>>();reportPages.set(index,cache);
  const key=JSON.stringify([project??null,origin]);
  async function read(){
    const versions=index.data.report_versions.filter(v=>v.origin===origin&&(project===undefined||v.project_id===projectId));
    const ids=new Set(versions.map(v=>v.report_version_id)),data={...index.data,report_versions:versions};
    const filters:{table:'risk_items'|'summary_blocks';start:number;end:number}[]=[];
    for(const {table,ids:lookup} of index.keys)lookup.forEach(([id],i)=>{
      if(!ids.has(id))return;
      const prev=filters.at(-1),n=i+1;
      if(prev?.table===table&&prev.end===n)prev.end=n+1;else filters.push({table,start:n,end:n+1});
    });
    if(filters.length){
      const result=await api().spreadsheets.values.batchGetByDataFilter({spreadsheetId:databaseId(),requestBody:{valueRenderOption:'UNFORMATTED_VALUE',
        dataFilters:filters.map(f=>({gridRange:{sheetId:databaseSheetId(f.table),startRowIndex:f.start,endRowIndex:f.end}}))}});
      const values=new Map(result.data.valueRanges?.flatMap(b=>(b.dataFilters??[]).map(f=>[f.gridRange?.sheetId+':'+f.gridRange?.startRowIndex,b.valueRange?.values??[]] as const)));
      data.risk_items=[];data.summary_blocks=[];
      for(const f of filters){
        const rows=values.get(databaseSheetId(f.table)+':'+f.start),columns=DATABASE_COLUMNS[f.table];
        if(rows?.length!==f.end-f.start||rows.some(r=>!ids.has(r[0]))){reportIndex.invalidate();throw new Error('Report rows changed; retry');}
        for(const row of rows)data[f.table].push(Object.fromEntries(columns.map((c,i)=>[c,row[i]??''])));
      }
    }
    return data;
  }
  if(!cache.has(key))cache.set(key,read().catch(err=>{cache.delete(key);throw err;}));
  return cache.get(key)!;
}
function invalidateReads() { planIndex?.invalidate(); for (const cache of [reads, catalogReads, directoryReads, planReads, phaseReads, metadataReads, reportIndex]) cache.invalidate(); }
export const readUnifiedDatabase = (force = false) => { if (force) invalidateReads(); return reads.get(); };
const rowValues = (table: DatabaseTable, row?: DatabaseRow) => DATABASE_COLUMNS[table].map(field => row?.[field] ?? '');
export function databaseChanges(before: DatabaseData, after: DatabaseData): sheets_v4.Schema$Request[] {
  const requests: sheets_v4.Schema$Request[] = [];
  for (const table of databaseTables) {
    const previous = before[table], next = after[table], count = Math.max(previous.length, next.length);
    for (let i = 0; i < count;) {
      if (JSON.stringify(rowValues(table, previous[i])) === JSON.stringify(rowValues(table, next[i]))) { i++; continue; }
      const start = i, rows: sheets_v4.Schema$RowData[] = [];
      do {
        rows.push({ values: rowValues(table, next[i]).map(value => ({ userEnteredValue: typeof value === 'number' ? { numberValue: value } : typeof value === 'boolean' ? { boolValue: value } : { stringValue: value } })) });
        i++;
      } while (i < count && JSON.stringify(rowValues(table, previous[i])) !== JSON.stringify(rowValues(table, next[i])));
      requests.push({ updateCells: { range: { sheetId: databaseSheetId(table), startRowIndex: start + 1, endRowIndex: i + 1, startColumnIndex: 0, endColumnIndex: DATABASE_COLUMNS[table].length }, rows, fields: 'userEnteredValue' } });
    }
  }
  return requests;
}

/** Sheets does not provide compare-and-swap. Production must retain one writer
 * instance until this repository is backed by a transactional database. */
async function mutate<T>(change: (data: DatabaseData) => T | Promise<T>, allowProjectRename = false): Promise<T> {
  if (process.env.PDC_SCHEDULE_READ_ONLY === '1') throw new Error('Schedule data is being migrated. Please retry after the maintenance window.');
  const task = pending.then(async () => {
    if (!allowProjectRename) {
      const { assertProjectWritesAvailable } = await import('./project-rename-store');
      await assertProjectWritesAvailable();
    }
    const before = await loadDatabase(), after = structuredClone(before);
    const result = await change(after);
    const requests = databaseChanges(before, after);
    if (requests.length) {
      validateDatabase(after);
      after.database_meta[0].revision = Number(before.database_meta[0].revision) + 1;
      // Allocate extra rows only when needed. The stable table IDs belong to this
      // schema and are validated during migration before enabling the repository.
      const metadata = await api().spreadsheets.get({ spreadsheetId: databaseId(), fields: 'sheets.properties(sheetId,gridProperties.rowCount)' });
      const growth: sheets_v4.Schema$Request[] = [];
      for (const table of databaseTables) {
        const sheet = metadata.data.sheets?.find(sheet => sheet.properties?.sheetId === databaseSheetId(table));
        if (!sheet) throw new Error('Unified database table identity changed.');
        const size = sheet.properties?.gridProperties?.rowCount ?? 0, needed = after[table].length + 1;
        if (needed > size) growth.push({ appendDimension: { sheetId: databaseSheetId(table), dimension: 'ROWS', length: Math.max(100, needed - size) } });
      }
      await api().spreadsheets.batchUpdate({ spreadsheetId: databaseId(), requestBody: { requests: [...growth, ...databaseChanges(before, after)] } });
      invalidateReads();
    }
    return result;
  });
  pending = task.catch(() => {});
  return task;
}

function projectRow(data: DatabaseData, name: string, create = false) {
  let row = data.projects.find(project => project.project_name === name);
  if (!row && create) { row = { project_id: randomUUID(), project_name: name, health_status: '', lifecycle_status: 'active', hw_owner: '', sw_owner: '', camera_owner: '' }; data.projects.push(row); }
  return row;
}

export async function synchronizeRoadmapProjects(roadmap: RoadmapDatabase, previous?: RoadmapDatabase) {
  const result = await mutate(data => syncProjectMaster(data, roadmap, previous));
  invalidateScheduleDashboard();
  return result;
}

export async function renameStatusProject(oldName: string, newName: string, resume = false, roadmap?: RoadmapDatabase) {
  await mutate(data => {
    if (resume && !data.projects.some(row => row.project_name === oldName) && data.projects.some(row => row.project_name === newName)) return;
    if (!data.projects.some(row => row.project_name === oldName) && roadmap) syncProjectMaster(data, roadmap);
    renameUnifiedProject(data, oldName, newName);
  }, true);
  invalidateScheduleDashboard();
}
function replaceSchedule(data: DatabaseData, row: DatabaseRow, plan: Plan) {
  const encoded = encodeSchedule(row, plan);
  for (const table of Object.keys(encoded) as (keyof typeof encoded)[]) {
    const replacement = encoded[table];
    // Preserve physical row positions for normal saves; date edits only write the
    // affected rows, not every other project's schedule or a parallel index.
    const indexes = data[table].flatMap((item, index) => item.schedule_id === row.schedule_id ? [index] : []);
    indexes.forEach((index, i) => { if (replacement[i]) data[table][index] = replacement[i]; });
    if (replacement.length < indexes.length) { const remove = new Set(indexes.slice(replacement.length)); data[table] = data[table].filter((_, index) => !remove.has(index)); }
    if (replacement.length > indexes.length) data[table].push(...replacement.slice(indexes.length));
  }
}

type OverviewRequest = { project: string; json?: string; baseVersion: number; list?: boolean; all?: boolean; phasesOnly?: boolean; edits?: MainDateEdit[]; mutate?: (plan: Plan | null) => Promise<Plan> };
export async function executeUnifiedSchedule(action: string, args: unknown[], email: string, overview?: OverviewRequest): Promise<unknown> {
  if (action === 'api_getLoginUserEmail') return email;
  if (action.startsWith('api_')) throw new Error('This retired external-project import is not configured. Use the project or template picker.');
  const operation = async (data: DatabaseData) => {
    const type = overview ? 'project' : 'template';
    const list = data.schedules.filter(row => row.record_type === type);
    const dto = (row: DatabaseRow, includePlan = false) => ({ project_id: overview ? `schedule-overview:${data.projects.find(project => project.project_id === row.project_id)?.project_name}` : row.schedule_id, project_name: row.schedule_name, project_version: row.revision, updated_at: row.updated_at, ...(includePlan ? { gantt_json: serializePlan(decodeSchedule(data, row)) } : {}) });
    if (overview?.all && overview.phasesOnly) {
      // Overview uses only the primary lane and points with a CWV date. Never rebuild editor canvases here.
      const main = new Map<DatabaseRow['schedule_id'],DatabaseRow>();
      for(const lane of data.timelines) {
        if(lane.is_main!==true && String(lane.name).toLowerCase().replace(/[\s_-]+/g,"")!=="main")continue;
        const previous=main.get(lane.schedule_id);
        if(!previous||Number(lane.sort_order)<Number(previous.sort_order))main.set(lane.schedule_id,lane);
      }
      const points=new Map<DatabaseRow['schedule_id'],DatabaseRow[]>();
      for(const node of data.milestones)if(node.cwv_date && node.excluded!==true && main.get(node.schedule_id)?.timeline_id===node.timeline_id){
        const group=points.get(node.schedule_id)??[];group.push(node);points.set(node.schedule_id,group);
      }
      return list.map(row=>{
        const lane=main.get(row.schedule_id),nodes=points.get(row.schedule_id);
        const timelines=lane&&nodes?[{...JSON.parse(String(lane.style_json||"{}")),id:lane.timeline_id,name:lane.name,isMain:lane.is_main===true,scheduleDomain:lane.domain,
          milestones:nodes.map(n=>({id:n.milestone_id,name:n.name,cwvDate:n.cwv_date,standardFieldId:n.standard_field_id||undefined,standardHidden:n.hidden===true}))}]:[];
        return {...dto(row),gantt_json:JSON.stringify({timelines})};
      });
    }
    if (overview?.all) return list.map(row => dto(row, true));
    if (overview?.list || action === 'getProjectList') return list.map(row => dto(row));
    const project = overview ? projectRow(data, overview.project) : undefined;
    const row = overview ? list.find(row => row.project_id === project?.project_id) : list.find(row => row.schedule_id === String(args[0] ?? ''));
    if (action === 'loadGanttProject') {
      if (overview) return { plan: row ? decodeSchedule(data, row) : null, version: row ? Number(row.revision) : 0 };
      if (!row) throw new Error('Schedule not found.'); return dto(row, true);
    }
    if (action === 'deleteProject') {
      if (!row) throw new Error('Schedule not found.');
      for (const table of ['schedules', 'timelines', 'milestones', 'dependencies', 'holidays'] as const) data[table] = data[table].filter(item => item.schedule_id !== row.schedule_id);
      return { ok: true };
    }
    if (action === 'renameProject') {
      if (!row || !String(args[1] ?? '').trim()) throw new Error('Schedule and name are required.');
      row.schedule_name = String(args[1]).trim(); row.revision = Number(row.revision) + 1; row.updated_at = new Date().toISOString(); return { ok: true };
    }
    if (action !== 'saveGanttProject') throw new Error('Unsupported schedule action.');
    const revision = Number(row?.revision ?? 0), expected = overview?.baseVersion ?? Number(args[4] ?? 0);
    const force = !overview && (args[5] === true || args[5] === 'true');
    if (!force && revision !== expected) return overview ? { ok: false, conflict: true, version: revision } : { ok: false, conflict: true, project_version: revision, deleted: !row };
    const current = row ? decodeSchedule(data, row) : null;
    const plan = overview?.mutate ? await overview.mutate(current) : overview?.edits ? patchMainDates(current ?? mergeHardwareMain(overview.project, {}).plan, overview.edits) : readPlan(JSON.parse(overview?.json ?? String(args[2])));
    if (overview && plan.settings.roadmapProject !== overview.project) throw new Error('Project mismatch.');
    const targetProject = overview ? projectRow(data, overview.project, true) : undefined;
    const next = { schedule_id: row?.schedule_id ?? (overview ? `schedule-overview:${overview.project}` : String(args[0])), project_id: targetProject?.project_id ?? '', record_type: type, schedule_name: overview?.project ?? String(args[1]), revision: revision + 1, updated_at: new Date().toISOString() };
    if (!next.schedule_id || !next.schedule_name.trim()) throw new Error('Schedule ID and name are required.');
    replaceSchedule(data, next, plan);
    return overview ? { ok: true, version: next.revision } : { ok: true, project_id: next.schedule_id, project_version: next.revision, updated_at: next.updated_at };
  };
  if(action==='loadGanttProject'&&!overview?.all&&!overview?.list)return operation(await singlePlan(overview?.project??String(args[0]??''),!!overview));
  return ['saveGanttProject', 'renameProject', 'deleteProject'].includes(action) ? mutate(operation) : operation(await ((!overview?.all && (overview?.list || action === 'getProjectList')) ? directoryReads : overview?.phasesOnly ? phaseReads : planReads).get());
}

function hardwareMetadata(project:DatabaseRow){return {Owner:String(project.hw_owner),Status:String(project.health_status),Phase:project.lifecycle_status==='complete'?'Complete':''};}
export async function readUnifiedHardwareMetadata(){
  return Object.fromEntries((await metadataReads.get()).projects.map(p=>[String(p.project_name),hardwareMetadata(p)]));
}
export async function readUnifiedPlanMetadata(){
  const {projects}=await metadataReads.get();
  return {
    "HW Schedule":Object.fromEntries(projects.map(p=>[String(p.project_name),hardwareMetadata(p)])),
    "SW Schedule":Object.fromEntries(projects.map(p=>[String(p.project_name),{Owner:String(p.sw_owner)}])),
    "Camera Schedule":Object.fromEntries(projects.map(p=>[String(p.project_name),{Owner:String(p.camera_owner)}])),
  };
}
export async function readUnifiedDashboard(name?: string): Promise<ScheduleTablesData> {
  const data = await reportsFor(name,'legacy_undated');
  const tables = Object.fromEntries(Object.keys(SCHEDULE_TABLES).map(sheet => [sheet, {}])) as ScheduleTablesData;
  for (const project of data.projects.filter(p=>name===undefined || p.project_name===name)) {
    const name = String(project.project_name);
    tables['HW Schedule'][name] = hardwareMetadata(project);
    tables['SW Schedule'][name] = { Owner: String(project.sw_owner) }; tables['Camera Schedule'][name] = { Owner: String(project.camera_owner) };
    // Undated imported baselines are never assigned to an invented report week.
    for (const row of data.report_versions.filter(row => row.project_id === project.project_id && row.origin === 'legacy_undated')) tables[`${row.domain} ${row.section === 'heatmap' ? 'Heatmap' : 'Issues'}` as StatusHistorySheet][name] = decodeReport(data, row);
  }
  return tables;
}
export async function readUnifiedVersions(name: string): Promise<Partial<Record<StatusHistorySheet, Record<string, Record<string, string>>>>> {
  const data = await reportsFor(name), project = projectRow(data, name), result: Partial<Record<StatusHistorySheet, Record<string, Record<string, string>>>> = {};
  for (const version of data.report_versions.filter(row => row.project_id === project?.project_id && row.origin === 'weekly').sort((a, b) => Number(a.revision) - Number(b.revision))) {
    const sheet = `${version.domain} ${version.section === 'heatmap' ? 'Heatmap' : 'Issues'}` as StatusHistorySheet;
    (result[sheet] ??= {})[String(version.week_start)] = decodeReport(data, version);
  }
  return result;
}
export async function saveUnifiedVersions(name: string, week: string, entries: { sheet: StatusHistorySheet; record: Record<string, string> }[]) {
  return mutate(data => {
    const project = projectRow(data, name, true)!, savedAt = new Date().toISOString(), result: Partial<Record<StatusHistorySheet, Record<string, string>>> = {};
    for (const entry of entries) {
      const domain = entry.sheet.split(' ')[0], section = entry.sheet.endsWith('Heatmap') ? 'heatmap' : 'summary';
      const revision = Math.max(0, ...data.report_versions.filter(row => row.project_id === project.project_id && row.domain === domain && row.section === section && row.week_start === week && row.origin === 'weekly').map(row => Number(row.revision))) + 1;
      const version = { report_version_id: randomUUID(), project_id: project.project_id, domain, section, week_start: week, revision, saved_at: savedAt, origin: 'weekly' };
      const encoded = encodeReport(version, entry.record);
      for (const table of ['report_versions', 'risk_items', 'summary_blocks'] as const) data[table].push(...encoded[table]);
      result[entry.sheet] = decodeReport(data, version);
    }
    return result;
  });
}
export async function setUnifiedMetadata(edits: { sheet: string; project: string; field: string; value: string }[]) {
  return mutate(data => {
    for (const edit of edits) {
      // Never acknowledge a discarded write from an older, still-open client.
      if (edit.sheet.endsWith(' Heatmap') || edit.sheet.endsWith(' Issues')) throw new Error('Please refresh this page before saving; weekly reports now use the unified database.');
      const row = projectRow(data, edit.project, true)!;
      if (edit.field === 'Owner') row[edit.sheet === 'HW Schedule' ? 'hw_owner' : edit.sheet === 'SW Schedule' ? 'sw_owner' : 'camera_owner'] = edit.value;
      else if (edit.sheet === 'HW Schedule' && edit.field === 'Status') row.health_status = edit.value;
      else if (edit.sheet === 'HW Schedule' && edit.field === 'Phase') row.lifecycle_status = edit.value === 'Complete' ? 'complete' : 'active';
      else throw new Error('Schedule dates must be saved through the shared schedule.');
    }
  });
}
function library(data: DatabaseData) {
  const catalog = Object.fromEntries(STANDARD_CATEGORIES.map(category => [category, data.standard_fields.filter(row => row.category === category).sort((a, b) => Number(a.sort_order) - Number(b.sort_order)).map(row => ({ id: String(row.field_id), name: String(row.name), aliases: JSON.parse(String(row.aliases_json)) as string[], ...(row.retired ? { retired: true } : {}), ...(category === 'Main' ? { overviewPhase: String(row.overview_stage) || null } : {}) }))])) as StandardCatalog;
  const fields = Object.fromEntries(STANDARD_CATEGORIES.map(category => [category, catalog[category].filter(field => !field.retired).map(field => field.name)])) as StandardFields;
  return { fields, catalog, version: Number(data.database_meta[0].library_revision) };
}
export const readUnifiedLibrary = async () => library(await catalogReads.get());
export async function saveUnifiedLibrary(fields: StandardFields, version: number, identities: unknown, families: Record<string,{productFamily:string}> = {}) {
  return mutate(data => {
    const previous = library(data);
    if (previous.version !== version) throw new DatabaseVersionConflict('A newer field library is available.');
    const catalog = updateStandardCatalog(previous.catalog, fields, identities);
    try { syncStandardScheduleRecords(data,catalog,previous.catalog,families); }
    catch(error){ if(error instanceof StandardSyncConflict)throw new DatabaseVersionConflict(error.message);throw error; }
    data.standard_fields = STANDARD_CATEGORIES.flatMap(category => catalog[category].map((field, index) => ({ field_id: field.id, category, sort_order: index, name: field.name, retired: field.retired === true, overview_stage: field.overviewPhase ?? '', aliases_json: JSON.stringify(field.aliases) })));
    if (JSON.stringify(library(data).catalog) !== JSON.stringify(previous.catalog)) data.database_meta[0].library_revision = version + 1;
    return library(data);
  });
}
