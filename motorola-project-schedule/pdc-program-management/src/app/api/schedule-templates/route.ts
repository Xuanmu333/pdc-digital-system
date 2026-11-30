import { requireViewer } from '@/lib/auth-guard';
import { runScheduleTemplates } from '@/lib/schedule-generate';
import { sheetsErrorResponse } from '@/lib/sheets-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const generator = await requireViewer('toolbox-schedule-generate');
  if (!generator.ok) return generator.response;
  const schedule = await requireViewer('schedule');
  if (!schedule.ok) return schedule.response;
  try {
    return Response.json(await runScheduleTemplates(generator.session.email), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const failure = sheetsErrorResponse(error, 'Unable to load schedule templates. Please retry.');
    return Response.json({ error: failure.error }, { status: failure.status });
  }
}
