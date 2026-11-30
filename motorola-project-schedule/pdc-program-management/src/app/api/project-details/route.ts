import { NextResponse } from "next/server";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import {
  readProjectDetails,
  writeProjectDetails,
} from "@/lib/sheets";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import { invalidateProjectScheduleContext } from "@/lib/project-schedule-service";

export const dynamic = "force-dynamic";

/** GET /api/project-details?project=X — 读 Onepage 表项目详情 */
export async function GET(req: Request) {
  const guard = await requireViewer("roadmap");
  if (!guard.ok) return guard.response;
  try {
    const url = new URL(req.url);
    const project = url.searchParams.get("project")?.trim() ?? "";
    if (!project) {
      return NextResponse.json({ error: "缺少 project 参数" }, { status: 400 });
    }
    const fields = await readProjectDetails(project);
    return NextResponse.json({ project, fields });
  } catch (err) {
    const failure = sheetsErrorResponse(err, "读取项目详情失败");
    console.error("[api/project-details] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

/** POST /api/project-details — 写入/更新 Onepage 表项目详情
 *  body: { project: string, fields: Record<string, string> }
 */
export async function POST(req: Request) {
  const guard = await requireEditor("roadmap");
  if (!guard.ok) return guard.response;

  let body: { project?: string; fields?: Record<string, string> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  const project = body.project?.trim() ?? "";
  const fields = body.fields ?? {};
  if (!project) {
    return NextResponse.json({ error: "缺少 project" }, { status: 400 });
  }
  try {
    await writeProjectDetails(project, fields);
    invalidateProjectScheduleContext();
    return NextResponse.json({ ok: true, project });
  } catch (err) {
    console.error("[api/project-details] POST", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存失败" },
      { status: 502 },
    );
  }
}
