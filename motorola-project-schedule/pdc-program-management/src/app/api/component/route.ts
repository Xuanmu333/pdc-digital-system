import { NextResponse } from "next/server";
import { getEditSession } from "@/lib/auth-guard";
import {
  COMPONENT_AGGREGATED_PERMISSION_ID,
  COMPONENT_COLUMNS_PERMISSION_ID,
  COMPONENT_DETAILS_PERMISSION_ID,
  componentProjectColumnIndex,
  componentHeaderPermissionId,
  componentExclusions,
  componentSheetFromSlug,
  isComponentProjectHeader,
  type ComponentAggregationConfig,
} from "@/lib/component-standard";
import { readComponentDetailPage, readComponentTable, saveComponentTable } from "@/lib/component-sheets";
import { loadRoadmapProjects } from "@/lib/roadmap-project-options";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { normalizeCardOrder } from "@/lib/component-card-order";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const sheet = componentSheetFromSlug(params.get("sheet") ?? "");
  if (!sheet) return NextResponse.json({ error: "不支持的 Component 页面" }, { status: 400 });

  try {
    const [detailsSession, aggregatedSession, columnsSession, legacyHeaderSession] = await Promise.all([
      getEditSession(COMPONENT_DETAILS_PERMISSION_ID),
      getEditSession(COMPONENT_AGGREGATED_PERMISSION_ID),
      getEditSession(COMPONENT_COLUMNS_PERMISSION_ID),
      getEditSession(componentHeaderPermissionId(sheet.slug)),
    ]);
    if (!detailsSession) {
      return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
    }
    if (![detailsSession, aggregatedSession, columnsSession, legacyHeaderSession].some((session) => session?.canAccess)) {
      return NextResponse.json({ error: "无 Component 访问权限" }, { status: 403 });
    }
    const offset = Number(params.get("offset") ?? 0);
    const filters = Object.fromEntries([...params].filter(([key])=>key.startsWith('col.')).map(([key,value])=>[key.slice(4),value]));
    if (!Number.isSafeInteger(offset) || offset < 0 || Object.entries(filters).some(([key,value])=>!/^\d{1,3}$/.test(key) || value.length>500)) {
      return NextResponse.json({error:"Invalid page or filter"},{status:400});
    }
    const data = params.get("view") === "details" ? await readComponentDetailPage(sheet.title,offset,filters) : await readComponentTable(sheet.title);
    return NextResponse.json({
      ...data,
      permissions: {
        canEditDetails: Boolean(detailsSession.canEdit || legacyHeaderSession?.canEdit),
        canConfigureAggregation: Boolean(aggregatedSession?.canEdit || legacyHeaderSession?.canEdit),
        canEditColumns: Boolean(columnsSession?.canEdit || legacyHeaderSession?.canEdit),
      },
    });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "读取 Component 表失败");
    console.error("[api/component] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

type SaveBody = {
  revision?: string;
  sheet?: string;
  cells?: Array<{ row?: number; column?: number; value?: string }>;
  rowsToAppend?: unknown;
  columnLayout?: Array<{ source?: number | null; header?: string }>;
  config?: ComponentAggregationConfig;
};

export async function PATCH(request: Request) {
  let body: SaveBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  const sheet = componentSheetFromSlug(body.sheet ?? "");
  if (!sheet) return NextResponse.json({ error: "不支持的 Component 页面" }, { status: 400 });

  const cells = (body.cells ?? []).map((cell) => ({
    row: Number(cell.row),
    column: Number(cell.column),
    value: String(cell.value ?? ""),
  }));
  const rowsToAppend = (Array.isArray(body.rowsToAppend) ? body.rowsToAppend : [])
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => row.map((value) => String(value ?? "")))
    .filter((row) => row.some((value) => value.trim()));
  const columnLayout = body.columnLayout?.map((column) => ({
    source: column.source === null ? null : Number(column.source),
    header: String(column.header ?? ""),
  }));
  const detailMetric = String(body.config?.detailMetric ?? "count");
  const categoryBy = Array.isArray(body.config?.categoryBy)
    ? [...new Set(body.config.categoryBy.map(String).map((value) => value.trim()).filter(Boolean))].slice(0, 3)
    : String(body.config?.categoryBy ?? "").trim() ? [String(body.config?.categoryBy).trim()] : [];
  const config = body.config ? {
    groupName: String(body.config.groupName ?? ""),
    groupBy: Array.isArray(body.config.groupBy) ? body.config.groupBy.map(String) : [],
    categoryBy,
    cardFields: Array.isArray(body.config.cardFields) ? body.config.cardFields.map(String) : [],
    detailGroupBy: Array.isArray(body.config.detailGroupBy) ? body.config.detailGroupBy.map(String) : [],
    detailMetric: (["count", "distinct", "average", "sum"].includes(detailMetric) ? detailMetric : "count") as ComponentAggregationConfig["detailMetric"],
    detailMetricField: String(body.config.detailMetricField ?? ""),
    cardOrder: body.config.cardOrder === undefined ? undefined : normalizeCardOrder(body.config.cardOrder),
    exclusions: body.config.exclusions === undefined ? undefined : componentExclusions(body.config.exclusions),
  } : undefined;
  if (config?.exclusions && JSON.stringify(config.exclusions).length > 45_000) {
    return NextResponse.json({ error: "The exclusion rules are too large to save." }, { status: 400 });
  }
  if (config?.cardOrder && JSON.stringify(config.cardOrder).length > 45_000) {
    return NextResponse.json({ error: "卡片排序设置过大，请减少分组后重试" }, { status: 400 });
  }
  const [detailsSession, aggregatedSession, columnsSession, legacyHeaderSession] = await Promise.all([
    getEditSession(COMPONENT_DETAILS_PERMISSION_ID),
    getEditSession(COMPONENT_AGGREGATED_PERMISSION_ID),
    getEditSession(COMPONENT_COLUMNS_PERMISSION_ID),
    getEditSession(componentHeaderPermissionId(sheet.slug)),
  ]);
  if (!detailsSession) {
    return NextResponse.json({ error: "未登录,请先登录" }, { status: 401 });
  }
  const canEditColumns = Boolean(columnsSession?.canEdit || legacyHeaderSession?.canEdit);
  const canConfigureAggregation = Boolean(aggregatedSession?.canEdit || legacyHeaderSession?.canEdit);
  const canEditDetails = Boolean(detailsSession.canEdit || legacyHeaderSession?.canEdit);
  let currentData: Awaited<ReturnType<typeof readComponentTable>> | undefined;
  if (cells.length > 0 || rowsToAppend.length > 0) {
    const current = await readComponentTable(sheet.title, rowsToAppend.length > 0);
    currentData = current;
    const hasExistingCellChanges = cells.some((cell) => cell.row < current.rows.length);
    const hasAddedRows = cells.some((cell) => cell.row >= current.rows.length);
    if (hasExistingCellChanges && !canEditDetails) {
      return NextResponse.json({ error: "当前账号没有 Component 数据编辑权限" }, { status: 403 });
    }
    if ((hasAddedRows || rowsToAppend.length > 0) && !canEditDetails) {
      return NextResponse.json({ error: "当前账号没有 Details 数据编辑权限" }, { status: 403 });
    }

    const finalHeaders = columnLayout?.map((column) => column.header) ?? current.headers;
    const projectColumn = componentProjectColumnIndex(finalHeaders);
    if (projectColumn >= 0) {
      const submittedProjects = [
        ...rowsToAppend.map((row) => row[projectColumn] ?? ""),
        ...cells.filter((cell) => cell.column === projectColumn).map((cell) => cell.value),
      ].map((value) => value.trim());
      if (submittedProjects.length > 0) {
        const roadmapProjects = new Set(await loadRoadmapProjects());
        const invalidProjects = [...new Set(submittedProjects.filter((project) => !roadmapProjects.has(project)))];
        if (invalidProjects.length > 0) {
          const names = invalidProjects.slice(0, 12).map((project) => project || "(blank)").join(", ");
          const suffix = invalidProjects.length > 12 ? `，另有 ${invalidProjects.length - 12} 个` : "";
          return NextResponse.json({ error: `项目名称错误，以下项目不在 Roadmap 中：${names}${suffix}` }, { status: 400 });
        }
      }
    }
  }
  if (columnLayout && !canEditColumns) {
    return NextResponse.json({ error: "当前账号没有 Details Columns 权限" }, { status: 403 });
  }
  if (columnLayout) {
    const current = currentData ?? await readComponentTable(sheet.title);
    currentData = current;
    const currentProjectColumn = componentProjectColumnIndex(current.headers);
    const projectColumns = columnLayout.filter((column) => isComponentProjectHeader(column.header));
    if (projectColumns.length > 1) {
      return NextResponse.json({ error: "Project 关键列只能保留一个" }, { status: 400 });
    }
    if (currentProjectColumn >= 0) {
      const currentProjectHeader = current.headers[currentProjectColumn];
      const protectedColumn = columnLayout.find((column) => column.source === currentProjectColumn);
      if (!protectedColumn || protectedColumn.header !== currentProjectHeader) {
        return NextResponse.json({ error: `${currentProjectHeader} 是项目关键列，不能修改表头或删除` }, { status: 400 });
      }
    }
  }
  if (config && !canConfigureAggregation) {
    return NextResponse.json({ error: "当前账号没有 Aggregated view 编辑权限" }, { status: 403 });
  }
  if (cells.length === 0 && rowsToAppend.length === 0 && !columnLayout && !config) {
    return NextResponse.json({ error: "没有需要保存的修改" }, { status: 400 });
  }

  try {
    await saveComponentTable(sheet.title, {
      revision: typeof body.revision === 'string' ? body.revision : undefined,
      cells,
      rowsToAppend,
      columnLayout,
      config,
    }, currentData);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/component] PATCH", error instanceof Error ? error.message : 'Save failed');
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "保存 Component 表失败" },
      { status: 502 },
    );
  }
}
