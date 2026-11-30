import { requireAdministrationOwner } from "@/lib/auth-guard";
import { ApprovalConflict, setPackageVisibility, savePermissionPackage, listPermissionPackages } from "@/lib/access-approval";
import { validPackageScopes } from "@/lib/approval-packages";

export async function GET() {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  try { return Response.json({ packages: await listPermissionPackages() }, { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "Unable to read permission packages." }, { status: 502 }); }
}

export async function POST(req: Request) {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  const body = await req.json().catch(() => null);
  try {
    if ((body?.action === "create" || (body?.action === "update" && typeof body.id === "string" && body.id)) &&
      typeof body.name === "string" && body.name.trim() && body.name.trim().length <= 80 && validPackageScopes(body.scopes) &&
      (typeof body.published === "boolean" || body.published === undefined))
      return Response.json({ package: await savePermissionPackage(body.name.trim(), body.scopes, body.published, body.action === "update" ? body.id : undefined) });
    return Response.json({ error: "Choose valid pages and permissions, and a package name." }, { status: 400 });
  } catch (error) {
    if (error instanceof ApprovalConflict) return Response.json({ error: error.message }, { status: 409 });
    return Response.json({ error: "Unable to save. Check the current state before retrying." }, { status: 502 });
  }
}

export async function PATCH(req: Request) {
  const guard = await requireAdministrationOwner();
  if (!guard.ok) return guard.response;
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !body.id || typeof body.published !== "boolean")
    return Response.json({ error: "Choose a package and visibility." }, { status: 400 });
  try {
    await setPackageVisibility(body.id, body.published);
    return Response.json({ published: body.published });
  } catch (error) {
    if (error instanceof ApprovalConflict) return Response.json({ error: error.message }, { status: 409 });
    return Response.json({ error: "Unable to change package visibility." }, { status: 502 });
  }
}
