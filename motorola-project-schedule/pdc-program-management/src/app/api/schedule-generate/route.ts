import { requireViewer } from "@/lib/auth-guard";
import { runScheduleAction, SCHEDULE_ACTIONS, WRITE_ACTIONS, type ScheduleAction } from "@/lib/schedule-generate";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    if (!origin || new URL(origin).host !== host) return Response.json({ error: "请求来源无效" }, { status: 403 });
  } catch {
    return Response.json({ error: "请求来源无效" }, { status: 403 });
  }
  const access = await requireViewer("toolbox-schedule-generate");
  if (!access.ok) return access.response;
  let input;
  try { input = await request.json(); } catch { return Response.json({ error: "请求格式无效" }, { status: 400 }); }
  if (!input || !SCHEDULE_ACTIONS.includes(input.action) || !Array.isArray(input.args) || input.args.length > 6 || input.args.some((arg: unknown) => arg !== null && !["string", "number", "boolean"].includes(typeof arg))) return Response.json({ error: "操作或参数无效" }, { status: 400 });
  const action = input.action as ScheduleAction;
  if (WRITE_ACTIONS.has(action) && !access.session.canEdit) return Response.json({ error: "当前页面为只读权限" }, { status: 403 });
  try {
    const result = await runScheduleAction(action, input.args, access.session.email);
    return Response.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "操作失败，请检查项目权限、表格共享和数据配置后重试。" }, { status: 400 });
  }
}
