import { NextResponse } from "next/server";
import { listAccessPageSettings, updateAccessPageVisibility } from "@/lib/access-page-settings";
import { requireAdministrationOwner } from "@/lib/auth-guard";
import { ACCESS_PAGES } from "@/lib/access-pages";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  try {
    return NextResponse.json({ pages: await listAccessPageSettings() });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "无法读取权限清单设置");
    console.error("[api/admin/access-pages] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  let body: { page?: string; visible?: boolean };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  if (!ACCESS_PAGES.some((page) => page.id === body.page) || typeof body.visible !== "boolean") {
    return NextResponse.json({ error: "页面或展示状态无效" }, { status: 400 });
  }
  try {
    await updateAccessPageVisibility(body.page!, body.visible);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/access-pages] PATCH", error);
    return NextResponse.json({ error: "权限清单设置保存失败" }, { status: 502 });
  }
}
