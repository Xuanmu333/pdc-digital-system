import { NextResponse } from "next/server";
import { getEditSession, requireViewer } from "@/lib/auth-guard";
import { COMPONENT_DETAILS_PERMISSION_ID, componentHeaderPermissionId, componentSheetFromSlug } from "@/lib/component-standard";
import { functionSheetFromCategory } from "@/lib/function-data";
import { loadRoadmapProjects } from "@/lib/roadmap-project-options";
import { readOnepageProjectMeta } from "@/lib/sheets";
import { weeklyOdmProjects, weeklyProjectGroup } from "@/lib/weekly-email";
import { readAdminClassifications } from "@/lib/project-classification-store";
import {readHeatmapTemplates} from "@/lib/heatmap-standard-store";
import {heatmapScope} from "@/lib/heatmap-standards";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

/** GET /api/projects — 从 Roadmap 单元格提取全部项目名(去重排序) */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("context") === "component") {
    const sheet = componentSheetFromSlug(url.searchParams.get("sheet") ?? "");
    if (!sheet) return NextResponse.json({ error: "不支持的 Component 页面" }, { status: 400 });
    const [detailsSession, legacyHeaderSession] = await Promise.all([
      getEditSession(COMPONENT_DETAILS_PERMISSION_ID),
      getEditSession(componentHeaderPermissionId(sheet.slug)),
    ]);
    if (!detailsSession) {
      return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
    }
    if (!detailsSession.canEdit && !legacyHeaderSession?.canEdit) {
      return NextResponse.json({ error: "当前账号没有 Details 数据编辑权限" }, { status: 403 });
    }
  } else if (url.searchParams.get("context") === "function") {
    const source = url.searchParams.get("source") ?? "";
    const category = url.searchParams.get("category") ?? "";
    if (!functionSheetFromCategory(source, category)) return NextResponse.json({ error: "不支持的 Function 分类" }, { status: 400 });
    const session = await getEditSession(`function-${source}`);
    if (!session) return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
    if (!session.canEdit) return NextResponse.json({ error: "当前账号没有当前页面编辑权限" }, { status: 403 });
  } else if (url.searchParams.get("context") === "project-milestones") {
    const guard = await requireViewer("project-milestones");
    if (!guard.ok) return guard.response;
  } else if (url.searchParams.get("context") === "weekly-report") {
    const guard = await requireViewer("schedule");
    if (!guard.ok) return guard.response;
  } else if (url.searchParams.get("context") === "schedule-generator") {
    const guard = await requireViewer("toolbox-schedule-generate");
    if (!guard.ok) return guard.response;
  } else {
    const guard = await requireViewer("roadmap");
    if (!guard.ok) return guard.response;
  }
  try {
    if (url.searchParams.get("context") === "weekly-report") {
      const [projects, meta,heatmapTemplates,catalog] = await Promise.all([loadRoadmapProjects(), readOnepageProjectMeta(true),readHeatmapTemplates(),readAdminClassifications()]);
      return NextResponse.json({ projects, odmProjects:weeklyOdmProjects(projects,meta,catalog), heatmapTemplates,heatmapScopes:Object.fromEntries(projects.map(p=>[p,heatmapScope(meta[p]?.familyKey,meta[p]?.productCategory)])),groups: Object.fromEntries(projects.map(p => [p, weeklyProjectGroup(meta[p])])),
        families:Object.fromEntries(projects.map(p=>[p,meta[p]?.familyKey??meta[p]?.productFamily??""])) });
    }
    return NextResponse.json({ projects: await loadRoadmapProjects() });
  } catch (err) {
    const failure = sheetsErrorResponse(err, "读取项目清单失败");
    console.error("[api/projects] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}
