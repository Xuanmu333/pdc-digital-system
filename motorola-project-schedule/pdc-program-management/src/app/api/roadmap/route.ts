import { NextResponse } from "next/server";
import {
  addRoadmapPrice,
  addRoadmapMonth,
  addRoadmapYear,
  deleteRoadmapMonth,
  deleteRoadmapYear,
  readOnepageFilterOptions,
  readOnepageProjectMeta,
  readRoadmap,
  setRoadmapCell,
} from "@/lib/sheets";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { ProjectNameError } from "@/lib/project-master";

export const dynamic = "force-dynamic";

/** GET /api/roadmap — 读取 Roadmap 全表 + 对照元数据 + Onepage 筛选选项与项目元数据 */
export async function GET() {
  const guard = await requireViewer("roadmap");
  if (!guard.ok) return guard.response;
  try {
    const [data, filterOptions, onepageProjects] = await Promise.all([
      readRoadmap(),
      // 筛选选项:Onepage 表 B/C 列;读取失败时省略,由客户端根据项目元数据生成
      readOnepageFilterOptions().catch(() => undefined),
      // 项目元数据(Design Team/Product Family):来自 Onepage,客户端用于筛选匹配
      readOnepageProjectMeta(true).catch(() => ({} as Awaited<ReturnType<typeof readOnepageProjectMeta>>)),
    ]);
    const projects = onepageProjects;
    // Prices are also the keys of the cell map. Replace both before serializing a viewer response.
    const pricesVisible = guard.session.canEdit;
    const rowKeys = data.prices.map((price, index) => pricesVisible ? price : `row-${index}`);
    return NextResponse.json(
      {
        months: data.months,
        prices: rowKeys,
        cells: pricesVisible ? data.cells : Object.fromEntries(data.prices.map((price, i) => [rowKeys[i], data.cells[price] ?? {}])),
        pricesVisible,
        projects,
        onepageProjects: projects,
        categoryMapping: filterOptions?.categoryMapping ?? {},
        ...(filterOptions ? { filterOptions } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    const failure = sheetsErrorResponse(err, "读取 Roadmap 失败");
    console.error("[api/roadmap] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

/** POST /api/roadmap — 写入/更新单元格;value 为空字符串即清除该格
 *  支持 action:
 *  - 默认: { price, month, value } 写单元格
 *  - { action: "addPrice", price } 新增 Price 行(降序插入)
 *  - { action: "addYear", year } 新增年份(自动生成 12 个月份列)
 */
export async function POST(req: Request) {
  const guard = await requireEditor("roadmap", true);
  if (!guard.ok) return guard.response;

  let body: {
    action?: string;
    price?: string;
    month?: string;
    value?: string;
    year?: string;
    oldName?: string;
    newName?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }

  if (body.action === "renameProject") {
    if (typeof body.oldName !== "string" || typeof body.newName !== "string") return NextResponse.json({ error: "Project names are required." }, { status: 400 });
    try {
      const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      if (!origin || new URL(origin).host !== host) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      const { renameProjectAcrossPdc } = await import("@/lib/project-rename-store");
      await renameProjectAcrossPdc(body.oldName, body.newName);
      return NextResponse.json({ ok: true });
    } catch (err) {
      if (err instanceof ProjectNameError) return NextResponse.json({ error: err.message }, { status: 409 });
      const failure = sheetsErrorResponse(err, "Project rename was not completed. Retry the same name to resume.");
      return NextResponse.json({ error: failure.error }, { status: failure.status });
    }
  }

  try {
    const { assertProjectWritesAvailable } = await import("@/lib/project-rename-store");
    await assertProjectWritesAvailable();
  } catch {
    return NextResponse.json({ error: "项目同步未完成，请先重试原来的项目改名。" }, { status: 503 });
  }

  // 新增 Price 行
  if (body.action === "addPrice") {
    const price = body.price?.trim();
    if (!price) {
      return NextResponse.json({ error: "缺少 price" }, { status: 400 });
    }
    try {
      await addRoadmapPrice(price);
      return NextResponse.json({ ok: true });
    } catch (err) {
      console.error("[api/roadmap] POST addPrice", err);
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "添加失败" },
        { status: 502 },
      );
    }
  }

  // 新增年份(自动生成 12 个月份列)
  if (body.action === "addYear") {
    const year = body.year?.trim();
    if (!year) {
      return NextResponse.json({ error: "缺少 year" }, { status: 400 });
    }
    try {
      await addRoadmapYear(year);
      return NextResponse.json({ ok: true });
    } catch (err) {
      console.error("[api/roadmap] POST addYear", err);
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "添加失败" },
        { status: 502 },
      );
    }
  }

  if (body.action === "addMonth" || body.action === "deleteMonth") {
    const month = body.month?.trim();
    if (!month) return NextResponse.json({ error: "缺少 month" }, { status: 400 });
    try {
      if (body.action === "addMonth") await addRoadmapMonth(month);
      else await deleteRoadmapMonth(month);
      return NextResponse.json({ ok: true });
    } catch (err) {
      console.error(`[api/roadmap] POST ${body.action}`, err);
      return NextResponse.json({ error: err instanceof Error ? err.message : "月份操作失败" }, { status: 502 });
    }
  }

  if (body.action === "deleteYear") {
    const year = body.year?.trim();
    if (!year) return NextResponse.json({ error: "缺少 year" }, { status: 400 });
    try {
      await deleteRoadmapYear(year);
      return NextResponse.json({ ok: true });
    } catch (err) {
      console.error("[api/roadmap] POST deleteYear", err);
      return NextResponse.json({ error: err instanceof Error ? err.message : "删除年份失败" }, { status: 502 });
    }
  }

  const { price, month, value } = body;
  if (!price?.trim() || !month?.trim()) {
    return NextResponse.json(
      { error: "缺少 price 或 month" },
      { status: 400 },
    );
  }

  try {
    await setRoadmapCell(price.trim(), month.trim(), (value ?? "").trim());
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/roadmap] POST", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "写入失败" },
      { status: 502 },
    );
  }
}

/** DELETE /api/roadmap?price=&month= — 删除单元格数据(清空 Sheets 对应格) */
export async function DELETE(req: Request) {
  const guard = await requireEditor("roadmap");
  if (!guard.ok) return guard.response;

  const url = new URL(req.url);
  const price = url.searchParams.get("price")?.trim();
  const month = url.searchParams.get("month")?.trim();
  if (!price || !month) {
    return NextResponse.json(
      { error: "缺少 price 或 month" },
      { status: 400 },
    );
  }

  try {
    await setRoadmapCell(price, month, "");
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/roadmap] DELETE", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "删除失败" },
      { status: 502 },
    );
  }
}
