import { google } from "googleapis";
import { createScheduleService } from "./schedule-generate-legacy";
import { ScheduleSheet } from "./schedule-generate-sheet";
import { executeOverview } from "./schedule-overview";
import { SOURCE_SHEETS, STORAGE_HEADERS, scheduleStorageRequests, type StorageSheet } from "./schedule-storage";
import { scheduleTemplateCatalog, type TemplateRecord } from "./schedule-templates";
import { runSharedTemplateAction, TEMPLATE_HEADERS } from "./schedule-template-store";
import { hardwareRecords, mainSchedule, mergeHardwareMain, patchMainDates, projectHardwareMain, type MainDateEdit } from "./schedule-main";
import { readPlan, serializePlan, type Plan } from "./schedule-generator-model";
import type { MainSchedule } from "./schedule-dashboard";
import { createReadCache } from "./read-cache";
import { readStandardMilestoneLibrary } from "./standard-milestone-library-store";
import { projectStandardFields, timelineDomain } from "./project-schedule";
import { invalidateScheduleDashboard } from "./schedule-dashboard-revision";
import { overviewStages, projectOverviewPhase } from "./project-overview-phase";

export const SCHEDULE_GENERATE_DATABASE_ID = "1WyE3DP53yaTreoUC2l2PJjYP8QQsqD1y8-liesX3zVM";
export const SCHEDULE_ACTIONS = ["api_getProjectList", "api_loadScheduleData", "api_getLoginUserEmail", "getProjectList", "loadGanttProject", "saveGanttProject", "renameProject", "deleteProject"] as const;
export type ScheduleAction = typeof SCHEDULE_ACTIONS[number];
export const WRITE_ACTIONS = new Set<ScheduleAction>(["saveGanttProject", "renameProject", "deleteProject"]);

// Serialize read/check/write in this Node process. Multi-instance deployment needs
// a shared lock before enabling concurrent editing across replicas.
let pending: Promise<unknown> = Promise.resolve();
const overviewReadCaches = new Map<string, ReturnType<typeof createReadCache<ReturnType<typeof executeOverview>>>>();
type TemplateCatalog = { templates: ReturnType<typeof scheduleTemplateCatalog>; warning?: string };
const templateReadCaches = new Map<string, ReturnType<typeof createReadCache<TemplateCatalog>>>();
export function invalidateStandardScheduleCaches() {
  for (const cache of overviewReadCaches.values()) cache.invalidate();
  for (const cache of templateReadCaches.values()) cache.invalidate();
}
export function runScheduleAction(action: ScheduleAction, args: unknown[], email: string) {
  const result = pending.then(() => execute(action, args, email)).then((value) => {
    if (WRITE_ACTIONS.has(action)) for (const cache of templateReadCaches.values()) cache.invalidate();
    return value;
  });
  pending = result.catch(() => {});
  return result;
}

export function runScheduleOverview(project: string, json?: string, baseVersion = 0) {
  if (json === undefined) {
    let cache = overviewReadCaches.get(project);
    if (!cache) {
      cache = createReadCache(10_000, () => {
        const read = pending.then(() => execute("loadGanttProject", [], "schedule-overview@internal.invalid", { project, baseVersion: 0 }) as Promise<ReturnType<typeof executeOverview>>);
        pending = read.catch(() => {});
        return read;
      }, 5_000);
      if (overviewReadCaches.size >= 200) overviewReadCaches.delete(overviewReadCaches.keys().next().value!);
      overviewReadCaches.set(project, cache);
    }
    return cache.get();
  }
  const result = pending.then(() => execute("saveGanttProject", [], "schedule-overview@internal.invalid", { project, json, baseVersion }) as Promise<ReturnType<typeof executeOverview>>).then((value) => {
    invalidateScheduleDashboard();
    overviewReadCaches.get(project)?.invalidate();
    for (const cache of templateReadCaches.values()) cache.invalidate();
    return value;
  });
  pending = result.catch(() => {});
  return result;
}

export function runMainScheduleSave(project: string, edits: MainDateEdit[], baseVersion: number) {
  const result = pending.then(() => execute("saveGanttProject", [], "schedule-overview@internal.invalid", { project, edits, baseVersion }) as Promise<ReturnType<typeof executeOverview>>).then((value) => {
    invalidateScheduleDashboard();
    overviewReadCaches.get(project)?.invalidate();
    for (const cache of templateReadCaches.values()) cache.invalidate();
    return value;
  });
  pending = result.catch(() => {});
  return result;
}

