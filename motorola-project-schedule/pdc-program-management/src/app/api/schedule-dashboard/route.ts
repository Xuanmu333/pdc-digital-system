import { NextResponse } from "next/server";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { getEditSession, requireViewer } from "@/lib/auth-guard";
import {
  readOnepageProjectMeta,
  readRoadmap,
  readHardwareSchedule,
  readDashboardProject,
  readScheduleDashboardTables,
  setScheduleDashboardCell,
  setScheduleDashboardCells,
  type ScheduleCellEdit,
} from "@/lib/sheets";
import {
  PROJECT_STATUSES,
  duplicateHeatmapModule,
  SCHEDULE_TABLES,
  type RiskLevel,
  type ScheduleSheetName,
  type ScheduleTablesData,
} from "@/lib/schedule-dashboard";
import { splitRoadmapCellProjects } from "@/lib/roadmap-projects";
import { runHardwareSchedules } from "@/lib/schedule-generate";
import { createReadCache } from "@/lib/read-cache";
import { scheduleDashboardRevision } from "@/lib/schedule-dashboard-revision";
import { COMPLETED_PROJECT } from "@/lib/project-overview-phase";
import { swHeatmapProfile } from "@/lib/schedule-product-category";
import {readHeatmapTemplates} from "@/lib/heatmap-standard-store";
import {resolveHeatmap,heatmapScope,type MapName} from "@/lib/heatmap-standards";
import {parseHeatmapConfig} from "@/lib/schedule-dashboard";

export const dynamic = "force-dynamic";

type ProjectMetaMap = Record<string, { designTeam: string; productFamily: string; launchYear: string }>;

type Snapshot = {
  projects: string[];
  roadmapProjects: string[];
  projectMeta: ProjectMetaMap;
  tables: ScheduleTablesData;
  mainSchedules: import('@/lib/schedule-dashboard').ScheduleDashboardData['mainSchedules'];
  overviewStages?: string[];
};
const snapshots: Partial<Record<"overview" | "full", Snapshot>> = {};
let sourceRevision = scheduleDashboardRevision();

function emptyTables(): ScheduleTablesData {
  return Object.fromEntries(
    Object.keys(SCHEDULE_TABLES).map((name) => [name, {}]),
  ) as ScheduleTablesData;
}

