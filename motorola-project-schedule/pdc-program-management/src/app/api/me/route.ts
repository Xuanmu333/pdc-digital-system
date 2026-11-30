import { NextResponse } from "next/server";
import { getEditSession } from "@/lib/auth-guard";
import { isAdministrationOwner } from "@/lib/access-approval";
import { isAccessPageId } from "@/lib/access-pages";

export const dynamic = "force-dynamic";

/** GET /api/me — 当前登录状态与编辑权限(UI 控制用;真正校验在写接口) */
export async function GET(request: Request) {
  const requested = new URL(request.url).searchParams.get("page") ?? "*";
  const page = requested === "resource" || isAccessPageId(requested) ? requested : "*";
  try {
    const s = await getEditSession(page);
    return NextResponse.json({
      email: s?.email ?? null,
      role: s?.role ?? "user",
      canAdmin: isAdministrationOwner(s?.email),
      canAccess: s?.canAccess ?? false,
      canEdit: s?.canEdit ?? false,
      accessiblePages: s?.accessiblePages ?? [],
      grantedPermissions: s?.grantedPermissions ?? {},
    });
  } catch {
    return NextResponse.json({ error: "Permission service temporarily unavailable" }, { status: 503 });
  }
}
