import { getEditSession, requireViewer } from '@/lib/auth-guard';
import { runMainScheduleSave, runScheduleOverview } from '@/lib/schedule-generate';
import { loadRoadmapProjects } from '@/lib/roadmap-project-options';
import { readHardwareSchedule } from '@/lib/sheets';
import { mainSchedule, mergeHardwareMain, projectHardwareMain } from '@/lib/schedule-main';
import { sheetsErrorResponse } from '@/lib/sheets-error';

export const runtime = 'nodejs';
export async function GET(request: Request) {
  const access = await requireViewer('schedule');
  if (!access.ok) return access.response;
  const project = new URL(request.url).searchParams.get('project')?.trim();
  if (!project || project.length > 200) return Response.json({ error: 'Choose a project.' }, { status: 400 });
  try {
    const [stored, hardware] = await Promise.all([runScheduleOverview(project), readHardwareSchedule()]);
    if (!('plan' in stored)) throw new Error('Unable to load Main schedule.');
    const legacy = hardware[project] ?? {};
    const plan = stored.plan ?? mergeHardwareMain(project, legacy).plan;
    return Response.json({ schedule: mainSchedule(plan, stored.version), record: projectHardwareMain(legacy, plan) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, 'Unable to load this project’s Main schedule. Please retry.');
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
  const hw = await getEditSession('schedule-hw');
  if (!access.session.canEdit && !hw?.canEdit) return Response.json({ error: 'HW editing permission required.' }, { status: 403 });
  let body;
  try {
    const text = await request.text();
    if (text.length > 50_000) return Response.json({ error: 'Too many changes.' }, { status: 413 });
    body = JSON.parse(text);
  } catch { return Response.json({ error: 'Invalid schedule changes.' }, { status: 400 }); }
  if (typeof body?.project !== 'string' || !body.project.trim() || !Number.isInteger(body.version) || body.version < 0 || !Array.isArray(body.edits) || !body.edits.length || body.edits.length > 200 || body.edits.some((edit: unknown) => !edit || typeof edit !== 'object' || !('milestoneId' in edit) || typeof edit.milestoneId !== 'string' || !('basis' in edit) || !['POR', 'CWV'].includes(String(edit.basis)) || !('value' in edit) || !(edit.value === null || typeof edit.value === 'string'))) return Response.json({ error: 'Invalid schedule changes.' }, { status: 400 });
  try {
    if (body.version === 0 && !(await loadRoadmapProjects()).includes(body.project)) return Response.json({ error: 'Choose a Roadmap project.' }, { status: 400 });
    const result = await runMainScheduleSave(body.project, body.edits, body.version);
    return Response.json(result, { status: 'conflict' in result && result.conflict ? 409 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ error: 'Unable to save Main dates. Refresh and retry.' }, { status: 400 }); }
}
