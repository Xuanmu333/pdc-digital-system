import { requireEditor, requireViewer } from '@/lib/auth-guard';
import { runScheduleOverview } from '@/lib/schedule-generate';
import { overviewPlan } from '@/lib/schedule-overview';
import { loadRoadmapProjects } from '@/lib/roadmap-project-options';
import { sheetsErrorResponse } from '@/lib/sheets-error';
import { loadProjectSchedule, saveProjectSchedule, ProjectScheduleValidationError } from '@/lib/project-schedule-service';
import { ScheduleStorageSchemaError } from '@/lib/schedule-template-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function projectName(value: unknown) {
  return typeof value === 'string' && value.trim().length <= 200 ? value.trim() : '';
}

export async function GET(request: Request) {
  const access = await requireViewer('schedule');
  if (!access.ok) return access.response;
  const url = new URL(request.url), generator = url.searchParams.get('context') === 'generator';
  const scope = generator ? await requireViewer('toolbox-schedule-generate') : access;
  if (!scope.ok) return scope.response;
  const project = projectName(url.searchParams.get('project'));
  if (!project) return Response.json({ error: 'Choose a project.' }, { status: 400 });
  try {
    const result = await loadProjectSchedule(project);
    return Response.json({ ...result, canEdit: scope.session.canEdit }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, 'Unable to load the saved schedule. Please retry.');
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get('origin'), host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
    if (!origin || new URL(origin).host !== host) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  } catch { return Response.json({ error: 'Invalid request origin.' }, { status: 403 }); }
  const access = await requireViewer('schedule');
  if (!access.ok) return access.response;
  const generator = new URL(request.url).searchParams.get('context') === 'generator';
  const editor = await requireEditor(generator ? 'toolbox-schedule-generate' : 'schedule');
  if (!editor.ok) return editor.response;
  let body;
  try {
    const text = await request.text();
    if (text.length > 500_000) return Response.json({ error: 'Schedule is too large.' }, { status: 413 });
    body = JSON.parse(text);
  } catch { return Response.json({ error: 'Invalid schedule.' }, { status: 400 }); }
  const project = projectName(body?.project), version = body?.version;
  if (!project || !Number.isInteger(version) || version < 0 || !Number.isInteger(body.libraryVersion) || body.libraryVersion < 0) return Response.json({ error: 'Invalid project or version. Reload before saving.' }, { status: 400 });
  if (body.templateProject !== undefined && !projectName(body.templateProject)) return Response.json({ error: 'Invalid template project.' }, { status: 400 });
  let json;
  try { json = overviewPlan(project, body.plan); }
  catch { return Response.json({ error: 'Invalid schedule or project mismatch.' }, { status: 400 }); }
  try {
    const existing = await runScheduleOverview(project);
    if (!('version' in existing) || (existing.version === 0 && !(await loadRoadmapProjects()).includes(project))) return Response.json({ error: 'Choose a Roadmap project.' }, { status: 400 });
    const result = await saveProjectSchedule(project, version, body.libraryVersion, JSON.parse(json));
    return Response.json(result, { status: 'conflict' in result && result.conflict ? 409 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof ProjectScheduleValidationError) return Response.json({ error: error.message }, { status: 400 });
    if (error instanceof ScheduleStorageSchemaError) return Response.json({ error: 'The schedule storage has conflicting or unsupported columns. Nothing was saved. Contact the administrator to review the table headers.' }, { status: 422 });
    const failure = sheetsErrorResponse(error, 'Unable to save the schedule. Please retry.');
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}
