import { allMilestones, copyPlan, dateOffset, day, findMilestone, isMainTimeline, movePoint, offsetDate, readPlan, sameId, scheduleChartPlan, shiftScheduleStart, type Id, type Plan } from './schedule-generator-model';

export type ScheduleTemplate = { kind: 'project'; project: string; version: number } | { kind: 'legacy'; id: string; name: string; version: number };
export type TemplateRecord = { project_id: string; project_name: string; project_version: number };
export type TemplateDateBasis = 'POR' | 'CWV' | 'POR/CWV';
export const templateKey = (source: ScheduleTemplate) => source.kind === 'project' ? JSON.stringify(['project', source.project]) : JSON.stringify(['legacy', source.id]);
export const templateName = (source: ScheduleTemplate) => source.kind === 'project' ? source.project : source.name;

/** Project templates reference the saved overview; there is no second template copy. */
export function scheduleTemplateCatalog(legacy: TemplateRecord[], published: TemplateRecord[]): ScheduleTemplate[] {
  const projects = published.filter(row => row.project_id.startsWith('schedule-overview:')).map(row => ({ kind: 'project' as const, project: row.project_id.slice('schedule-overview:'.length), version: row.project_version }));
  const projectNames = new Set(projects.map(row => row.project));
  return [...projects, ...legacy.filter(row => !projectNames.has(row.project_name)).map(row => ({ kind: 'legacy' as const, id: row.project_id, name: row.project_name, version: row.project_version }))]
    .sort((a, b) => templateName(a).localeCompare(templateName(b)) || templateKey(a).localeCompare(templateKey(b)));
}

/** Work on a detached draft, including when the source and destination match. */
export function templateDraft(input: unknown, project: string, _templateProject?: string, basis: TemplateDateBasis = 'POR') {
  const draft = readPlan(input);
  draft.settings.roadmapProject = project;
  for (const point of allMilestones(draft)) {
    point.date = basis === 'CWV' ? point.cwvDate ?? null : point.date;
    if (basis !== 'POR/CWV') point.cwvDate = null;
  }
  if (!allMilestones(draft).some(point => point.date || basis === 'POR/CWV' && point.cwvDate)) throw new Error(`This template has no ${basis} dates. Choose another date basis or template.`);
  draft.generator.connections = draft.generator.connections.filter(edge => {
    const source = findMilestone(draft, edge.source), target = findMilestone(draft, edge.target);
    if (basis === 'CWV' && (!source?.date || !target?.date)) return false;
    if (source?.date && target?.date) edge.offset = dateOffset(source.date, target.date, draft.holidays);
    return true;
  });
  const anchor = templateAnchor(draft) ?? allMilestones(draft).find(point => point.date || point.cwvDate);
  draft.settings.startDate = anchor?.date ?? anchor?.cwvDate;
  return draft;
}

/** A self-template updates the selected date basis without erasing the other one. */
export function selfTemplateSavePlan(draft: Plan, source: Plan, basis: TemplateDateBasis): Plan {
  const next = copyPlan(draft);
  for (const point of allMilestones(next)) {
    const original = findMilestone(source, point.id);
    if (basis === 'POR') point.cwvDate = original?.cwvDate ?? null;
    else if (basis === 'CWV') { point.cwvDate = point.date; point.date = original?.date ?? null; }
  }
  if (basis === 'CWV') for (const edge of source.generator.connections) {
    const a = findMilestone(source, edge.source), b = findMilestone(source, edge.target);
    if ((!a?.cwvDate || !b?.cwvDate) && findMilestone(next, edge.source) && findMilestone(next, edge.target) && !next.generator.connections.some(item => item.id === edge.id)) next.generator.connections.push(structuredClone(edge));
  }
  for (const edge of next.generator.connections) {
    const a = findMilestone(next, edge.source), b = findMilestone(next, edge.target);
    if (a?.date && b?.date) edge.offset = dateOffset(a.date, b.date, next.holidays);
  }
  return next;
}

export function templateAnchor(plan: Plan) {
  const visible = scheduleChartPlan(plan), main = visible.timelines.find(lane => lane.isMain) ?? visible.timelines[0];
  const points = main?.milestones.filter(point => point.visible !== false) ?? [];
  return points.filter(point => point.date).sort((a, b) => day(a.date!) - day(b.date!))[0] ?? points.filter(point => point.cwvDate).sort((a, b) => day(a.cwvDate!) - day(b.cwvDate!))[0];
}

/** Templates move as one schedule even when the source has no dependency arrows. */
export function shiftTemplateStart(plan: Plan, date: string): Plan {
  const first = templateAnchor(plan);
  const anchorDate = first?.date ?? first?.cwvDate;
  if (!anchorDate) return shiftScheduleStart(plan, date);
  const next = copyPlan(plan);
  for (const point of next.timelines.filter(lane => !lane.independentCopy).flatMap(lane => lane.milestones)) {
    if (point.date) point.date = offsetDate(date, dateOffset(anchorDate, point.date, plan.holidays), plan.holidays);
    if (point.cwvDate) point.cwvDate = offsetDate(date, dateOffset(anchorDate, point.cwvDate, plan.holidays), plan.holidays);
  }
  for (const edge of next.generator.connections) {
    const source = findMilestone(next, edge.source), target = findMilestone(next, edge.target);
    if (source?.date && target?.date) edge.offset = dateOffset(source.date, target.date, next.holidays);
  }
  next.settings.startDate = date;
  return next;
}

export function moveTemplatePoint(plan: Plan, id: Id, date: string): Plan {
  const first = templateAnchor(plan), lane = plan.timelines.find(lane => lane.milestones.some(point => sameId(point.id, id)));
  const point = findMilestone(plan, id);
  return first && point?.date === first.date && lane && isMainTimeline(plan, lane.id) ? shiftTemplateStart(plan, date) : movePoint(plan, id, date);
}
