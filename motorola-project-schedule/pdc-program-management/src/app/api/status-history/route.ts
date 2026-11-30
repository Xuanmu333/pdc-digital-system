import { getEditSession, requireViewer } from '@/lib/auth-guard';
import {readHeatmapTemplates} from "@/lib/heatmap-standard-store";
import {resolveHeatmap,heatmapScope,type MapName} from "@/lib/heatmap-standards";
import {parseHeatmapConfig} from "@/lib/schedule-dashboard";
import { readDashboardProject, readOnepageProjectMeta, readProjectStatusVersions, saveStatusVersion, saveStatusVersions } from '@/lib/sheets';
import { swHeatmapProfile } from '@/lib/schedule-product-category';
import { duplicateHeatmapModule, SCHEDULE_TABLES, type StatusHistorySheet } from '@/lib/schedule-dashboard';
import { sheetsErrorResponse } from '@/lib/sheets-error';
import { currentStatusWeek, isStatusWeek } from '@/lib/status-week';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sheets = new Set<StatusHistorySheet>(['HW Heatmap', 'SW Heatmap', 'Camera Heatmap', 'HW Issues', 'SW Issues', 'Camera Issues']);
const validSheet = (value: unknown): value is StatusHistorySheet => typeof value === 'string' && sheets.has(value as StatusHistorySheet);
const projectName = (value: unknown) => typeof value === 'string' && value.trim().length <= 200 ? value.trim() : '';

export async function GET(request: Request) {
  const access = await requireViewer('schedule');
  if (!access.ok) return access.response;
  const url = new URL(request.url), project = projectName(url.searchParams.get('project'));
  if (!project) return Response.json({ error: 'Choose a project.' }, { status: 400 });
  try {
    const [versions, tables] = await Promise.all([readProjectStatusVersions(project),
      url.searchParams.get('baseline') === '1' ? readDashboardProject(project) : undefined]);
    return Response.json({ versions, tables }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, 'Unable to load weekly status versions. Please retry.');
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}

export async function POST(request: Request) {
  let body: { sheet?: unknown; project?: unknown; week?: unknown; record?: unknown; records?: unknown };
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request.' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Invalid request.' }, { status: 400 });
  const project = projectName(body.project), week = body.week, batch = 'records' in body;
  const entries = batch ? body.records : [{ sheet: body.sheet, record: body.record }];
  if (!project || typeof week !== 'string' || !isStatusWeek(week) || week > currentStatusWeek() || !Array.isArray(entries) || !entries.length || entries.length > 2) {
    return Response.json({ error: 'Choose a valid project, section, and Monday-to-Sunday week.' }, { status: 400 });
  }
  const records: { sheet: StatusHistorySheet; record: Record<string, string> }[] = [];
  for (const entry of entries) {
    if (!entry || !validSheet(entry.sheet) || !entry.record || typeof entry.record !== 'object' || Array.isArray(entry.record)) return Response.json({ error: 'Invalid weekly section.' }, { status: 400 });
    const sheet: StatusHistorySheet = entry.sheet;
    const record = entry.record as Record<string, unknown>, allowed = new Set<string>(SCHEDULE_TABLES[sheet].filter(field => field !== 'Project'));
    if (Object.entries(record).some(([field, value]) => !allowed.has(field) || typeof value !== 'string')) {
      return Response.json({ error: 'Weekly status contains an invalid field.' }, { status: 400 });
    }
    records.push({ sheet, record: record as Record<string, string> });
  }
  if (new Set(records.map(entry => entry.sheet)).size !== records.length || new Set(records.map(entry => entry.sheet.split(' ')[0])).size !== 1) return Response.json({ error: 'Save sections from one status only.' }, { status: 400 });
  const sheet = records[0].sheet;
  const scope = sheet.startsWith('HW ') ? 'schedule-hw' : sheet.startsWith('SW ') ? 'schedule-sw' : 'schedule-camera';
  const [parent, scoped] = await Promise.all([getEditSession('schedule'), getEditSession(scope)]);
  if (!parent) return Response.json({ error: 'Sign in required.' }, { status: 401 });
  if (!parent.canEdit && !scoped?.canEdit) return Response.json({ error: 'No edit permission for this status.' }, { status: 403 });
  try {
    for(const entry of records.filter(r=>r.sheet.endsWith("Heatmap"))) {
      const [metadata,templates]=await Promise.all([readOnepageProjectMeta(),readHeatmapTemplates()]);
      const meta=metadata[project];
      const profile=swHeatmapProfile(meta?.familyKey??meta?.productFamily);
      const modules=resolveHeatmap(templates,heatmapScope(meta?.familyKey,meta?.productCategory),entry.sheet as MapName,entry.record,parseHeatmapConfig(entry.record["Options Config"]??"")).modules;
      const duplicate=duplicateHeatmapModule(entry.sheet,entry.record,profile,modules);
      if(duplicate)return Response.json({error:`“${duplicate}” already exists in this Heatmap.`},{status:400});
    }
    if (batch) return Response.json({ records: await saveStatusVersions(project, week, records) });
    const saved = await saveStatusVersion(project, sheet, week, records[0].record);
    return Response.json({ record: saved });
  } catch (error) {
    const failure = sheetsErrorResponse(error, 'Unable to save this weekly status version. Please retry.');
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}
