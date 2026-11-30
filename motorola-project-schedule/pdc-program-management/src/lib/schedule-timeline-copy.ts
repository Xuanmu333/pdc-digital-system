import { allMilestones, copyPlan, sameId, scheduleChartPlan, type Id, type Plan, type Timeline } from "./schedule-generator-model";

export type TimelineClipboard = { lane: Timeline; connections: Plan["generator"]["connections"]; links: NonNullable<Plan["generator"]["timelineLinks"]>; annotations: NonNullable<Plan["generator"]["annotations"]>; shapes: NonNullable<Plan["generator"]["shapes"]> };

export function copyTimeline(plan: Plan, id: Id): TimelineClipboard {
  const lane = scheduleChartPlan(plan).timelines.find(item => sameId(item.id, id));
  if (!lane) throw new Error("Timeline not found.");
  const ids = new Set(lane.milestones.map(point => String(point.id)));
  const internal = (edge: { source: Id; target: Id }) => ids.has(String(edge.source)) && ids.has(String(edge.target));
  return structuredClone({ lane, connections: plan.generator.connections.filter(internal), links: (plan.generator.timelineLinks ?? []).filter(internal), annotations: (plan.generator.annotations ?? []).filter(item => sameId(item.timelineId, id)), shapes: (plan.generator.shapes ?? []).filter(item => sameId(item.from.timelineId, id) && sameId(item.to.timelineId, id)) });
}

export function pasteTimeline(plan: Plan, clipboard: TimelineClipboard, after?: Id, domain?: "Main" | "SW"): { plan: Plan; id: Id } {
  const next = copyPlan(plan), copy = structuredClone(clipboard);
  const used = new Set([...next.timelines.map(lane => String(lane.id)), ...allMilestones(next).map(point => String(point.id)), ...next.generator.connections.map(edge => edge.id)]);
  const freshId = () => { let id = crypto.randomUUID(); while (used.has(id)) id = crypto.randomUUID(); used.add(id); return id; };
  const id = freshId(), ids = new Map(copy.lane.milestones.map(point => [String(point.id), freshId()]));
  let name = `${copy.lane.name} — Copy`, suffix = 2;
  while (next.timelines.some(lane => lane.name === name)) name = `${copy.lane.name} — Copy ${suffix++}`;
  const lane: Timeline = { ...copy.lane, id, name, isMain: false, independentCopy: true, visible: true };
  if (domain) {
    delete lane.independentCopy;
    lane.scheduleDomain = domain;
    if (domain === "Main") lane.hwConfiguration = "";
  } else {
    delete lane.scheduleDomain; delete lane.swRegion; delete lane.swPd; delete lane.hwConfiguration;
  }
  for (const point of lane.milestones) {
    point.id = ids.get(String(point.id))!;
    point.deps = [];
    if (!domain) { delete point.standardFieldId; delete point.standardHidden; delete point.scheduleExcluded; }
  }
  const index = next.timelines.findIndex(item => sameId(item.id, after ?? copy.lane.id));
  next.timelines.splice(index < 0 ? next.timelines.length : index + 1, 0, lane);
  next.generator.connections.push(...copy.connections.map(edge => ({ ...edge, id: freshId(), source: ids.get(String(edge.source))!, target: ids.get(String(edge.target))!, ...(edge.timelineId === undefined ? {} : { timelineId: id }) })));
  next.generator.timelineLinks = [...(next.generator.timelineLinks ?? []), ...copy.links.map(link => ({ ...link, source: ids.get(String(link.source))!, target: ids.get(String(link.target))! }))];
  if (copy.annotations.length) next.generator.annotations = [...(next.generator.annotations ?? []), ...copy.annotations.map(item => ({ ...item, id: freshId(), timelineId: id }))];
  if (copy.shapes.length) next.generator.shapes = [...(next.generator.shapes ?? []), ...copy.shapes.map(item => ({ ...item, id: freshId(), from: { ...item.from, timelineId: id }, to: { ...item.to, timelineId: id } }))];
  return { plan: next, id };
}

export function setTimelineVisibility(plan: Plan, id: Id, visible: boolean): Plan {
  const next = copyPlan(plan), lane = next.timelines.find(item => sameId(item.id, id));
  if (!lane) return plan;
  lane.visible = visible;
  return next;
}
