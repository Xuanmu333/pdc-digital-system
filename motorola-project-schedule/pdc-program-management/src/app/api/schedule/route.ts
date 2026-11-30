import { NextResponse } from "next/server";
import { readSchedule, setScheduleCell } from "@/lib/sheets";
import { requireEditor, requireViewer } from "@/lib/auth-guard";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

/** GET /api/schedule?project=X — 读取项目 Schedule;未录入返回 phases+空 rows */
export async function GET(req: Request) {
  const guard = await requireViewer("schedule");
  if (!guard.ok) return guard.response;
  const url = new URL(req.url);
  const project = url.searchParams.get("project")?.trim();
  if (!project) {
    return NextResponse.json({ error: "缺少 project 参数" }, { status: 400 });
  }
  try {
    const data = await readSchedule(project);
    return NextResponse.json(data);
  } catch (err) {
    const failure = sheetsErrorResponse(err, "读取 Schedule 失败");
    console.error("[api/schedule] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

/** POST /api/schedule — 写入 {project, dimension: POR|CWV, phase, value};value 空即清除 */
export async function POST(req: Request) {
  const guard = await requireEditor("schedule");
  if (!guard.ok) return guard.response;

  let body: {
    project?: string;
    dimension?: "POR" | "CWV";
    phase?: string;
    value?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  const { project, dimension, phase, value } = body;
  if (!project?.trim() || !dimension || !phase?.trim()) {
    return NextResponse.json(
      { error: "缺少 project / dimension / phase" },
      { status: 400 },
    );
  }
  if (dimension !== "POR" && dimension !== "CWV") {
    return NextResponse.json({ error: "dimension 仅支持 POR/CWV" }, { status: 400 });
  }

  try {
    await setScheduleCell(
      project.trim(),
      dimension,
      phase.trim(),
      (value ?? "").trim(),
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/schedule] POST", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "写入失败" },
      { status: 502 },
    );
  }
}
