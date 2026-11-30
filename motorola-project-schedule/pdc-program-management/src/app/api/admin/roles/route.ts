import { NextResponse } from "next/server";
import { setAdministrator } from "@/lib/access-approval";
import { requireAdministrationOwner } from "@/lib/auth-guard";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  let body: { email?: string; enabled?: boolean };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  const email = body.email?.trim().toLowerCase() ?? "";
  if (!EMAIL_RE.test(email) || typeof body.enabled !== "boolean") {
    return NextResponse.json({ error: "管理员参数无效" }, { status: 400 });
  }
  try {
    await setAdministrator(email, body.enabled, guard.session.email);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/roles] POST", error);
    return NextResponse.json({ error: "管理员设置失败" }, { status: 502 });
  }
}
