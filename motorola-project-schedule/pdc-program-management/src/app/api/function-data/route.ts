import { NextResponse } from "next/server";
import { thermalTemplates } from "@/lib/thermal-mdu30-store";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { getEditSession } from "@/lib/auth-guard";
import { functionProjectColumn, functionSheetFromCategory, isBbCharging } from "@/lib/function-data";
import { readFunctionTable, saveFunctionTable } from "@/lib/function-data-sheets";
import { readOnepageProjectMeta, readRoadmap } from "@/lib/sheets";
import { splitRoadmapCellProjects } from "@/lib/roadmap-projects";

export const dynamic = "force-dynamic";

function permissionId(source: string): string | null {
  return ["bb", "me", "rf", "ant", "audio"].includes(source) ? `function-${source}` : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const source = url.searchParams.get("source") ?? "";
  const category = url.searchParams.get("category") ?? "";
  const sheet = functionSheetFromCategory(source, category);
  const pagePermission = permissionId(source);
  if (!sheet || !pagePermission) return NextResponse.json({ error: "不支持的 Function 分类" }, { status: 400 });

  try {
    const session = await getEditSession(pagePermission);
    if (!session) return NextResponse.json({ error: "未登录，请先登录" }, { status: 401 });
    if (!session.canAccess) return NextResponse.json({ error: "无当前页面访问权限" }, { status: 403 });
    const thermal = source === "bb" && category === "thermal-mdu30";
    const [data, templates, metadata] = await Promise.all([
      readFunctionTable(source, category, url.searchParams.get("force") === "1"),
      thermal ? thermalTemplates.get() : Promise.resolve(undefined),
      (thermal || isBbCharging(source, category) || (source === "rf" && (category === "rffe" || category === "data")) || source === "audio" || source === "me" || (source === "ant" && category === "phone")) ? Promise.all([
        readRoadmap().catch(() => null),
        readOnepageProjectMeta().catch(() => ({} as Awaited<ReturnType<typeof readOnepageProjectMeta>>)),
      ]) : Promise.resolve(null),
    ]);
    const projectColumn = functionProjectColumn(data.headers, source, category);
    const projects = metadata && projectColumn >= 0
      ? (() => {
        const [roadmap, onepageProjects] = metadata;
        const launchDates = new Map<string, string>();
        if (roadmap) for (const price of [...new Set(roadmap.prices)]) for (const month of roadmap.months) {
          for (const project of splitRoadmapCellProjects(roadmap.cells[price]?.[month])) {
            if (!launchDates.has(project)) launchDates.set(project, month);
          }
        }
        return [...new Set(data.rows.map((row) => row[projectColumn]?.trim()).filter((project): project is string => Boolean(project)))].map((project) => {
          const meta = onepageProjects[project];
          const launchDate = launchDates.get(project) ?? "";
          return { project, designTeam: meta?.designTeam ?? "", productFamily: meta?.productFamily ?? "", productCategory: meta?.productCategory, launchYear: launchDate.slice(0, 4), launchDate };
        }).sort((a, b) => b.launchDate.localeCompare(a.launchDate) || a.project.localeCompare(b.project));
      })()
      : undefined;
    const thermalProjects = thermal && metadata?.[0] ? [...new Set(Object.values(metadata[0].cells).flatMap(prices => Object.values(prices).flatMap(splitRoadmapCellProjects)))] : undefined;
    return NextResponse.json({ ...data, templates, thermalProjects, ...(projects ? { projects } : {}), permissions: { canEdit: source !== "me" && session.canEdit } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "读取 Function 表失败");
    console.error("[api/function-data] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

type SaveBody = {
  expectedHeaders?: string[];
  source?: string;
  category?: string;
  cells?: Array<{ row?: number; column?: number; value?: string }>;
  columnLayout?: Array<{ source?: number | null; header?: string }>;
};

export async function PATCH(request: Request) {
  let body: SaveBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  const source = String(body.source ?? "");
  const category = String(body.category ?? "");
  const sheet = functionSheetFromCategory(source, category);
  const pagePermission = permissionId(source);
  if (!sheet || !pagePermission) return NextResponse.json({ error: "不支持的 Function 分类" }, { status: 400 });
  const cells = (body.cells ?? []).map((cell) => ({ row: Number(cell.row), column: Number(cell.column), value: String(cell.value ?? "") }));
  const columnLayout = body.columnLayout?.map((column) => ({ source: column.source === null ? null : Number(column.source), header: String(column.header ?? "") }));
  if (!cells.length && !columnLayout) return NextResponse.json({ error: "没有需要保存的修改" }, { status: 400 });

  try {
    const session = await getEditSession(pagePermission);
    if (!session) return NextResponse.json({ error: "未登录，请先登录" }, { status: 401 });
    if (source === "me") return NextResponse.json({ error: "ME Phone and Watch are view-only" }, { status: 403 });
    if (!session.canEdit) return NextResponse.json({ error: "当前账号没有当前页面编辑权限" }, { status: 403 });
    const current = await readFunctionTable(source, category, true);
    await saveFunctionTable(source, category, { cells, columnLayout, expectedHeaders: Array.isArray(body.expectedHeaders) ? body.expectedHeaders.map(String) : undefined }, current);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/function-data] PATCH", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "保存 Function 表失败" }, { status: 502 });
  }
}
