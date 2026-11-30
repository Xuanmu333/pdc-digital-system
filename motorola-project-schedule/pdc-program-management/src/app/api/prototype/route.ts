import { NextResponse } from "next/server";
import { requireAdministrator, requireViewer } from "@/lib/auth-guard";
import { normalizePrototypeConfig } from "@/lib/prototype-model";
import { readPrototypeOverview, savePrototypeConfig } from "@/lib/prototype-sheets";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireViewer("prototype");
  if (!access.ok) return access.response;
  try {
    const overview = await readPrototypeOverview();
    return NextResponse.json({ ...overview, permissions: { canEdit: access.session.role === "admin" || access.session.role === "super_admin" } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "Unable to load Prototype data");
    console.error("[api/prototype] GET", failure.error);
    return NextResponse.json({ error: failure.error }, { status: failure.status });
  }
}

export async function PATCH(request: Request) {
  const access = await requireAdministrator();
  if (!access.ok) return access.response;
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || !body.config || typeof body.config !== "object") {
      return NextResponse.json({ error: "Invalid Prototype settings" }, { status: 400 });
    }
    const overview = await readPrototypeOverview();
    const config = normalizePrototypeConfig(overview, body.config);
    await savePrototypeConfig(config);
    return NextResponse.json({ config });
  } catch (error) {
    console.error("[api/prototype] PATCH", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save Prototype settings" }, { status: 502 });
  }
}
