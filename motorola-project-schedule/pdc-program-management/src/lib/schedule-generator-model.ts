export const MAIN_MILESTONE_NAMES = [
  "Kick off", "PCL", "ID Fix", "PEL", "TR", "EVB", "EVT", "EVT1", "EVT2",
  "DVT1", "DVT1A", "DVT1B", "DVT1C", "DVT2", "DVT2A", "DVT2B", "DVT2C",
  "DVT Exit", "PVT", "PVT1", "PVT2", "PVT3", "PVT Exit", "POR", "CF",
  "LE", "TA", "OK2Pilot", "OK2Ramp", "OK2Ship",
];

/** Date and dependency rules for the native Schedule Generator.
 * Dates use UTC calendar days; like the original tool, only configured holidays
 * are skipped (weekends are not implicitly removed).
 */
export type Id = string | number;
export type Dependency = { targetId: Id; type: "from" | "to"; duration: number; enabled?: boolean; [key: string]: unknown };
export type Milestone = { id: Id; name: string; date: string | null; porDate?: string | null; cwvDate?: string | null; duration?: number; deps: Dependency[]; visible?: boolean; note?: string; color?: string; [key: string]: unknown };
export type Timeline = { id: Id; name: string; isMain?: boolean; visible?: boolean; milestones: Milestone[]; [key: string]: unknown };
export type Holiday = { id?: Id; name: string; start: string; end: string; enabled?: boolean; [key: string]: unknown };
export type Connection = { id: string; source: Id; target: Id; offset: number; color?: string; lineType?: "solid" | "dashed" | "dotted"; timelineId?: Id };
type TimelineLink = Pick<Connection, "source" | "target" | "color" | "lineType"> & { hidden?: boolean };
export type SchedulePosition = { timelineId: Id; date: string; offsetY: number };
export type ScheduleBorderStyle = { borderColor?: string; borderWidth?: number; borderLineType?: "solid" | "dashed" | "dotted" | "none" };
export const SCHEDULE_TIMELINE_HEIGHT = 180;
export type ScheduleTextStyle = ScheduleBorderStyle & { fontColor?: string; backgroundColor?: string; fontSize?: number; fontWeight?: 400 | 500 | 600 | 700; italic?: boolean; align?: "left" | "center" | "right" };
export type ScheduleAnnotation = SchedulePosition & { id: string; text: string; width?: number; height?: number; style?: ScheduleTextStyle };
export function annotationSize(value: Pick<ScheduleAnnotation, "width" | "height">) {
  const result: Pick<ScheduleAnnotation, "width" | "height"> = {};
  for (const key of ["width", "height"] as const) if (value[key] !== undefined) {
    if (!Number.isFinite(value[key]) || value[key]! < (key === "width" ? 80 : 40) || value[key]! > 2000) throw new Error("Invalid text box size.");
    result[key] = value[key];
  }
  return result;
}
export type ScheduleShape = { id: string; from: SchedulePosition; to: SchedulePosition; style?: ScheduleBorderStyle };
export type Plan = { timelines: Timeline[]; holidays: Holiday[]; settings: Record<string, unknown>; generator: { version: number; connections: Connection[]; timelineLinks?: TimelineLink[]; annotations?: ScheduleAnnotation[]; shapes?: ScheduleShape[] }; [key: string]: unknown };
export function decorationStyle(value: unknown): ScheduleTextStyle {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid annotation style.");
  const style = value as ScheduleTextStyle, result: ScheduleTextStyle = {};
  for (const key of ["fontColor", "borderColor", "backgroundColor"] as const) if (style[key] !== undefined) { if (!/^#[0-9a-f]{6}$/i.test(style[key]!)) throw new Error("Invalid annotation color."); result[key] = style[key]; }
  if (style.fontSize !== undefined) { if (!Number.isFinite(style.fontSize) || style.fontSize < 8 || style.fontSize > 48) throw new Error("Invalid font size."); result.fontSize = style.fontSize; }
  if (style.fontWeight !== undefined) { if (![400, 500, 600, 700].includes(style.fontWeight)) throw new Error("Invalid font weight."); result.fontWeight = style.fontWeight; }
  if (style.italic !== undefined) { if (typeof style.italic !== "boolean") throw new Error("Invalid italic style."); result.italic = style.italic; }
  if (style.align !== undefined) { if (!["left", "center", "right"].includes(style.align)) throw new Error("Invalid text alignment."); result.align = style.align; }
  if (style.borderWidth !== undefined) { if (!Number.isFinite(style.borderWidth) || style.borderWidth < 0 || style.borderWidth > 8) throw new Error("Invalid border width."); result.borderWidth = style.borderWidth; }
  if (style.borderLineType !== undefined) { if (!["solid", "dashed", "dotted", "none"].includes(style.borderLineType)) throw new Error("Invalid border style."); result.borderLineType = style.borderLineType; }
  return result;
}
export const DAY = 86_400_000;
export const sameId = (a: Id, b: Id) => String(a) === String(b);
export const allMilestones = (plan: Plan) => plan.timelines.flatMap(lane => lane.milestones);
export const milestoneLabel = (plan: Plan, id: Id) => {
  const lane = plan.timelines.find(item => item.milestones.some(point => sameId(point.id, id)));
  const point = lane?.milestones.find(item => sameId(item.id, id));
  return lane && point ? `${lane.name} · ${point.name}` : String(id);
};
export const findMilestone = (plan: Plan, id: Id) => allMilestones(plan).find(point => sameId(point.id, id));
export function day(value: string): number {
  const text = value.slice(0, 10);
  const result = /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : NaN;
  if (!Number.isFinite(result) || new Date(result).toISOString().slice(0, 10) !== text) throw new Error("请输入有效日期");
  return result;
}
export const dateString = (value: number) => new Date(value).toISOString().slice(0, 10);
export const copyPlan = (plan: Plan): Plan => structuredClone(plan);
const holidayOn = (time: number, holidays: Holiday[]) => holidays.some(h => h.enabled !== false && time >= day(h.start) && time <= day(h.end));
export function offsetDate(date: string, offset: number, holidays: Holiday[]): string {
  if (!Number.isInteger(offset) || Math.abs(offset) > 10000) throw new Error("日期间隔必须是 -10000 至 10000 的整数");
  let time = day(date), remaining = Math.abs(offset), steps = 0;
  while (remaining > 0) {
    if (++steps > 40000) throw new Error("假期范围过长，无法计算排期");
    time += Math.sign(offset) * DAY;
    if (!holidayOn(time, holidays)) remaining--;
  }
  return dateString(time);
}
export function dateOffset(from: string, to: string, holidays: Holiday[]): number {
  let cursor = day(from); const end = day(to), direction = Math.sign(end - cursor);
  if (Math.abs(end - cursor) / DAY > 20000) throw new Error("日期跨度过大");
  let result = 0;
  while (cursor !== end) { cursor += direction * DAY; if (!holidayOn(cursor, holidays)) result += direction; }
  return result;
}
export function emptyPlan(): Plan { return { timelines: [], holidays: [], settings: {}, generator: { version: 1, connections: [] } }; }

export function isMainTimeline(plan: Plan, id: Id): boolean {
  const main = plan.timelines.find(lane => lane.isMain) ?? (plan.timelines[0]?.isMain !== false ? plan.timelines[0] : undefined);
  return !!main && sameId(main.id, id);
}
/** All views use the standard library selection; archived fields retain their dates. */
export function scheduleChartPlan(plan: Plan): Plan {
  return { ...plan, timelines: plan.timelines.map(lane => ({ ...lane, milestones: lane.milestones.filter(point => !point.standardHidden && !point.scheduleExcluded) })) };
}
export function validateMilestoneName(plan: Plan, laneId: Id, name: string, mainNames: readonly string[] = MAIN_MILESTONE_NAMES): string {
  if (!plan.timelines.some(lane => sameId(lane.id, laneId))) throw new Error("请选择时间线");
  if (!name.trim()) throw new Error("请输入节点名称");
  if (!isMainTimeline(plan, laneId)) return name.trim();
  const normalized = name.replace(/\s+/g, "").toLowerCase();
  const canonical = mainNames.find(item => item.replace(/\s+/g, "").toLowerCase() === normalized);
  if (!canonical) throw new Error("请从候选列表选择 Main 的标准项目节点");
  return canonical;
}

export function readPlan(input: unknown): Plan {
  if (!input || typeof input !== "object") throw new Error("排期文件格式无效");
  let raw = structuredClone(input) as Record<string, unknown>;
  if (raw.module === "planning" && raw.planningData) raw = raw.planningData as Record<string, unknown>;
  if (!Array.isArray(raw.timelines)) {
    const tracks = Object.values(raw).filter(value => value && typeof value === "object" && Array.isArray((value as Timeline).milestones)) as Timeline[];
    if (!tracks.length) throw new Error("文件中没有可读取的时间线");
    let id = 0;
    raw = { timelines: tracks.map((track, index) => ({ ...track, id: index + 1, name: track.name || `Timeline ${index + 1}`, isMain: index === 0, milestones: track.milestones.map(point => ({ ...point, id: ++id, deps: [] })) })), holidays: [], settings: {} };
  }
  const settings = { ...((raw.settings ?? {}) as Record<string, unknown>) };
  if (settings.dateBasis !== undefined && settings.dateBasis !== "POR" && settings.dateBasis !== "CWV") throw new Error("Invalid schedule date basis.");
  const actualBasis = settings.dateBasis === "CWV";
  const seen = new Set<string>();
  const timelines = (raw.timelines as Timeline[]).map((lane, index) => ({
    ...lane, id: lane.id ?? `lane-${index}`, name: String(lane.name || `Timeline ${index + 1}`),
    milestones: (lane.milestones ?? []).map((point, pIndex) => {
      const id = point.id ?? `point-${index}-${pIndex}`;
      if (seen.has(String(id))) throw new Error("里程碑编号重复，无法安全打开文件");
      seen.add(String(id));
      const parse = (value: unknown) => value ? dateString(day(String(value))) : null;
      const date = point.porDate === undefined ? (actualBasis ? null : parse(point.date)) : parse(point.porDate);
      const cwvDate = point.cwvDate === undefined ? (actualBasis ? parse(point.date) : null) : parse(point.cwvDate);
      const normalized = { ...point, id, name: String(point.name || "Untitled"), date, cwvDate, deps: Array.isArray(point.deps) ? point.deps : [] };
      // In the editor date is the POR value; porDate is its explicit storage alias.
      delete normalized.porDate;
      return normalized;
    }),
  }));
  settings.dateBasis = "POR";
  const holidays = ((raw.holidays ?? []) as Holiday[]).map(h => ({ ...h, start: dateString(day(h.start)), end: dateString(day(h.end)), enabled: h.enabled ?? settings.includeHolidays !== false }));
  const saved = raw.generator as Plan["generator"] | undefined;
  const connections: Connection[] = [];
  const plan: Plan = { ...raw, timelines, holidays, settings, generator: { version: 1, connections, ...(Array.isArray(saved?.timelineLinks) ? { timelineLinks: saved.timelineLinks } : {}) } };
  if (Array.isArray(saved?.annotations)) {
    const annotationIds = new Set<string>();
    plan.generator.annotations = saved.annotations.map(item => {
      if (!item || typeof item.id !== "string" || annotationIds.has(item.id) || !timelines.some(lane => sameId(lane.id, item.timelineId)) || typeof item.text !== "string" || !item.text.trim() || item.text.length > 1000 || !Number.isFinite(item.offsetY)) throw new Error("Invalid schedule annotation.");
      annotationIds.add(item.id);
      return { id: item.id, timelineId: item.timelineId, date: dateString(day(item.date)), offsetY: Math.max(8, Math.min(160, item.offsetY)), text: item.text, ...annotationSize(item), ...(item.style ? { style: decorationStyle(item.style) } : {}) };
    });
  }
  if (Array.isArray(saved?.shapes)) {
    const shapeIds = new Set<string>();
    plan.generator.shapes = saved.shapes.map(item => {
      if (!item || typeof item.id !== "string" || shapeIds.has(item.id)) throw new Error("Invalid shape identity.");
      shapeIds.add(item.id);
      const position = (point: SchedulePosition): SchedulePosition => {
        if (!point || !timelines.some(lane => sameId(lane.id, point.timelineId)) || !Number.isFinite(point.offsetY)) throw new Error("Invalid shape position.");
        return { timelineId: point.timelineId, date: dateString(day(point.date)), offsetY: Math.max(8, Math.min(SCHEDULE_TIMELINE_HEIGHT * 2 - 20, point.offsetY)) };
      };
      return { id: item.id, from: position(item.from), to: position(item.to), ...(item.style ? { style: decorationStyle(item.style) } : {}) };
    });
  }
  if (saved && Array.isArray(saved.connections)) {
    connections.push(...saved.connections.map((edge, i) => ({ ...edge, id: String(edge.id || `edge-${i}`), offset: Number(edge.offset) || 0 })));
  } else {
    for (const lane of timelines) for (const point of lane.milestones) {
      const dep = point.deps.find(item => item.enabled !== false);
      if (dep && seen.has(String(dep.targetId))) connections.push({ id: `legacy-${point.id}`, source: dep.targetId, target: point.id, offset: (dep.type === "to" ? -1 : 1) * (Number(dep.duration) || 0) });
    }
    // The old Main lane cascades implicitly. Materialize its chain so the
    // direction is explicit and the modern editor can safely reverse/remove it.
    const main = actualBasis ? undefined : timelines.find(lane => lane.isMain);
    if (main) for (let i = 1; i < main.milestones.length; i++) {
      const previous = main.milestones[i - 1], current = main.milestones[i];
      const backwards = settings.isForward === false;
      if (connections.some(edge => sameId(edge.target, backwards ? previous.id : current.id))) continue;
      const source = backwards ? current : previous, target = backwards ? previous : current;
      connections.push({ id: `main-${i}`, source: source.id, target: target.id, offset: source.date && target.date ? dateOffset(source.date, target.date, holidays) : 0 });
    }
  }
  for (const edge of connections) {
    if (!seen.has(String(edge.source)) || !seen.has(String(edge.target))) throw new Error("依赖引用了不存在的里程碑");
    if (!Number.isInteger(edge.offset) || Math.abs(edge.offset) > 10000) throw new Error("依赖间隔无效");
  }
  topologicalOrder(plan);
  return plan;
}
const samePair = (a: { source: Id; target: Id }, b: { source: Id; target: Id }) => (sameId(a.source, b.source) && sameId(a.target, b.target)) || (sameId(a.source, b.target) && sameId(a.target, b.source));
/** Adjacent row segments are visual links; existing scheduling dependencies keep their rules. */
export function timelineSegments(plan: Plan): Connection[] {
  const result: Connection[] = [];
  for (const lane of scheduleChartPlan(plan).timelines.filter(lane => lane.visible !== false)) {
    const points = lane.milestones.filter(point => point.date && point.visible !== false).sort((a,b) => day(a.date!) - day(b.date!));
    for (let i = 1; i < points.length; i++) {
      const pair = { source: points[i - 1].id, target: points[i].id };
      const explicit = plan.generator.connections.find(edge => samePair(edge, pair));
      if (explicit) { result.push(explicit); continue; }
      const saved = plan.generator.timelineLinks?.find(link => samePair(link, pair));
      if (saved?.hidden) continue;
      const source = saved?.source ?? pair.source, target = saved?.target ?? pair.target;
      result.push({ id: `timeline-${JSON.stringify([String(pair.source), String(pair.target)].sort())}`, source, target, timelineId: lane.id,
        offset: dateOffset(findMilestone(plan, source)!.date!, findMilestone(plan, target)!.date!, plan.holidays), color: saved?.color, lineType: saved?.lineType });
    }
  }
  return result;
}
export function scheduleConnections(plan: Plan): Connection[] {
  const segments = timelineSegments(plan), ids = new Set(segments.map(edge => edge.id));
  return [...plan.generator.connections.filter(edge => !ids.has(edge.id)), ...segments];
}
function setTimelineLink(plan: Plan, edge: Connection, changes: Partial<TimelineLink>): Plan {
  const next = copyPlan(plan), links = next.generator.timelineLinks ?? [];
  const previous = links.find(link => samePair(link, edge));
  next.generator.timelineLinks = [...links.filter(link => !samePair(link, edge)), { ...previous, source: edge.source, target: edge.target, ...changes }];
  return next;
}
export function setConnectionStyle(plan: Plan, edge: Connection, changes: Pick<TimelineLink, "color" | "lineType">): Plan {
  if (edge.timelineId !== undefined) return setTimelineLink(plan, edge, changes);
  const next = copyPlan(plan), existing = next.generator.connections.find(item => item.id === edge.id);
  if (existing) Object.assign(existing, changes);
  return next;
}
export function reverseTimelineSegment(plan: Plan, edge: Connection): Plan {
  return setTimelineLink(plan, edge, { source: edge.target, target: edge.source });
}
export function removeConnection(plan: Plan, edge: Connection): Plan {
  let next = copyPlan(plan);
  next.generator.connections = next.generator.connections.filter(item => item.id !== edge.id);
  if (timelineSegments(plan).some(item => samePair(item, edge))) next = setTimelineLink(next, edge, { hidden: true });
  return next;
}
export function topologicalOrder(plan: Plan): Id[] {
  const points = allMilestones(plan), indegree = new Map(points.map(p => [String(p.id), 0]));
  const outgoing = new Map<string, Id[]>();
  for (const edge of plan.generator.connections) {
    indegree.set(String(edge.target), (indegree.get(String(edge.target)) ?? 0) + 1);
    outgoing.set(String(edge.source), [...(outgoing.get(String(edge.source)) ?? []), edge.target]);
  }
  const queue = points.filter(p => indegree.get(String(p.id)) === 0).map(p => p.id), result: Id[] = [];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i]; result.push(id);
    for (const next of outgoing.get(String(id)) ?? []) {
      const count = indegree.get(String(next))! - 1; indegree.set(String(next), count);
      if (count === 0) queue.push(next);
    }
  }
  if (result.length !== points.length) throw new Error("这条连接会形成循环依赖，请先移除冲突的连接");
  return result;
}
export function connectPoints(plan: Plan, source: Id, target: Id): Plan {
  if (sameId(source, target)) throw new Error("不能将里程碑连接到自身");
  const a = findMilestone(plan, source), b = findMilestone(plan, target);
  if (!a?.date || !b?.date) throw new Error("请先为两个里程碑设置日期");
  if (plan.generator.connections.some(edge => sameId(edge.source, source) && sameId(edge.target, target))) return plan;
  const next = copyPlan(plan);
  const reversed = next.generator.connections.find(edge => sameId(edge.source, target) && sameId(edge.target, source));
  // Reversing a directly connected pair replaces its old arrow, not a cycle.
  next.generator.connections = next.generator.connections.filter(edge => !(sameId(edge.source, target) && sameId(edge.target, source)));
  const natural = !reversed && timelineSegments(plan).find(edge => edge.timelineId !== undefined && samePair(edge, { source, target }));
  const appearance = reversed ?? (natural ? { ...(natural.color !== undefined ? { color: natural.color } : {}), ...(natural.lineType !== undefined ? { lineType: natural.lineType } : {}) } : {});
  next.generator.connections.push({ ...appearance, id: `link-${source}-${target}`, source, target, offset: dateOffset(a.date, b.date, plan.holidays) });
  topologicalOrder(next);
  return next;
}
export function recalculate(plan: Plan, anchors: Id[] = [], roots?: Id[]): Plan {
  const next = copyPlan(plan);
  const affected = roots ? new Set(roots.map(String)) : null;
  if (affected) {
    const queue = [...affected];
    for (let i = 0; i < queue.length; i++) for (const edge of next.generator.connections) {
      if (String(edge.source) === queue[i] && !affected.has(String(edge.target))) { affected.add(String(edge.target)); queue.push(String(edge.target)); }
    }
  }
  for (const id of topologicalOrder(next)) {
    if ((affected && !affected.has(String(id))) || anchors.some(anchor => sameId(anchor, id))) continue;
    const point = findMilestone(next, id)!;
    const dates = next.generator.connections.filter(edge => sameId(edge.target, id)).flatMap(edge => {
      const source = findMilestone(next, edge.source);
      return source?.date ? [day(offsetDate(source.date, edge.offset, next.holidays))] : [];
    });
    if (dates.length) point.date = dateString(Math.max(...dates));
  }
  return next;
}
export function movePoint(plan: Plan, id: Id, date: string): Plan {
  day(date); const next = copyPlan(plan), point = findMilestone(next, id);
  if (!point) throw new Error("找不到里程碑");
  point.date = date;
  for (const edge of next.generator.connections.filter(edge => sameId(edge.target, id))) {
    const source = findMilestone(next, edge.source);
    if (source?.date) edge.offset = dateOffset(source.date, date, next.holidays);
  }
  return recalculate(next, [id], [id]);
}
export function shiftScheduleStart(plan: Plan, date: string): Plan {
  const main = plan.timelines.find(lane => lane.isMain) ?? plan.timelines[0];
  const first = main?.milestones.filter(point => point.date).sort((a,b) => day(a.date!) - day(b.date!))[0];
  const delta = day(date) - day(first?.date ?? String(plan.settings.startDate || date)), next = copyPlan(plan);
  for (const point of next.timelines.filter(lane => !lane.independentCopy).flatMap(lane => lane.milestones)) if (point.date) point.date = dateString(day(point.date) + delta);
  for (const edge of next.generator.connections) {
    const source = findMilestone(next, edge.source), target = findMilestone(next, edge.target);
    if (source?.date && target?.date) edge.offset = dateOffset(source.date, target.date, next.holidays);
  }
  next.settings.startDate = date;
  return next;
}
export function serializePlan(plan: Plan): string {
  const next = copyPlan(plan);
  next.settings.dateBasis = "POR";
  for (const point of allMilestones(next)) {
    point.porDate = point.date;
    point.cwvDate ??= null;
    const incoming = next.generator.connections.filter(edge => sameId(edge.target, point.id));
    point.deps = [ ...incoming.map(edge => ({ targetId: edge.source, type: edge.offset < 0 ? "to" as const : "from" as const, duration: Math.abs(edge.offset), enabled: true })), ...point.deps.filter(dep => dep.enabled === false) ];
  }
  return JSON.stringify(next);
}
export function removePoint(plan: Plan, id: Id): Plan {
  const next = copyPlan(plan);
  for (const lane of next.timelines) lane.milestones = lane.milestones.filter(point => !sameId(point.id, id));
  next.generator.connections = next.generator.connections.filter(edge => !sameId(edge.source, id) && !sameId(edge.target, id));
  if (next.generator.timelineLinks) next.generator.timelineLinks = next.generator.timelineLinks.filter(link => !sameId(link.source, id) && !sameId(link.target, id));
  return next;
}
export function removeTimeline(plan: Plan, id: Id, allowMainRemoval = false): Plan {
  const lane = plan.timelines.find(item => sameId(item.id, id));
  if (!lane) return plan;
  if (!allowMainRemoval && isMainTimeline(plan, id)) throw new Error("Main 时间线不能删除");
  const next = copyPlan(plan), removed = new Set(lane.milestones.map(point => String(point.id)));
  if (!next.timelines.some(item => item.isMain) && next.timelines[0]?.isMain === undefined) next.timelines[0].isMain = true;
  next.timelines = next.timelines.filter(item => !sameId(item.id, id));
  if (next.generator.annotations) next.generator.annotations = next.generator.annotations.filter(item => !sameId(item.timelineId, id));
  if (next.generator.shapes) next.generator.shapes = next.generator.shapes.filter(item => !sameId(item.from.timelineId, id) && !sameId(item.to.timelineId, id));
  next.generator.connections = next.generator.connections.filter(edge => !removed.has(String(edge.source)) && !removed.has(String(edge.target)));
  if (next.generator.timelineLinks) next.generator.timelineLinks = next.generator.timelineLinks.filter(link => !removed.has(String(link.source)) && !removed.has(String(link.target)));
  for (const point of allMilestones(next)) point.deps = point.deps.filter(dep => !removed.has(String(dep.targetId)));
  if (next.timelines.length && !next.timelines.some(item => item.isMain) && next.timelines[0].isMain === undefined) next.timelines[0].isMain = true;
  return next;
}
export function insertMilestone(plan: Plan, edgeId: string, laneId: Id, id: Id, name: string, mainNames: readonly string[] = MAIN_MILESTONE_NAMES): Plan {
  const edge = scheduleConnections(plan).find(item => item.id === edgeId);
  const source = edge && findMilestone(plan, edge.source);
  if (!edge || !source?.date) throw new Error("找不到有效的连接起点");
  if (!name.trim() || findMilestone(plan, id)) throw new Error("里程碑名称或编号无效");
  const next = copyPlan(plan), lane = next.timelines.find(item => sameId(item.id, laneId));
  if (!lane) throw new Error("请选择时间线");
  if (edge.timelineId !== undefined && !sameId(laneId, edge.timelineId)) throw new Error("请将节点插入原时间线");
  const firstOffset = Math.trunc(edge.offset / 2);
  const point: Milestone = { id, name: validateMilestoneName(plan, laneId, name, mainNames), date: offsetDate(source.date, firstOffset, plan.holidays), deps: [], visible: true };
  if (edge.timelineId !== undefined) {
    const target = findMilestone(plan, edge.target)!, sourceIndex = lane.milestones.findIndex(item => sameId(item.id, source.id)), targetIndex = lane.milestones.findIndex(item => sameId(item.id, target.id));
    const index = point.date === source.date ? (source.date === target.date ? Math.max(sourceIndex, targetIndex) : source.date < target.date! ? sourceIndex + 1 : sourceIndex)
      : point.date === target.date ? (source.date < target.date! ? targetIndex : targetIndex + 1) : lane.milestones.length;
    lane.milestones.splice(index, 0, point);
    const style = { color: edge.color, lineType: edge.lineType };
    next.generator.timelineLinks = [...(next.generator.timelineLinks ?? []).filter(link => !samePair(link, edge)),
      { ...style, source: edge.source, target: id }, { ...style, source: id, target: edge.target }];
    return next;
  }
  lane.milestones.push(point);
  if (timelineSegments(plan).some(item => item.id === edgeId)) next.generator.timelineLinks = [...(next.generator.timelineLinks ?? []).filter(link => !samePair(link, edge)), { source: edge.source, target: edge.target, hidden: true }];
  next.generator.connections = next.generator.connections.flatMap(item => item.id !== edgeId ? [item] : [
    { ...item, id: `${edgeId}-${id}-in`, target: id, offset: firstOffset },
    { ...item, id: `${edgeId}-${id}-out`, source: id, offset: edge.offset - firstOffset },
  ]);
  return next;
}
export function changedPoints(before: Plan, after: Plan) {
  return allMilestones(after).filter(point => { const previous = findMilestone(before, point.id); return previous?.date !== point.date || previous?.cwvDate !== point.cwvDate; });
}
export function reorderTimeline(plan: Plan, source: Id, target: Id, after = false): Plan {
  if (sameId(source, target) || !plan.timelines.some(lane => sameId(lane.id, source)) || !plan.timelines.some(lane => sameId(lane.id, target))) return plan;
  const next = copyPlan(plan);
  // Legacy plans identify Main by its initial position. Keep that role when rows move.
  if (!next.timelines.some(lane => lane.isMain) && next.timelines[0]?.isMain === undefined) next.timelines[0].isMain = true;
  const index = next.timelines.findIndex(lane => sameId(lane.id, source));
  const [lane] = next.timelines.splice(index, 1);
  const destination = next.timelines.findIndex(lane => sameId(lane.id, target));
  next.timelines.splice(destination + Number(after), 0, lane);
  return next;
}
export function addTimeline(plan: Plan, id: Id, name: string, after?: Id): Plan {
  if (!name.trim() || plan.timelines.some(lane => sameId(lane.id, id))) throw new Error("时间线名称或编号无效");
  const normalized = name.trim().replace(/\s+/g, " ").toLowerCase();
  if (plan.timelines.some(lane => lane.name.trim().replace(/\s+/g, " ").toLowerCase() === normalized)) throw new Error("已存在同名时间线，请使用其他名称");
  const next = copyPlan(plan);
  if (next.timelines.length && !next.timelines.some(lane => lane.isMain) && next.timelines[0].isMain === undefined) next.timelines[0].isMain = true;
  const index = after === undefined ? next.timelines.length : next.timelines.findIndex(lane => sameId(lane.id, after)) + 1;
  next.timelines.splice(index, 0, { id, name: name.trim(), isMain: !next.timelines.length, visible: true, milestones: [] });
  return next;
}