/** All domain edits share the same serialized read/check/write as Generator. */
export function runProjectScheduleMutation(project: string, baseVersion: number, mutate: (plan: Plan | null) => Promise<Plan>) {
  const result = pending.then(() => execute("saveGanttProject", [], "schedule-overview@internal.invalid", { project, baseVersion, mutate }) as Promise<ReturnType<typeof executeOverview>>).then(value => {
    invalidateScheduleDashboard();
    overviewReadCaches.get(project)?.invalidate();
    for (const cache of templateReadCaches.values()) cache.invalidate();
    return value;
  });
  pending = result.catch(() => {});
  return result;
}

export function runHardwareSchedules(hardware: Record<string, Record<string, string>>, includeConfigurations = false, overviewOnly = false) {
  const result = pending.then(async () => {
    const [library, stored] = await Promise.all([readStandardMilestoneLibrary(), execute("getProjectList", [], "schedule-overview@internal.invalid", { project: "", baseVersion: 0, all: true, phasesOnly: overviewOnly }) as Promise<{ project_id: string; project_version: number; gantt_json: string }[]>]);
    const published = new Map(stored.map(record => [record.project_id.slice('schedule-overview:'.length), record]));
    const records: Record<string, Record<string, string>> = {}, mainSchedules: Record<string, MainSchedule> = {};
    const configurations: Record<string, { id: string; label: string; columns: MainSchedule["columns"]; record: Record<string,string> }[]> = {};
    for (const project of new Set([...Object.keys(hardware), ...published.keys()])) {
      const source = published.get(project), legacy = hardware[project] ?? {};
      const raw = source ? readPlan(JSON.parse(source.gantt_json)) : mergeHardwareMain(project, legacy).plan;
      const plan = projectStandardFields(raw, library.catalog, null, !overviewOnly);
      if (overviewOnly) {
        records[project] = { Status: legacy.Status ?? "", Owner: legacy.Owner ?? "", Phase: legacy.Phase ?? "" };
        mainSchedules[project] = { version: source?.project_version ?? 0, columns: [], overviewPhase: projectOverviewPhase(plan, library.catalog) };
        continue;
      }
      records[project] = projectHardwareMain(legacy, plan);
      if (includeConfigurations) {
        const hw = plan.timelines.filter(lane => timelineDomain(lane) === "Main");
        if (hw.some(lane => lane.hwConfiguration)) configurations[project] = hw.map(lane => {
          const view = { ...plan, timelines: [{ ...lane, isMain: true }] };
          return { id: String(lane.id), label: String(lane.hwConfiguration ?? "Main"), columns: mainSchedule(view, source?.project_version ?? 0).columns, record: projectHardwareMain(legacy, view) };
        });
      }
      mainSchedules[project] = mainSchedule(plan, source?.project_version ?? 0, library.catalog);
    }
    return { records, mainSchedules, configurations, overviewStages: overviewStages(library.catalog) };
  });
  pending = result.catch(() => {});
  return result;
}

export function runScheduleTemplates(email: string) {
  let cache = templateReadCaches.get(email);
  if (!cache) {
    cache = createReadCache(30_000, () => {
      const result = pending.then(async () => {
        const [legacy, published] = await Promise.allSettled([
          execute("getProjectList", [], email),
          execute("getProjectList", [], "schedule-overview@internal.invalid", { project: "", baseVersion: 0, list: true }),
        ]);
        if (published.status === "rejected") throw published.reason;
        if (legacy.status === "rejected") {
          if (!(legacy.reason instanceof Error) || legacy.reason.message !== "Unexpected schedule columns.") throw legacy.reason;
          return { templates: scheduleTemplateCatalog([], published.value as TemplateRecord[]), warning: "Saved project templates are available. Legacy templates could not be listed because their table headers need review; no legacy data was changed." };
        }
        return { templates: scheduleTemplateCatalog(legacy.value as TemplateRecord[], published.value as TemplateRecord[]) };
      });
      pending = result.catch(() => {});
      return result;
    }, 5_000);
    if (templateReadCaches.size >= 100) templateReadCaches.delete(templateReadCaches.keys().next().value!);
    templateReadCaches.set(email, cache);
  }
  return cache.get();
}

