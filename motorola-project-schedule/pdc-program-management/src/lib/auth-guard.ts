import { auth } from "@/auth";
import { ACCESS_PAGES } from "@/lib/access-pages";
import {
  accessiblePageIds,
  getAccessProfile,
  isAdministrationOwner,
  permissionFor,
  type AccessRole,
} from "@/lib/access-approval";

export interface EditSession {
  email: string;
  role: AccessRole;
  canAccess: boolean;
  canEdit: boolean;
  accessiblePages: string[];
  grantedPermissions: Record<string, "view" | "edit">;
}

/**
 * 校验当前请求的登录态与编辑权限。
 * - 未登录:返回 null(canEdit=false)
 * - 已登录:审批通过(EDITOR_EMAILS 管理员 或 Access Requests 表 Approved)即可编辑
 *   (登录入口已拦截未审批用户,此处逻辑与登录一致)
 */
export async function getEditSession(page = "*"): Promise<EditSession | null> {
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return null;

  const profile = await getAccessProfile(email);
  const permission = page === "*" ? profile.permissions["*"] ?? null : permissionFor(profile, page);
  return {
    email,
    role: profile.role,
    canAccess: page === "*" ? profile.canSignIn : permission !== null,
    canEdit: permission === "edit",
    accessiblePages: accessiblePageIds(profile),
    grantedPermissions: Object.fromEntries(ACCESS_PAGES.flatMap(({ id }) => {
      const granted = permissionFor(profile, id);
      return granted ? [[id, granted]] : [];
    })),
  };
}

/** API 路由用:要求已登录且有编辑权限,否则返回 401/403 响应 */
export async function requireEditor(page = "*", allowProjectRename = false): Promise<
  | { ok: true; session: EditSession }
  | { ok: false; response: Response }
> {
  let session: EditSession | null;
  try { session = await getEditSession(page); }
  catch { return { ok: false, response: Response.json({ error: "权限服务暂时不可用，请稍后重试" }, { status: 503 }) }; }
  if (!session) {
    return {
      ok: false,
      response: Response.json({ error: "未登录,请先登录" }, { status: 401 }),
    };
  }
  if (!session.canEdit) {
    return {
      ok: false,
      response: Response.json(
        { error: `无编辑权限(${session.email})` },
        { status: 403 },
      ),
    };
  }
  if (!allowProjectRename && /^(roadmap|schedule(?:-|$)|resource-|prototype$|component|function-|toolbox-schedule-generate$)/.test(page)) {
    try {
      const { assertProjectWritesAvailable } = await import("@/lib/project-rename-store");
      await assertProjectWritesAvailable();
    } catch {
      return { ok: false, response: Response.json({ error: "项目同步未完成或暂时无法确认，请在 Roadmap 重试改名或稍后重试。" }, { status: 503 }) };
    }
  }
  return { ok: true, session };
}

export async function requireViewer(page: string): Promise<
  | { ok: true; session: EditSession }
  | { ok: false; response: Response }
> {
  let session: EditSession | null;
  try { session = await getEditSession(page); }
  catch { return { ok: false, response: Response.json({ error: "权限服务暂时不可用，请稍后重试" }, { status: 503 }) }; }
  if (!session) return { ok: false, response: Response.json({ error: "未登录,请先登录" }, { status: 401 }) };
  if (!session.canAccess) {
    return { ok: false, response: Response.json({ error: `无 ${page} 访问权限` }, { status: 403 }) };
  }
  return { ok: true, session };
}

export async function requireAdministrator(superOnly = false): Promise<
  | { ok: true; session: EditSession }
  | { ok: false; response: Response }
> {
  let session: EditSession | null;
  try { session = await getEditSession(); }
  catch { return { ok: false, response: Response.json({ error: "权限服务暂时不可用，请稍后重试" }, { status: 503 }) }; }
  if (!session) return { ok: false, response: Response.json({ error: "未登录,请先登录" }, { status: 401 }) };
  const allowed = superOnly ? session.role === "super_admin" : session.role === "admin" || session.role === "super_admin";
  if (!allowed) return { ok: false, response: Response.json({ error: "无管理权限" }, { status: 403 }) };
  return { ok: true, session };
}

/** Admin navigation is public; administration data is restricted to the code owner. */
export async function requireAdministrationOwner(): Promise<
  | { ok: true; session: EditSession }
  | { ok: false; response: Response }
> {
  let session: EditSession | null;
  try { session = await getEditSession(); }
  catch { return { ok: false, response: Response.json({ error: "权限服务暂时不可用，请稍后重试" }, { status: 503 }) }; }
  if (!session) return { ok: false, response: Response.json({ error: "Sign in required" }, { status: 401 }) };
  if (!isAdministrationOwner(session.email)) return { ok: false, response: Response.json({ error: "Owner access required" }, { status: 403 }) };
  return { ok: true, session };
}
