import { NextResponse } from "next/server";
import { getEditSession } from "@/lib/auth-guard";
import {
  COMPONENT_AGGREGATED_PERMISSION_ID,
  COMPONENT_DETAILS_PERMISSION_ID,
  COMPONENT_OVERVIEW_SHEETS,
  normalizeStandardValueColors,
  type ComponentOverviewConfig,
  type ComponentOverviewSheetTitle,
} from "@/lib/component-standard";
import { readComponentOverview, saveComponentOverviewConfig } from "@/lib/component-sheets";
import { readOnepageProjectMeta, readRoadmap } from "@/lib/sheets";
import { splitRoadmapCellProjects } from "@/lib/roadmap-projects";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

export async function GET() {
  const [componentSession, overviewSession] = await Promise.all([
    getEditSession(COMPONENT_DETAILS_PERMISSION_ID),
    getEditSession(COMPONENT_AGGREGATED_PERMISSION_ID),
  ]);
  if (!componentSession) return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
  if (!componentSession.canAccess && !overviewSession?.canAccess) {
    return NextResponse.json({ error: "无 Component 访问权限" }, { status: 403 });
  }

  try {
    const [overview, roadmap, onepageProjects] = await Promise.all([
      readComponentOverview(),
      readRoadmap(),
      readOnepageProjectMeta().catch(() => ({} as Awaited<ReturnType<typeof readOnepageProjectMeta>>)),
    ]);
    const projects = new Map<string, { project: string; designTeam: string; productFamily: string; launchYear: string; launchDate: string }>();
    for (const price of [...new Set(roadmap.prices)]) {
      for (const month of roadmap.months) {
        for (const project of splitRoadmapCellProjects(roadmap.cells[price]?.[month])) {
          if (projects.has(project)) continue;
          const meta = onepageProjects[project];
          projects.set(project, {
            project,
            designTeam: meta?.designTeam ?? "",
            productFamily: meta?.productFamily ?? "",
            launchYear: month.split("-")[0] ?? "",
            launchDate: month,
          });
        }
      }
    }
    return NextResponse.json({
      ...overview,
      projects: [...projects.values()].sort((a, b) => b.launchDate.localeCompare(a.launchDate) || a.project.localeCompare(b.project)),
      permissions: { canEdit: Boolean(overviewSession?.canEdit) },
    });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "读取 Component Overview 失败");
    console.error("[api/component-overview] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function PATCH(request: Request) {
  const session = await getEditSession(COMPONENT_AGGREGATED_PERMISSION_ID);
  if (!session) return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
  if (!session.canEdit) return NextResponse.json({ error: "无 Component Aggregated view 编辑权限" }, { status: 403 });

  let body: { config?: ComponentOverviewConfig; revision?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  if (!body.config) return NextResponse.json({ error: "缺少 Overview 配置" }, { status: 400 });

  try {
    const current = await readComponentOverview();
    const tables = new Map(current.tables.map((table) => [table.sheet, table]));
    const allowedSheets = new Set<ComponentOverviewSheetTitle>(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => title));
    const cardFields = Object.fromEntries(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
      const headers = new Set(tables.get(title)?.headers ?? []);
      const fields = (body.config?.cardFields?.[title] ?? []).filter((field) => headers.has(field));
      return [title, [...new Set(fields)]];
    })) as ComponentOverviewConfig["cardFields"];
    const cardTitleFields = Object.fromEntries(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
      const headers = new Set(tables.get(title)?.headers ?? []);
      const field = body.config?.cardTitleFields?.[title]?.trim() ?? "";
      return [title, headers.has(field) ? field : ""];
    })) as ComponentOverviewConfig["cardTitleFields"];
    const kpiRules = (body.config.kpiRules ?? []).filter((rule) => {
      if (!allowedSheets.has(rule.sheet) || !rule.column.trim() || !rule.value.trim()) return false;
      return tables.get(rule.sheet)?.headers.includes(rule.column);
    }).map((rule) => ({ sheet: rule.sheet, column: rule.column.trim(), value: rule.value.trim() }));
    const defaultProjects = [...new Set((body.config.defaultProjects ?? []).map((project) => project.trim()).filter(Boolean))];
    const defaultFilters = {
      designTeams: [...new Set((body.config.defaultFilters?.designTeams ?? []).map((value) => value.trim()).filter(Boolean))],
      productFamilies: [...new Set((body.config.defaultFilters?.productFamilies ?? []).map((value) => value.trim()).filter(Boolean))],
      launchYears: [...new Set((body.config.defaultFilters?.launchYears ?? []).map((value) => value.trim()).filter(Boolean))],
    };
    const standardValueColors = normalizeStandardValueColors(body.config.standardValueColors);
    const revision = await saveComponentOverviewConfig({ cardFields, cardTitleFields, defaultFilters, defaultProjects, kpiRules, standardValueColors }, typeof body.revision === 'string' ? body.revision : undefined);
    return NextResponse.json({ ok: true, ...(revision ? { revision } : {}) });
  } catch (error) {
    console.error("[api/component-overview] PATCH", error instanceof Error ? error.message : 'Save failed');
    return NextResponse.json({ error: error instanceof Error ? error.message : "保存 Component Overview 失败" }, { status: 502 });
  }
}
