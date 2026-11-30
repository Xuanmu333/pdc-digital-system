import { NextResponse } from "next/server";
import { ApprovalConflict, approveSelected, listAccessRequests, reviewAccessRequest, updateAccessRequestScope } from "@/lib/access-approval";
import { requireAdministrationOwner } from "@/lib/auth-guard";
import { isAccessPageId, availablePermissions, type AccessPermission } from "@/lib/access-pages";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  try {
    const requests = await listAccessRequests();
    return NextResponse.json({ requests: requests.slice().reverse(), role: guard.session.role });
  } catch (error) {
    console.error("[api/admin/access-requests] GET", error);
    return NextResponse.json({
      requests: [],
      role: guard.session.role,
      warning: "无法读取审批数据",
    });
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  let body: { row?: number; action?: string; page?: string; permission?: string; keys?: string[] };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "请求体无效" }, { status: 400 });
  }
  if (body?.action === "approveSelected") {
    const keys = body.keys;
    if (!Array.isArray(keys) || !keys.length || keys.length > 5000 || !keys.every(k => typeof k === "string") || new Set(keys).size !== keys.length)
      return NextResponse.json({ error: "Invalid selection (select up to 5,000 requests)." }, { status: 400 });
    try {
      await approveSelected(keys, guard.session.email, guard.session.role);
      return NextResponse.json({ ok: true, count: keys.length });
    } catch (error) {
      if (error instanceof ApprovalConflict) return NextResponse.json({ error: error.message }, { status: 409 });
      return NextResponse.json({ error: "Unable to save approvals. Refresh before retrying." }, { status: 502 });
    }
  }
  if (!Number.isInteger(body.row) || (body.row ?? 0) < 2 || !["approve", "deny", "update"].includes(body.action ?? "")) {
    return NextResponse.json({ error: "审批参数无效" }, { status: 400 });
  }
  if (body.action === "update" && (
    !isAccessPageId(body.page ?? "") ||
    (body.permission !== "view" && body.permission !== "edit") ||
    (!availablePermissions(body.page ?? "").includes(body.permission as AccessPermission))
  )) {
    return NextResponse.json({ error: "页面或权限无效" }, { status: 400 });
  }
  try {
    const target = (await listAccessRequests()).find((item) => item.row === body.row);
    if (!target) return NextResponse.json({ error: "申请不存在" }, { status: 404 });
    if (body.action === "approve" && target.page === "function-tpm" && target.permission !== "edit") return NextResponse.json({error:"Please select Edit before approving TPM Workspace access."},{status:400});
    if (target.role === "admin" && guard.session.role !== "super_admin") {
      return NextResponse.json({ error: "只有超级管理员可以审批管理员角色" }, { status: 403 });
    }
    if (body.action === "update") {
      await updateAccessRequestScope(
        body.row!,
        body.page!,
        body.permission as AccessPermission,
        guard.session.email,
      );
    } else {
      await reviewAccessRequest(body.row!, body.action === "approve" ? "Approved" : "Denied", guard.session.email);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[api/admin/access-requests] PATCH", error);
    return NextResponse.json({ error: "审批保存失败" }, { status: 502 });
  }
}