/** Actual dates are independent records: no offsets, holidays or dependent dates change. */
export function recordActualDate(plan: Plan, id: Id, date: string | null): Plan {
  if (date) day(date);
  const next = copyPlan(plan), point = findMilestone(next, id);
  if (!point) throw new Error("找不到里程碑");
  point.cwvDate = date || null;
  return next;
}
/** CWV minus POR in calendar days: late is positive, early is negative. */
export function scheduleGap(por?: string | null, cwv?: string | null): number | null {
  if (por?.length !== 10 || cwv?.length !== 10) return null;
  try { return (day(cwv) - day(por)) / DAY; }
  catch { return null; }
}
export function milestoneGap(point: Pick<Milestone, "date" | "cwvDate">): number | null {
  return scheduleGap(point.date, point.cwvDate);
}
export function signedGap(gap: number): string {
  return gap > 0 ? `+${gap}` : String(gap);
}
export const milestoneVariance = milestoneGap;
export function varianceLabel(value: number | null): string {
  return value === null ? "CWV not entered" : value === 0 ? "On plan" : `${Math.abs(value)} day${Math.abs(value) === 1 ? "" : "s"} ${value > 0 ? "late" : "early"}`;
}
/** Rendering projection only. Never use its fallback reference dates for saving. */
export function scheduleGapView(plan: Plan): Plan {
  return { ...plan, timelines: plan.timelines.map(lane => ({ ...lane, milestones: lane.milestones.map(point => ({ ...point, date: point.date || point.cwvDate || null })) })) };
}
