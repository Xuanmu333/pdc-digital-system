import { getEditSession, requireViewer } from "@/lib/auth-guard";
import { loadRoadmapProjects } from "@/lib/roadmap-project-options";
import { loadProjectSchedule, saveProjectSchedule, ProjectScheduleValidationError } from "@/lib/project-schedule-service";
import { sheetsErrorResponse } from "@/lib/sheets-error";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const guard = await requireViewer("schedule");
  if (!guard.ok) { const databaseGuard = await requireViewer("schedule-all"); if (!databaseGuard.ok) return guard.response; }
  const project = new URL(request.url).searchParams.get("project")?.trim();
  if (!project || project.length > 200) return Response.json({ error: "Choose a project." }, { status: 400 });
  try { return Response.json(await loadProjectSchedule(project), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { const failure = sheetsErrorResponse(error, "Unable to load project schedule."); return Response.json({ error: failure.error }, { status: failure.status }); }
}
export async function POST(request: Request) {
  const guard = await requireViewer("schedule"); if (!guard.ok) return guard.response;
  try {
    const origin = request.headers.get("origin"), host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (!origin || new URL(origin).host !== host) return Response.json({ error: "Invalid request origin." }, { status: 403 });
    const raw = await request.text(); if (raw.length > 500_000) return Response.json({ error: "Schedule is too large." }, { status: 413 });
    const body = JSON.parse(raw);
    if (typeof body.project !== "string" || !body.project.trim() || body.project.length > 200 || !Number.isInteger(body.version) || body.version < 0 || !Number.isInteger(body.libraryVersion) || !["Main", "SW", "Camera"].includes(body.changes?.domain)) return Response.json({ error: "Invalid schedule changes." }, { status: 400 });
    const scope = body.changes.domain === "Main" ? "hw" : body.changes.domain.toLowerCase();
    const editor = await getEditSession(`schedule-${scope}` as "schedule-hw" | "schedule-sw" | "schedule-camera");
    if (!guard.session.canEdit && !editor?.canEdit) return Response.json({ error: "Schedule editing permission required." }, { status: 403 });
    if (body.version === 0 && !(await loadRoadmapProjects()).includes(body.project)) return Response.json({ error: "Choose a Roadmap project." }, { status: 400 });
    const result = await saveProjectSchedule(body.project, body.version, body.libraryVersion, body.changes);
    return Response.json(result, { status: "conflict" in result && result.conflict ? 409 : 200 });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "Invalid schedule request." }, { status: 400 });
    if (error instanceof ProjectScheduleValidationError) return Response.json({ error: error.message }, { status: 400 });
    const failure = sheetsErrorResponse(error, "Unable to save schedule."); return Response.json({ error: failure.error }, { status: failure.status });
  }
}