async function execute(action: ScheduleAction, args: unknown[], email: string, overview?: { project: string; json?: string; baseVersion: number; list?: boolean; all?: boolean; phasesOnly?: boolean; edits?: MainDateEdit[]; mutate?: (plan: Plan | null) => Promise<Plan> }): Promise<unknown> {
  if (WRITE_ACTIONS.has(action) && process.env.PDC_SCHEDULE_READ_ONLY === "1") throw new Error("Schedule migration is in progress. Please retry shortly.");
  if (process.env.PDC_DATABASE_ID) return (await import("./unified-database-store")).executeUnifiedSchedule(action, args, email, overview);
  if (action === "api_getLoginUserEmail") return email;
  const sheets = google.sheets({ version: "v4", auth: new google.auth.GoogleAuth({ scopes: ["https://www.googleapis.com/auth/spreadsheets"] }) });
  const databaseId = process.env.SCHEDULE_GENERATE_SPREADSHEET_ID || SCHEDULE_GENERATE_DATABASE_ID;
  const load = async (id: string, title: string) => {
    const response = await sheets.spreadsheets.get({ spreadsheetId: id, ranges: [`'${title}'`], includeGridData: true, fields: "sheets(properties(sheetId),data(rowData(values(effectiveValue,note))))" });
    const sheet = response.data.sheets?.[0];
    const data = sheet?.data?.[0]?.rowData ?? [];
    return new ScheduleSheet(sheet?.properties?.sheetId ?? 0, data.map(row => (row.values ?? []).map(cell => cell.effectiveValue?.stringValue ?? cell.effectiveValue?.numberValue ?? cell.effectiveValue?.boolValue ?? "")), data.map(row => (row.values ?? []).map(cell => cell.note ?? "")));
  };
  const storageTitle = overview ? "Schedule overview" : "ganttData";
  const usedSheetIds = new Set<number>();
  const books = new Map<string, Map<string, ScheduleSheet>>();
  const requests: import("googleapis").sheets_v4.Schema$Request[] = [];
  let properties: import("googleapis").sheets_v4.Schema$SheetProperties[] = [];
  if (action === "api_getProjectList" || action === "api_loadScheduleData") {
    const project = await load(databaseId, "project");
    books.set(databaseId, new Map([["project", project]]));
    if (action === "api_loadScheduleData") {
      const url = String(args[0] ?? "");
      if (!project.rows.slice(1).some(row => String(row[1] ?? "").trim() === url)) throw new Error("请选择项目目录中的文件");
      const id = url.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1] ?? (/^[a-zA-Z0-9_-]{30,}$/.test(url) ? url : "");
      if (!id) throw new Error("项目文件链接无效");
      const plan = await load(id, "plan-ms");
      const book = books.get(id) ?? new Map<string, ScheduleSheet>();
      book.set("plan-ms", plan); books.set(id, book);
    }
  } else {
    const meta = await sheets.spreadsheets.get({ spreadsheetId: databaseId, fields: "sheets.properties" });
    properties = (meta.data.sheets ?? []).flatMap(sheet => sheet.properties ? [sheet.properties] : []);
    for (const sheet of meta.data.sheets ?? []) if (sheet.properties?.sheetId !== undefined && sheet.properties.sheetId !== null) usedSheetIds.add(sheet.properties.sheetId);
    const exists = meta.data.sheets?.some(sheet => sheet.properties?.title === storageTitle);
    books.set(databaseId, new Map(exists ? [["ganttData", await load(databaseId, storageTitle)]] : []));
  }
  const service = createScheduleService({ openById: (id: string) => ({
    getSheetByName: (title: string) => books.get(id)?.get(title) ?? null,
    insertSheet: (title: string) => {
      let sheetId = 987654321; while (usedSheetIds.has(sheetId)) sheetId++; usedSheetIds.add(sheetId);
      const sheet = new ScheduleSheet(sheetId, []);
      books.get(id)!.set(title, sheet);
      requests.push({ addSheet: { properties: { sheetId: sheet.id, title: storageTitle, gridProperties: { rowCount: 10000, columnCount: overview ? 16 : TEMPLATE_HEADERS.length } } } });
      return sheet;
    },
  }) }, { getActiveUser: () => ({ getEmail: () => email }) }, databaseId);
  const sharedTemplate = !overview && action !== "api_getProjectList" && action !== "api_loadScheduleData";
  let templateSheet = books.get(databaseId)?.get("ganttData");
  if (sharedTemplate && !templateSheet) {
    let id = 987654321; while (usedSheetIds.has(id)) id++; usedSheetIds.add(id);
    templateSheet = new ScheduleSheet(id, []); books.get(databaseId)!.set("ganttData", templateSheet);
    requests.push({ addSheet: { properties: { sheetId: id, title: storageTitle, gridProperties: { rowCount: 10000, columnCount: TEMPLATE_HEADERS.length } } } });
  }
  if (overview?.edits) {
    const current = executeOverview(service, overview.project);
    if (!('plan' in current) || current.version !== overview.baseVersion) return { ok: false, conflict: true, version: current.version };
    let plan = current.plan;
    if (!plan) {
      const legacy = await load(process.env.SCHEDULE_SPREADSHEET_ID!, "HW Schedule");
      plan = mergeHardwareMain(overview.project, hardwareRecords(legacy.rows)[overview.project] ?? {}).plan;
    }
    overview.json = serializePlan(patchMainDates(plan, overview.edits));
  }
  if (overview?.mutate) {
    const current = executeOverview(service, overview.project);
    if (!('plan' in current) || current.version !== overview.baseVersion) return { ok: false, conflict: true, version: current.version };
    overview.json = serializePlan(await overview.mutate(current.plan ?? null));
  }
  const result = sharedTemplate ? runSharedTemplateAction(templateSheet!, action, args) : overview?.all ? service.getProjectList().filter((record: { project_id: string }) => record.project_id.startsWith('schedule-overview:')).map((record: { project_id: string }) => service.loadGanttProject(record.project_id, '')) : overview?.list ? service.getProjectList() : overview ? executeOverview(service, overview.project, overview.json, overview.baseVersion) : service[action](...args);
  if (action === "loadGanttProject" && !overview && properties.some(sheet => sheet.title === "Schedule records")) {
    const records = await load(databaseId, "Schedule records");
    const stored = result as { project_id: string; gantt_json: string };
    const header = (records.rows[0] ?? []).map(String), sourceColumn = header.indexOf("source_sheet"), idColumn = header.indexOf("schedule_id"), basisColumn = header.indexOf("date_basis");
    if ([sourceColumn, idColumn, basisColumn].some(index => index < 0)) throw new Error("Unexpected schedule record columns.");
    const record = records.rows.slice(1).find(row => row[sourceColumn] === storageTitle && row[idColumn] === stored.project_id);
    if (record) {
      const raw = JSON.parse(stored.gantt_json);
      const plan = raw.module === "planning" ? raw.planningData : raw;
      plan.settings ??= {};
      plan.settings.dateBasis ??= record[basisColumn];
      stored.gantt_json = JSON.stringify(raw);
    }
  }
  if (WRITE_ACTIONS.has(action) && !(result && typeof result === "object" && "conflict" in result && result.conflict)) {
    for (const book of books.values()) for (const sheet of book.values()) requests.push(...sheet.requests);
    if (requests.length) {
      const current = books.get(databaseId)?.get("ganttData");
      const titles = [...SOURCE_SHEETS, ...Object.keys(STORAGE_HEADERS)];
      const snapshots = await Promise.all(titles.map(async title => {
        const meta = properties.find(item => item.title === title);
        const sheet = title === storageTitle ? current : meta ? await load(databaseId, title) : undefined;
        if (!sheet) return null;
        return { title, id: sheet.id, rows: sheet.rows, rowCount: meta?.gridProperties?.rowCount ?? 10000, columnCount: meta?.gridProperties?.columnCount ?? 16 };
      }));
      requests.push(...scheduleStorageRequests(snapshots.filter((sheet): sheet is StorageSheet => sheet !== null), usedSheetIds));
      await sheets.spreadsheets.batchUpdate({ spreadsheetId: databaseId, requestBody: { requests } });
    }
  }
  return result;
}