function withTimeout<T>(promise: Promise<T>, milliseconds: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

const makeSources = (overview: boolean) => createReadCache(30_000, () => Promise.allSettled([
  withTimeout(readRoadmap(), 10_000, "Roadmap"),
  withTimeout((overview ? readHardwareSchedule().then(hw => ({ ...emptyTables(), "HW Schedule": hw })) : readScheduleDashboardTables()).then(async tables => {
    const main = await runHardwareSchedules(tables['HW Schedule'], false, overview);
    return { tables: { ...tables, 'HW Schedule': main.records }, mainSchedules: main.mainSchedules, overviewStages: main.overviewStages };
  }), 15_000, "Schedule sheets"),
  withTimeout(
    readOnepageProjectMeta().then(onepage => Object.fromEntries(
      Object.entries(onepage).map(([project, meta]) => [project, { ...meta, launchYear: "" }]),
    )).catch(() => ({} as ProjectMetaMap)),
    10_000,
    "Project metadata",
  ),
]));

const sources = { overview: makeSources(true), full: makeSources(false) };
function invalidateSources() { sources.overview.invalidate(); sources.full.invalidate(); }

export async function GET(request: Request) {
  const view = request && new URL(request.url).searchParams.get("view") === "overview" ? "overview" : "full";
  const dashboardCache = snapshots[view];
  const accessGuard = await requireViewer("schedule");
  if (!accessGuard.ok) return accessGuard.response;
  if (sourceRevision !== scheduleDashboardRevision()) {
    sourceRevision = scheduleDashboardRevision();
    invalidateSources();
  }
  try {
    const [[roadmapResult, tablesResult, projectMetaResult],heatmapTemplates] = await Promise.all([sources[view].get(),readHeatmapTemplates()]);
    const tables = tablesResult.status === "fulfilled"
      ? tablesResult.value.tables
      : dashboardCache?.tables ?? emptyTables();
    const session = accessGuard.session;
    const mainSchedules = tablesResult.status === 'fulfilled' ? tablesResult.value.mainSchedules : dashboardCache?.mainSchedules ?? {};
    const overviewStages = tablesResult.status === 'fulfilled' ? tablesResult.value.overviewStages : dashboardCache?.overviewStages;
    const parentCanEdit = session.canEdit;
    const projectMeta = projectMetaResult.status === "fulfilled"
      ? projectMetaResult.value
      : dashboardCache?.projectMeta ?? {};
    const projects = new Set<string>();
    const roadmapProjects = new Set<string>();
    if (roadmapResult.status === "fulfilled") {
      for (const byMonth of Object.values(roadmapResult.value.cells)) {
        for (const [month, cell] of Object.entries(byMonth)) {
          for (const projectName of splitRoadmapCellProjects(cell)) {
            projects.add(projectName);
            roadmapProjects.add(projectName);
            const launchYear = month.slice(0, 4);
            const currentMeta = projectMeta[projectName] ?? { designTeam: "", productFamily: "", launchYear: "" };
            if (!currentMeta.launchYear || launchYear < currentMeta.launchYear) {
              projectMeta[projectName] = { ...currentMeta, launchYear };
            }
          }
        }
      }
    } else {
      for (const project of dashboardCache?.roadmapProjects ?? []) roadmapProjects.add(project);
    }
    for (const table of Object.values(tables)) {
      for (const project of Object.keys(table)) projects.add(project);
    }
    if (projects.size === 0) {
      for (const project of dashboardCache?.projects ?? []) projects.add(project);
    }
    const projectList = [...projects].sort();
    if (projectList.length > 0 || tablesResult.status === "fulfilled") {
      snapshots[view] = {
        projects: projectList,
        roadmapProjects: [...roadmapProjects].sort(),
        projectMeta,
        tables,
        mainSchedules,
        overviewStages,
      };
    }
    const syncWarning = roadmapResult.status === "rejected" || tablesResult.status === "rejected"
      ? "Google Sheets connection is unstable. Showing the latest available data; edits will retry on save."
      : undefined;
    return NextResponse.json(
      {
        projects: projectList,
        roadmapProjects: [...roadmapProjects].sort(),
        projectMeta,
        tables,
        mainSchedules,
        overviewStages,
        canEdit: parentCanEdit,
        heatmapTemplates,
        ...(process.env.PDC_DATABASE_ID ? { storageMode: 'unified' } : {}),
        canEditScopes: {
          hw: parentCanEdit || session.grantedPermissions["schedule-hw"] === "edit",
          sw: parentCanEdit || session.grantedPermissions["schedule-sw"] === "edit",
          camera: parentCanEdit || session.grantedPermissions["schedule-camera"] === "edit",
        },
        email: session?.email ?? null,
        ...(syncWarning ? { syncWarning } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const failure = sheetsErrorResponse(error, "读取 Schedule Dashboard 失败");
    console.error("[api/schedule-dashboard] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function POST(request: Request) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  const batch = "edits" in input;
  const entries = "edits" in input ? input.edits : [input];
  if (!Array.isArray(entries) || !entries.length || entries.length > 200 || entries.some(entry => !entry || typeof entry !== "object" || ["sheet", "project", "field"].some(key => typeof entry[key] !== "string") || (entry.value !== undefined && typeof entry.value !== "string"))) {
    return NextResponse.json({ error: "无效的批量修改" }, { status: 400 });
  }
  if (new Set(entries.map(entry => entry.project.trim())).size !== 1 || new Set(entries.map(entry => entry.sheet.split(" ")[0])).size !== 1) {
    return NextResponse.json({ error: "一次只能保存同一项目的一个 Status" }, { status: 400 });
  }
  const edits: ScheduleCellEdit[] = [];
  for (const body of entries) {
    const sheet = body.sheet as ScheduleSheetName;
    const project = body.project?.trim();
    const field = body.field?.trim();
    const value = sheet?.endsWith(" Issues") ? (body.value ?? "") : (body.value?.trim() ?? "");
    if (!sheet || !Object.hasOwn(SCHEDULE_TABLES, sheet) || !project || !field) {
      return NextResponse.json(
        { error: "缺少或无效的 sheet / project / field" },
        { status: 400 },
      );
    }

    const allowedFields = SCHEDULE_TABLES[sheet] as readonly string[];
    if (sheet === 'HW Schedule' && field === 'Phase' && value !== COMPLETED_PROJECT && value !== '') return NextResponse.json({ error: 'Project stages are calculated from HW CWV dates and cannot be set manually.' }, { status: 409 });
    if (sheet === 'HW Schedule' && !['Owner', 'Status', 'Phase'].includes(field)) return NextResponse.json({ error: 'HW dates now use the shared Main schedule. Reload this page before editing.' }, { status: 409 });
    if ((sheet === 'SW Schedule' || sheet === 'Camera Schedule') && field !== 'Owner') return NextResponse.json({ error: 'Schedules now share project timelines. Reload this page before editing.' }, { status: 409 });
    if (!allowedFields.includes(field) || field === "Project") {
      return NextResponse.json({ error: `字段不属于 ${sheet}: ${field}` }, { status: 400 });
    }

    if (field === "Status" && value) {
      const statuses = PROJECT_STATUSES.map((status) => status.key) as readonly string[];
      if (!statuses.includes(value)) {
        return NextResponse.json({ error: "无效的项目状态" }, { status: 400 });
      }
    }
    if (sheet.endsWith("Heatmap") && value && !field.endsWith(" Label") && field !== "Options Config" && field !== "Comments Config") {
      const riskLevels: readonly RiskLevel[] = ["low", "middle", "high"];
      if (!riskLevels.includes(value as RiskLevel)) {
        return NextResponse.json({ error: "无效的风险等级" }, { status: 400 });
      }
    }
    edits.push({ sheet, project, field, value });
  }

  const first = edits[0];
  const scope = first.sheet.startsWith("HW ") ? "schedule-hw" : first.sheet.startsWith("SW ") ? "schedule-sw" : "schedule-camera";
  const [parentSession, scopedSession] = await Promise.all([getEditSession("schedule"), getEditSession(scope)]);
  if (!parentSession) return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
  if (!parentSession.canEdit && !scopedSession?.canEdit) return NextResponse.json({ error: "无编辑权限" }, { status: 403 });

  try {
    const names = edits.filter(edit => edit.sheet.endsWith(" Heatmap") && (edit.field === "Options Config" || edit.field.endsWith(" Label")));
    if (names.length && !process.env.PDC_DATABASE_ID) {
      const sheet = names[0].sheet, project = first.project;
      const record = { ...(await readDashboardProject(project))[sheet][project], ...Object.fromEntries(names.map(edit => [edit.field, edit.value])) };
      const [metadata,templates]=await Promise.all([readOnepageProjectMeta(),readHeatmapTemplates()]);
      const meta=metadata[project];
      const profile=swHeatmapProfile(meta?.familyKey??meta?.productFamily);
      const modules=resolveHeatmap(templates,heatmapScope(meta?.familyKey,meta?.productCategory),sheet as MapName,record,parseHeatmapConfig(record["Options Config"]??"")).modules;
      const duplicate = duplicateHeatmapModule(sheet, record,profile,modules);
      if (duplicate) return NextResponse.json({ error: `“${duplicate}” already exists in this Heatmap.` }, { status: 400 });
    }
    if (batch) await setScheduleDashboardCells(edits);
    else await setScheduleDashboardCell(first.sheet, first.project, first.field, first.value);
    invalidateSources();
    return NextResponse.json({ ok: true });
  } catch (error) {
    const quotaExceeded = (error as { code?: number })?.code === 429
      || (error instanceof Error && error.message.includes("Quota exceeded"));
    if (quotaExceeded) console.warn("[api/schedule-dashboard] POST Google Sheets quota exceeded");
    else console.error("[api/schedule-dashboard] POST", error);
    return NextResponse.json(
      { error: quotaExceeded ? "Google Sheets 读取频率已达到上限，请稍后重试；本次修改未保存。" : error instanceof Error ? error.message : "写入失败" },
      { status: quotaExceeded ? 503 : 502 },
    );
  }
}
