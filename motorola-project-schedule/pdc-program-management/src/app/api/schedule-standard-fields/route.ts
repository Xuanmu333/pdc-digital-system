import { requireAdministrator, requireViewer } from "@/lib/auth-guard";
import { sheetsErrorResponse } from "@/lib/sheets-error";
import { readStandardMilestoneLibrary, saveStandardMilestoneLibrary, StandardLibraryConflict } from "@/lib/standard-milestone-library-store";
import { validateStandardFields } from "@/lib/standard-milestone-library";
import { validOverviewPhase } from "@/lib/project-overview-phase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireViewer("toolbox-schedule-generate");
  if (!access.ok) return access.response;
  try {
    return Response.json({ ...await readStandardMilestoneLibrary(), canEdit: access.session.role === "super_admin" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, "Unable to load standard fields. Please retry.");
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try { if (!origin || new URL(origin).host !== host) return Response.json({ error: "Invalid request origin." }, { status: 403 }); }
  catch { return Response.json({ error: "Invalid request origin." }, { status: 403 }); }
  const viewer = await requireViewer("toolbox-schedule-generate");
  if (!viewer.ok) return viewer.response;
  const editor = await requireAdministrator(true);
  if (!editor.ok) return editor.response;
  let input: { fields?: unknown; version?: unknown; identities?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > 100_000) return Response.json({ error: "Field library is too large." }, { status: 413 });
    input = JSON.parse(raw);
  } catch { return Response.json({ error: "Invalid field library." }, { status: 400 }); }
  if (!Number.isInteger(input?.version) || Number(input.version) < 0) return Response.json({ error: "Invalid library version." }, { status: 400 });
  let fields;
  try {
    fields = validateStandardFields(input.fields);
    if (input.identities && typeof input.identities === "object") for (const [category, entries] of Object.entries(input.identities)) {
      if (Array.isArray(entries) && entries.some(entry => entry?.overviewPhase !== undefined && (category !== "Main" || !validOverviewPhase(entry.overviewPhase)))) throw new Error("Invalid Overview phase mapping.");
    }
  }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : "Invalid standard fields." }, { status: 400 }); }
  try {
    return Response.json(await saveStandardMilestoneLibrary(fields, Number(input.version), input.identities), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof StandardLibraryConflict) return Response.json({ error: error.message }, { status: 409 });
    const failure = sheetsErrorResponse(error, "Unable to save standard fields. Please retry.");
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}
