import { readPlan, serializePlan } from './schedule-generator-model';

type Stored = { project_id: string; project_version: number; gantt_json: string };
type Service = { getProjectList: () => { project_id: string; project_version: number }[]; loadGanttProject: (id: string, owner: string) => Stored; saveGanttProject: (id: string, name: string, json: string, owner: string, version: number, force: boolean) => { ok: boolean; project_version: number; conflict?: boolean } };

export function overviewPlan(project: string, input: unknown) {
  const plan = readPlan(input);
  if (plan.settings.roadmapProject !== project) throw new Error('The schedule belongs to a different project.');
  return serializePlan(plan);
}

/** Reuses the existing chunked storage and version protocol in an isolated sheet. */
export function executeOverview(service: Service, project: string, json?: string, baseVersion = 0) {
  const id = `schedule-overview:${project}`;
  const existing = service.getProjectList().find(item => item.project_id === id);
  if (json === undefined) {
    if (!existing) return { plan: null, version: 0 };
    const stored = service.loadGanttProject(id, "");
    return { plan: readPlan(JSON.parse(stored.gantt_json)), version: stored.project_version };
  }
  const version = existing?.project_version ?? 0;
  if (version !== baseVersion) return { ok: false, conflict: true, version };
  const result = service.saveGanttProject(id, project, json, '', baseVersion, false);
  return { ok: result.ok, conflict: result.conflict, version: result.project_version };
}
