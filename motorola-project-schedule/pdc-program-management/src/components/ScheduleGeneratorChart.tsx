"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type CSSProperties } from "react";
import { DAY, SCHEDULE_TIMELINE_HEIGHT, scheduleChartPlan, scheduleGapView, findMilestone, milestoneGap, signedGap, varianceLabel, allMilestones, dateString, day, milestoneLabel, sameId, scheduleConnections, timelineSegments, type Plan, type Id, type Connection } from "@/lib/schedule-generator-model";
import ApplePopover from "@/components/ApplePopover";
import { timelineDomain } from "@/lib/project-schedule";
import { bridgedPath, connectionRoute, gapRoute, roundedPath, type Position } from "@/lib/schedule-generator-routing";
import { timeTicks, timeScaleWidth, type TimeScale } from "@/lib/schedule-generator-time-scale";
import { sameDateMilestones } from "@/lib/schedule-generator-display";
import ScheduleChartAnnotation from "@/components/ScheduleChartAnnotation";
import ScheduleTemplateDateTracks, { TEMPLATE_TRACKS } from "@/components/ScheduleTemplateDateTracks";
import ScheduleChartShape from "@/components/ScheduleChartShape";
import { annotationLayout, SCHEDULE_INSERT_MIME, type AnnotationPosition, type ScheduleInsertTool } from "@/lib/schedule-annotations";

type LaneDrag = { id: Id; from: number; to: number; startY: number; clientY: number; scrollTop: number; scrollDelta: number; moved: boolean };
type Gesture = { source: Id; start: Position; cursor: Position; target: Id | null; moved: boolean; linkOnly: boolean };
export const CHART_LABEL = 130;
const HEADER = 76;
export default function ScheduleGeneratorChart({ plan: storedPlan, selected, selectedEdge, showAll, showOffsetDays, zoom, timeScale, showToday = true, todayRequest = 0, onSelect, onSelectEdge, onRemoveConnection, onConnect, onMove, onRemove, onAdd, onDropMilestone, onAddShape, onEditShape, onMoveShape, onAddAnnotation, onEditAnnotation, onMoveAnnotation, onResizeAnnotation, onRemoveAnnotation, onRemoveShape, onAddTimeline, onAddTimelineMilestone, onRenameTimeline, onEditHwTimeline, onEditSwTimeline, onHideTimeline, onCopyTimeline, onRemoveTimeline, onReorderTimeline, onInteractionStart, disabled, readOnly = false, templateMode = false, splitTemplateDates = false, allowRemoveMain = false, svgRef }: {
  plan: Plan; selected: Id | null; selectedEdge: string | null; showAll: boolean; showOffsetDays: boolean; zoom: number; timeScale: TimeScale;
  onSelect: (id: Id | null) => void; onSelectEdge: (edge: Connection) => void;
  onConnect: (source: Id, target: Id) => void; onMove: (id: Id, date: string) => void; onRemove: (id: Id) => void;
  onAddTimeline: (after?: Id) => void; onEditHwTimeline?: (id: Id) => void; onEditSwTimeline?: (id: Id) => void; onRemoveTimeline: (id: Id) => void; onReorderTimeline: (source: Id, target: Id, after: boolean) => void;
  onHideTimeline?: (id: Id) => void; onCopyTimeline?: (id: Id) => void;
  onRemoveConnection?: (id: string) => void;
  onDropMilestone?: (lane: Id | undefined, date: string) => void;
  onAddTimelineMilestone?: (date: string) => void; onRenameTimeline?: (id: Id) => void;
  onResizeAnnotation?: (id: string, size: { width: number; height: number }) => void; onAddAnnotation?: (position: AnnotationPosition) => void; onEditAnnotation?: (id: string) => void; onRemoveAnnotation?: (id: string) => void; onMoveAnnotation?: (id: string, position: AnnotationPosition) => void;
  onAddShape?: (from: AnnotationPosition, to: AnnotationPosition) => void; onEditShape?: (id: string) => void; onRemoveShape?: (id: string) => void; onMoveShape?: (id: string, from: AnnotationPosition, to: AnnotationPosition) => void;
  disabled: boolean; readOnly?: boolean; templateMode?: boolean; splitTemplateDates?: boolean; allowRemoveMain?: boolean; showToday?: boolean; todayRequest?: number; onAdd: (lane: Id, date: string) => void; onInteractionStart: () => void; svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const sourcePlan = useMemo(() => scheduleChartPlan(storedPlan), [storedPlan]);
  const plan = scheduleGapView(sourcePlan);
  const ROW = splitTemplateDates ? 208 : SCHEDULE_TIMELINE_HEIGHT, baseline = splitTemplateDates ? ROW / 2 : 132;
  const structureDisabled = disabled || readOnly;
  const wrapper = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [hovered, setHovered] = useState<Id | null>(null);
  const [keyboardSource, setKeyboardSource] = useState<Id | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [insertPreview, setInsertPreview] = useState<{ tool: ScheduleInsertTool; point: Position; position: AnnotationPosition | null; date: string } | null>(null);
  const [laneDrag, setLaneDrag] = useState<LaneDrag | null>(null);
  const laneDragRef = useRef<LaneDrag | null>(null);
  const [context, setContext] = useState<{ x: number; y: number; after?: Id } | null>(null);
  const contextAnchorRef = useRef<HTMLSpanElement>(null);
  const [available, setAvailable] = useState(800);
  const measureRef = useRef<ResizeObserver | null>(null);
  const previousView = useRef<{ width: number; start: number; end: number } | null>(null);
  const lastTodayRequest = useRef(0);
  const [tooltip, setTooltip] = useState<{ key: string; content: string } | null>(null);
  const tooltipAnchor = useRef<HTMLElement | SVGElement | null>(null);
  const tooltipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();
  const [pointChoices, setPointChoices] = useState<Id[] | null>(null);
  const choiceAnchor = useRef<HTMLElement | SVGElement | null>(null);
  function inspectPoint(id: Id, anchor?: HTMLElement | SVGElement | null, choices?: Id[]) {
    if (readOnly) return;
    const lane = plan.timelines.find(lane => lane.milestones.some(point => sameId(point.id, id)));
    const group = lane ? groupsByLane.get(String(lane.id))?.find(group => group.some(point => sameId(point.id, id))) : undefined;
    const ids = choices ?? group?.map(item => item.id) ?? [id];
    if (ids.length > 1) { if (anchor) choiceAnchor.current = anchor; setPointChoices(ids); }
    else {
      setPointChoices(null); onSelect(id);
      requestAnimationFrame(() => {
        if (document.querySelector('[aria-modal="true"]') || document.activeElement?.closest('input,textarea,select,[contenteditable="true"]')) return;
        Array.from(wrapper.current?.querySelectorAll<SVGGElement>("[data-point-id]") ?? []).find(node => sameId(node.dataset.pointId!, id))?.focus({ preventScroll: true });
      });
    }
  }
  function inspectConnection(edge: Connection) {
    if (structureDisabled) return;
    onSelectEdge(edge);
    requestAnimationFrame(() => {
      if (document.querySelector('[aria-modal="true"]') || document.activeElement?.closest('input,textarea,select,[contenteditable="true"]')) return;
      Array.from(wrapper.current?.querySelectorAll<SVGGElement>("[data-connection-id]") ?? []).find(node => node.dataset.connectionId === edge.id)?.focus({ preventScroll: true });
    });
  }
  function describePoint(id: Id) {
    const point = findMilestone(sourcePlan, id)!, variance = milestoneGap(point);
    return `${point.name}\nPOR: ${point.date || "Not set"}\nCWV: ${point.cwvDate || "Not entered"}${variance !== null ? `\nGap: ${signedGap(variance)} (${varianceLabel(variance)})` : ""}${point.note ? `\n${point.note}` : ""}`;
  }
  const keepTooltip = () => { if (tooltipTimer.current) clearTimeout(tooltipTimer.current); };
  const closeTooltip = () => { keepTooltip(); setTooltip(null); };
  const leaveTooltip = () => { keepTooltip(); tooltipTimer.current = setTimeout(() => setTooltip(null), 120); };
  function showTooltip(anchor: HTMLElement | SVGElement, key: string, content: string) {
    if (gestureRef.current || laneDragRef.current || templateMode && key.startsWith("point:")) return;
    keepTooltip(); tooltipAnchor.current = anchor; setTooltip({ key, content });
  }
  useEffect(() => () => { if (tooltipTimer.current) clearTimeout(tooltipTimer.current); }, []);
  useEffect(() => {
    const clear = () => setInsertPreview(null);
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, []);
  const baseLanes = plan.timelines.filter(lane => lane.visible !== false);
  const lanes = [...baseLanes];
  if (laneDrag?.moved) lanes.splice(laneDrag.to, 0, ...lanes.splice(laneDrag.from, 1));
  const mainId = (plan.timelines.find(lane => lane.isMain) ?? (plan.timelines[0]?.isMain !== false ? plan.timelines[0] : undefined))?.id;
  const contextLane = storedPlan.timelines.find(lane => context?.after !== undefined && sameId(lane.id, context.after));
  const isMain = (id: Id) => mainId !== undefined && sameId(id, mainId);
  const draggingLane = laneDrag?.id, laneCount = baseLanes.length;
  useEffect(() => {
    if (draggingLane === undefined) return;
    const cancel = (event: KeyboardEvent) => { if (event.key === "Escape") { laneDragRef.current = null; setLaneDrag(null); } };
    let frame = 0;
    const scroll = () => {
      const current = laneDragRef.current, wrap = wrapper.current;
      if (!current || !wrap) return;
      const rect = wrap.getBoundingClientRect(), before = wrap.scrollTop;
      if (current.moved && current.clientY < rect.top + HEADER + 18) wrap.scrollTop -= 10;
      if (current.moved && current.clientY > rect.bottom - 24) wrap.scrollTop += 10;
      if (before !== wrap.scrollTop) {
        const to = Math.max(0, Math.min(laneCount - 1, Math.floor((current.clientY - rect.top + wrap.scrollTop - HEADER) / ROW)));
        const next = { ...current, to, scrollDelta: wrap.scrollTop - current.scrollTop };
        laneDragRef.current = next; setLaneDrag(next);
      }
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll); document.addEventListener("keydown", cancel);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("keydown", cancel); };
  }, [draggingLane, laneCount, ROW]);
  function openTimelineMenu(x: number, y: number, after?: Id) {
    if (structureDisabled) return;
    setContext({ x: Math.max(8, Math.min(x, window.innerWidth - 212)), y: Math.max(8, Math.min(y, window.innerHeight - 110)), after });
  }
  function beginLane(event: PointerEvent<HTMLButtonElement>, id: Id) {
    closeTooltip();
    setPointChoices(null);
    if (structureDisabled || event.button !== 0) return;
    event.preventDefault(); event.currentTarget.focus({ preventScroll: true }); closeTooltip(); setContext(null); onInteractionStart();
    const index = baseLanes.findIndex(lane => sameId(lane.id, id));
    const next = { id, from: index, to: index, startY: event.clientY, clientY: event.clientY, scrollTop: wrapper.current?.scrollTop ?? 0, scrollDelta: 0, moved: false };
    laneDragRef.current = next; setLaneDrag(next); event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveLane(event: PointerEvent<HTMLButtonElement>) {
    const current = laneDragRef.current, wrap = wrapper.current;
    if (!current || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const to = Math.max(0, Math.min(baseLanes.length - 1, Math.floor((event.clientY - rect.top + wrap.scrollTop - HEADER) / ROW)));
    const next = { ...current, clientY: event.clientY, to, scrollDelta: wrap.scrollTop - current.scrollTop, moved: current.moved || Math.abs(event.clientY - current.startY) > 5 };
    laneDragRef.current = next; setLaneDrag(next);
  }
  function finishLane(event: PointerEvent<HTMLButtonElement>, cancel = false) {
    const current = laneDragRef.current; laneDragRef.current = null; setLaneDrag(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancel && current?.moved && current.from !== current.to) {
      onReorderTimeline(current.id, baseLanes[current.to].id, current.to > current.from);
      setAnnouncement(`${baseLanes[current.from].name} moved to position ${current.to + 1}`);
    }
  }
  const today = day(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" }));
  const dates = [...allMilestones(sourcePlan).flatMap(point => [point.date, point.cwvDate].flatMap(value => value ? [day(value)] : [])), ...(sourcePlan.generator.annotations ?? []).map(item => day(item.date)), ...(sourcePlan.generator.shapes ?? []).flatMap(item => [day(item.from.date), day(item.to.date)])];
  if (showToday && todayRequest > 0) dates.push(today);
  const earliest = dates.length ? Math.min(...dates) : day(new Date().toISOString().slice(0, 10));
  const latest = dates.length ? Math.max(...dates) : earliest + 180 * DAY;
  const first = new Date(earliest), last = new Date(latest);
  const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
  const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1);
  const width = timeScaleWidth(timeScale, start, end, available - CHART_LABEL) * zoom;
  const annotationX = (date: string) => Math.max(CHART_LABEL + 8, Math.min(width + CHART_LABEL - 252, CHART_LABEL + 24 + (day(date) - start) / (end - start || DAY) * (width - 48)));
  const totalWidth = Math.max(width + CHART_LABEL, ...(sourcePlan.generator.annotations ?? []).map(item => annotationX(item.date) + annotationLayout(item).width + 12)), height = Math.max(HEADER + lanes.length * ROW + (!structureDisabled && onAddTimelineMilestone ? ROW : 38), ...(sourcePlan.generator.annotations ?? []).flatMap(item => {
    const index = lanes.findIndex(lane => sameId(lane.id, item.timelineId));
    return index < 0 ? [] : [HEADER + index * ROW + item.offsetY + annotationLayout(item).height + 16];
  }), ...(sourcePlan.generator.shapes ?? []).flatMap(shape => [shape.from, shape.to].flatMap(point => {
    const index = lanes.findIndex(lane => sameId(lane.id, point.timelineId));
    return index < 0 ? [] : [HEADER + index * ROW + point.offsetY + 16];
  })));
  const x = (date: string) => CHART_LABEL + 24 + (day(date) - start) / (end - start || DAY) * (width - 48);
  const dateAt = (xValue: number) => dateString(Math.round((start + (xValue - CHART_LABEL - 24) / (width - 48) * (end - start)) / DAY) * DAY);
  const positions = new Map<string, Position>();
  const timelineByPoint = new Map<string, Id>();
  const groupsByLane = new Map(lanes.map(lane => [String(lane.id), sameDateMilestones(sourcePlan.timelines.find(item => sameId(item.id, lane.id))!.milestones).map(group => group.map(original => lane.milestones.find(point => sameId(point.id, original.id))!))]));
  const representatives = new Map<string, Id>();
  for (const groups of groupsByLane.values()) for (const group of groups) {
    const representative = group.find(point => selected !== null && sameId(point.id, selected)) ?? group[0];
    for (const point of group) representatives.set(String(point.id), representative.id);
  }
  lanes.forEach((lane, index) => {
    const points = lane.milestones.filter(point => point.date && point.visible !== false).sort((a,b) => day(a.date!) - day(b.date!));
    points.forEach(point => {
      positions.set(String(point.id), { x: x(point.date!), y: HEADER + index * ROW + (splitTemplateDates ? (findMilestone(sourcePlan, point.id)?.date ? TEMPLATE_TRACKS[0].offset : TEMPLATE_TRACKS[1].offset) : baseline) });
      timelineByPoint.set(String(point.id), lane.id);
    });
  });
  const ticks = useMemo(() => timeTicks(start, end, timeScale), [start, end, timeScale]);
  useLayoutEffect(() => {
    const wrap = wrapper.current, previous = previousView.current;
    if (wrap && previous && previous.start === start && previous.end === end && previous.width !== width) {
      const halfViewport = (wrap.clientWidth - CHART_LABEL) / 2;
      const fraction = (wrap.scrollLeft + halfViewport - 24) / (previous.width - 48);
      wrap.scrollLeft = 24 + fraction * (width - 48) - halfViewport;
    }
    previousView.current = { width, start, end };
  }, [width, start, end]);
  useLayoutEffect(() => {
    const wrap = wrapper.current;
    if (!showToday || !wrap || !laneCount || !todayRequest || todayRequest === lastTodayRequest.current) return;
    lastTodayRequest.current = todayRequest;
    const todayX = CHART_LABEL + 24 + (today - start) / (end - start || DAY) * (width - 48);
    wrap.scrollTo({ left: Math.max(0, todayX - (wrap.clientWidth + CHART_LABEL) / 2), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [showToday, todayRequest, laneCount, today, start, end, width]);
  const local = (event: { clientX: number; clientY: number }) => {
    const svg = svgRef.current, matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { x: 0, y: 0 };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  };
  function annotationPositionAt(point: Position): AnnotationPosition | null {
    const index = Math.floor((point.y - HEADER) / ROW), lane = lanes[index];
    if (!lane || point.x < CHART_LABEL || point.x > totalWidth) return null;
    return { timelineId: lane.id, date: dateAt(point.x), offsetY: Math.max(8, Math.min(160, point.y - HEADER - index * ROW)) };
  }
  function shapePositionAt(point: Position): AnnotationPosition | null {
    const index = Math.min(lanes.length - 1, Math.floor((point.y - HEADER) / ROW)), lane = lanes[index];
    if (!lane || point.x < CHART_LABEL || point.x > totalWidth) return null;
    const maxOffset = index === lanes.length - 1 ? ROW * 2 - 20 : 160;
    return { timelineId: lane.id, date: dateAt(point.x), offsetY: Math.max(8, Math.min(maxOffset, point.y - HEADER - index * ROW)) };
  }
  function insertTool(types: readonly string[]): ScheduleInsertTool | undefined {
    return (["milestone", "text", "rectangle"] as const).find(tool => types.includes(`${SCHEDULE_INSERT_MIME}-${tool}`));
  }
  function insertionAt(event: { clientX: number; clientY: number; dataTransfer: { types: readonly string[] } }) {
    const tool = insertTool(event.dataTransfer.types), point = local(event), position = tool === "rectangle" ? shapePositionAt(point) : annotationPositionAt(point);
    if (structureDisabled || !tool || point.x < CHART_LABEL || point.x > totalWidth || point.y < HEADER) return null;
    if (tool === "text" && (!position || !onAddAnnotation)) return null;
    if (tool === "rectangle" && (!position || !onAddShape)) return null;
    if (!position && (!onAddTimelineMilestone || point.y < HEADER + lanes.length * ROW)) return null;
    return { tool, point, position, date: dateAt(point.x) };
  }
  function pointKey(event: React.KeyboardEvent<SVGGElement>, id: Id, por: string | null | undefined, choices?: Id[]) {
    closeTooltip();
    if (structureDisabled) return;
    if (event.key.toLowerCase() === "l") { event.preventDefault(); setKeyboardSource(id); setAnnouncement(`${findName(id)} 已选为起点。聚焦目标并按 Enter 连接。`); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (keyboardSource !== null) { onConnect(keyboardSource, id); setKeyboardSource(null); } else inspectPoint(id, event.currentTarget, choices); }
    else if (por && (event.key === "ArrowLeft" || event.key === "ArrowRight")) { event.preventDefault(); onMove(id, dateString(day(por) + (event.key === "ArrowRight" ? 1 : -1) * DAY)); }
    else if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); event.stopPropagation(); onRemove(id); }
  }
  function begin(event: PointerEvent, id: Id, linkOnly = false) {
    closeTooltip();
    if (event.button !== 0) return;
    if (disabled || readOnly || !findMilestone(sourcePlan, id)?.date) return;
    event.preventDefault(); event.stopPropagation(); onInteractionStart();
    if (!linkOnly) choiceAnchor.current = event.currentTarget as SVGElement;
    setPointChoices(null);
    const point = local(event);
    const next = { source: id, start: point, cursor: point, target: null, moved: false, linkOnly };
    gestureRef.current = next; setGesture(next);
    svgRef.current?.setPointerCapture(event.pointerId);
  }
  function move(event: PointerEvent) {
    const current = gestureRef.current;
    if (!current) return;
    const cursor = local(event);
    let target: Id | null = null, distance = 26;
    for (const lane of lanes) for (const point of lane.milestones) {
      if (sameId(point.id, current.source)) continue;
      if (!sameId(point.id, representatives.get(String(point.id)) ?? point.id)) continue;
      const position = positions.get(String(point.id));
      if (!position) continue;
      const d = Math.hypot(position.x - cursor.x, position.y - cursor.y);
      if (d < distance) { target = point.id; distance = d; }
    }
    const next = { ...current, cursor, target, moved: current.moved || Math.hypot(cursor.x - current.start.x, cursor.y - current.start.y) > 5 };
    gestureRef.current = next; setGesture(next);
    // Keep targets reachable during a long connection gesture.
    const wrap = wrapper.current;
    if (wrap) { const rect = wrap.getBoundingClientRect(); if (event.clientX > rect.right - 28) wrap.scrollLeft += 12; if (event.clientX < rect.left + CHART_LABEL + 28) wrap.scrollLeft -= 12; if (event.clientY > rect.bottom - 28) wrap.scrollTop += 12; if (event.clientY < rect.top + HEADER + 20) wrap.scrollTop -= 12; }
  }
  function finish(event: PointerEvent) {
    const current = gestureRef.current;
    gestureRef.current = null; setGesture(null);
    if (svgRef.current?.hasPointerCapture(event.pointerId)) svgRef.current.releasePointerCapture(event.pointerId);
    if (!current) return;
    suppressClick.current = true;
    if (!current.moved) { inspectPoint(current.source); return; }
    if (current.target !== null) { onConnect(current.source, current.target); return; }
    if (!current.linkOnly && Math.abs(current.cursor.x - current.start.x) > 5) {
      const original = positions.get(String(current.source));
      if (original) onMove(current.source, dateAt(original.x + current.cursor.x - current.start.x));
    }
  }
  const connectionsPlan = sourcePlan;
  const segments = new Set(timelineSegments(connectionsPlan).map(edge => edge.id));
  const visibleEdges = scheduleConnections(connectionsPlan).flatMap(edge => {
    const a = positions.get(String(edge.source)), b = positions.get(String(edge.target));
    if (!a || !b) return [];
    if (a.x === b.x && a.y === b.y) return [];

    const focused = edge.id === selectedEdge;
    const related = selected !== null && (sameId(edge.source, selected) || sameId(edge.target, selected));
    const segment = segments.has(edge.id);
    if (splitTemplateDates && (segment || (a.y === b.y && Math.abs(a.x - b.x) < 32))) return [];
    const crossTimeline = timelineByPoint.get(String(edge.source)) !== timelineByPoint.get(String(edge.target));
    if (!segment && (!showAll && !focused && !related)) return [];
    const mainSegment = segment && plan.timelines.some(lane => isMain(lane.id) && lane.milestones.some(point => sameId(point.id, edge.source)));
    const route = connectionRoute(a, b, [...positions.values()].filter(p => p !== a && p !== b));
    return [{ edge, focused, segment, crossTimeline, route, color: edge.color || (focused ? "#51545e" : segment ? mainSegment ? "#b9bcc4" : "#d3d6dd" : "#b7bac3"), strokeWidth: focused ? 1.8 : mainSegment ? 1.5 : 1.2, dash: edge.lineType === "dashed" ? "7 4" : edge.lineType === "dotted" ? "1 4" : undefined }];
  });
  const routedEdges = visibleEdges.map((item,index) => ({ ...item, ...bridgedPath(item.route, visibleEdges.filter((_,i) => i !== index).map(item => item.route)) }));
  const markerId = "schedule-generator-arrow";
  const trackHints = readOnly ? {
    activeKey: tooltip?.key, id: tooltipId,
    show: (anchor: SVGElement, key: string, ids: Id[]) => showTooltip(anchor, key, ids.map(describePoint).join("\n\n")),
    leave: leaveTooltip, close: closeTooltip,
  } : undefined;
  return <div className="sg-chart-scroll" onScroll={closeTooltip} onContextMenu={event => {
    if (event.defaultPrevented || structureDisabled || (event.target as Element).closest('[data-point-id],[data-annotation-id],[data-shape-id],.sg-edge')) return;
    event.preventDefault(); closeTooltip(); openTimelineMenu(event.clientX, event.clientY);
  }} onDragOver={event => {
    const target = insertionAt(event);
    if (!target) { setInsertPreview(null); return; }
    event.preventDefault(); event.dataTransfer.dropEffect = "copy"; closeTooltip(); setInsertPreview(target);
    const wrap = wrapper.current; if (wrap) { const rect = wrap.getBoundingClientRect(); if (event.clientX > rect.right - 28) wrap.scrollLeft += 12; if (event.clientX < rect.left + CHART_LABEL + 28) wrap.scrollLeft -= 12; if (event.clientY > rect.bottom - 28) wrap.scrollTop += 12; if (event.clientY < rect.top + HEADER + 20) wrap.scrollTop -= 12; }
  }} onDragLeave={event => { if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node)) setInsertPreview(null); }} onDrop={event => {
    setInsertPreview(null); const target = insertionAt(event);
    if (!target) return;
    event.preventDefault(); event.stopPropagation();
    if (!target.position) { if (onDropMilestone) onDropMilestone(undefined, target.date); else onAddTimelineMilestone?.(target.date); }
    else if (target.tool === "milestone") { if (onDropMilestone) onDropMilestone(target.position.timelineId, target.date); else onAdd(target.position.timelineId, target.date); }
    else if (target.tool === "rectangle") {
      const to = shapePositionAt({ x: Math.min(totalWidth - 8, target.point.x + 180), y: target.point.y + 100 });
      if (to) onAddShape?.(target.position, to);
    }
    else onAddAnnotation?.(target.position);
  }} ref={element => {
    wrapper.current = element;
    measureRef.current?.disconnect();
    if (element) { measureRef.current = new ResizeObserver(entries => setAvailable(entries[0].contentRect.width)); measureRef.current.observe(element); }
  }}>
    <div className="sg-sr-only" aria-live="polite">{announcement}</div>
    {!lanes.length && <div className="sg-empty" onContextMenu={event => { event.preventDefault(); openTimelineMenu(event.clientX, event.clientY); }} />}
    {!!lanes.length && <div className="sg-chart-axis" style={{ width: totalWidth }}><div className="sg-axis-corner" />{ticks.map(tick => <div className={tick.weekend && timeScale === "day" ? "sg-axis-tick is-weekend" : "sg-axis-tick"} key={tick.time} aria-label={tick.title} onPointerEnter={event => showTooltip(event.currentTarget, `tick:${tick.time}`, tick.title)} onPointerLeave={leaveTooltip} style={{ left: x(dateString(tick.time)) }}><span>{tick.group || " "}</span><small>{tick.label}</small></div>)}{showToday && today >= start && today <= end && <div className="sg-today-axis" aria-hidden="true" style={{ left: x(dateString(today)) }}><svg width="54" height={HEADER}><line x1="27" x2="27" y1="8" y2={HEADER} stroke="#4c7fba" strokeWidth="1.2" strokeDasharray="4 5" /></svg><span className="sg-today-tag">Today</span></div>}</div>}
    {!!lanes.length && <svg ref={svgRef} data-testid="schedule-canvas" className="sg-chart" data-time-scale={timeScale} data-date-view={splitTemplateDates ? "split" : "gap"} data-row-height={ROW} data-row-baseline={baseline} width={totalWidth} height={height} aria-label={readOnly ? "Schedule overview chart" : "Planned and actual milestone schedule. Drag planned milestones to connect or move them."} onClickCapture={event => { if (suppressClick.current) { event.stopPropagation(); suppressClick.current = false; } }} onPointerMove={move} onPointerUp={finish} onPointerCancel={() => { gestureRef.current = null; setGesture(null); }} onKeyDown={event => { if (event.key === "Escape") { setKeyboardSource(null); gestureRef.current = null; setGesture(null); setInsertPreview(null); setAnnouncement("连接已取消"); } }} onClick={event => { if (event.target === event.currentTarget) onSelect(null); }}
      >
      <defs><marker id={markerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 L9 5 L1 9 Z" fill="context-stroke" /></marker></defs>
      <rect width={totalWidth} height={height} fill="white" onClick={() => onSelect(null)} />
      {ticks.map(tick => { const px = x(dateString(tick.time)); return <g key={tick.time} data-time-tick={tick.title} aria-hidden="true">
        <line x1={px} x2={px} y1={HEADER} y2={height} stroke="#eef0f3" strokeOpacity={0.8} strokeDasharray="2 5" />
        <text x={px} y={28} textAnchor="middle" className="sg-year">{tick.group}</text>
        <text x={px} y={51} textAnchor="middle" className="sg-month">{tick.label}</text>
      </g>; })}
      <line x1={0} x2={totalWidth} y1={HEADER} y2={HEADER} stroke="#ededf0" />
      {lanes.map((lane, index) => {
        return <g key={lane.id}>
          <rect x={CHART_LABEL} y={HEADER + index * ROW} width={width} height={ROW} fill="transparent" onDoubleClick={event => { if (structureDisabled) return; const p = local(event as unknown as PointerEvent); onAdd(lane.id, dateAt(p.x)); }} />
        </g>;
      })}
      {showToday && today >= start && today <= end && <g data-today-marker={dateString(today)} aria-hidden="true" pointerEvents="none"><line x1={x(dateString(today))} x2={x(dateString(today))} y1={8} y2={height} stroke="#4c7fba" strokeWidth={1.2} strokeDasharray="4 5" /><rect x={x(dateString(today)) - 26} y={8} width={52} height={22} rx={7} fill="#4c7fba" /><text x={x(dateString(today))} y={23} textAnchor="middle" fontSize={11} fontWeight={600} fill="white">Today</text></g>}
      {(sourcePlan.generator.shapes ?? []).map(shape => {
        const first = lanes.findIndex(lane => sameId(lane.id, shape.from.timelineId)), last = lanes.findIndex(lane => sameId(lane.id, shape.to.timelineId));
        if (first < 0 || last < 0) return null;
        const a = { x: x(shape.from.date), y: HEADER + first * ROW + shape.from.offsetY }, b = { x: x(shape.to.date), y: HEADER + last * ROW + shape.to.offsetY };
        return <ScheduleChartShape key={shape.id} shape={shape} box={{ x: Math.min(a.x,b.x), y: Math.min(a.y,b.y), width: Math.max(24,Math.abs(b.x-a.x)), height: Math.max(24,Math.abs(b.y-a.y)) }} disabled={disabled} readOnly={readOnly} local={local} onEdit={() => onEditShape?.(shape.id)} onRemove={() => onRemoveShape?.(shape.id)} onChange={(from, to) => { const start = shapePositionAt(from), end = shapePositionAt(to); if (start && end) onMoveShape?.(shape.id, start, end); }} />;
      })}
      {routedEdges.map(({ edge, focused, segment, crossTimeline, route, path, color, strokeWidth, dash }) => {
        const horizontal = showOffsetDays && segment ? route.slice(1).map((point, i) => ({ from: route[i], to: point }))
          .filter(({ from, to }) => from.y === to.y && from.x !== to.x)
          .sort((left, right) => Math.abs(right.to.x - right.from.x) - Math.abs(left.to.x - left.from.x))[0] : undefined;
        const interval = edge.offset;
        return <g key={edge.id} data-connection-id={edge.id} data-timeline-segment={segment || undefined} data-cross-timeline={crossTimeline} className={`sg-edge${focused ? " is-selected" : ""}`} role={readOnly ? undefined : "button"} tabIndex={readOnly ? -1 : 0} aria-label={`Connection ${findName(edge.source)} to ${findName(edge.target)}, ${interval} days${readOnly ? "" : ". Enter to edit."}`} onClick={event => { if (!structureDisabled) { event.currentTarget.focus(); inspectConnection(edge); } }} onKeyDown={event => { if (structureDisabled) return; if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); event.stopPropagation(); onRemoveConnection?.(edge.id); } else if (event.key === "Enter") inspectConnection(edge); }}>
          <path d={path} fill="none" stroke="transparent" strokeWidth={16} />
          <path data-testid={`arrow-${edge.source}-${edge.target}`} d={path} fill="none" stroke={color} strokeWidth={strokeWidth} strokeDasharray={dash} strokeLinecap="round" markerEnd={crossTimeline ? `url(#${markerId})` : undefined} pointerEvents="none" />
          {horizontal && <text data-offset-days={interval} x={(horizontal.from.x + horizontal.to.x) / 2} y={horizontal.from.y - 7} textAnchor="middle" fontSize={10} fill="#7b808c" stroke="none" pointerEvents="none">{interval}d</text>}
        </g>;
      })}
      <g aria-hidden="true" pointerEvents="none" data-crossing-bridges>{routedEdges.flatMap(({ edge, bridges, color, strokeWidth, dash }) => bridges.map((path,index) => <g key={`${edge.id}:${index}`} data-bridge-edge={edge.id} pointerEvents={readOnly || disabled ? "none" : "stroke"} style={{ cursor: readOnly ? "default" : "pointer" }} onClick={() => inspectConnection(edge)}>
        <path d={path} fill="none" stroke="white" strokeWidth={strokeWidth + 4} strokeLinecap="round" />
        <path d={path} fill="none" stroke={color} strokeWidth={strokeWidth} strokeDasharray={dash} strokeLinecap="round" />
      </g>))}</g>
      {gesture?.moved && (() => {
        const a = positions.get(String(gesture.source)); if (!a) return null;
        const b = gesture.target !== null ? positions.get(String(gesture.target))! : gesture.cursor;
        const preview = bridgedPath(connectionRoute(a, b), visibleEdges.map(item => item.route));
        return <g pointerEvents="none">{preview.bridges.map((path,i) => <path key={i} d={path} fill="none" stroke="white" strokeWidth={6} />)}<path d={preview.path} fill="none" stroke="#2563eb" strokeWidth={1.8} strokeDasharray={gesture.target !== null ? undefined : "4 4"} markerEnd={gesture.target === null || timelineByPoint.get(String(gesture.source)) !== timelineByPoint.get(String(gesture.target)) ? `url(#${markerId})` : undefined} />
          {gesture.target === null && !gesture.linkOnly && <text x={b.x + 12} y={b.y - 15} className="sg-drag-hint">{dateAt(a.x + b.x - gesture.start.x)}</text>}
        </g>;
      })()}
      {splitTemplateDates ? lanes.map((lane, index) => <ScheduleTemplateDateTracks key={lane.id} lane={sourcePlan.timelines.find(item => sameId(item.id, lane.id))!} main={isMain(lane.id)} top={HEADER + index * ROW} labelX={CHART_LABEL - 10} x={x} selected={selected} inspect={inspectPoint} links={sourcePlan.generator.timelineLinks} holidays={sourcePlan.holidays} showOffsetDays={showOffsetDays}
        beginPor={!templateMode && !structureDisabled ? begin : undefined} editKey={!templateMode && !structureDisabled ? pointKey : undefined} readOnlyHints={trackHints} />) : null}
      {lanes.map(lane => {
        if (splitTemplateDates) return null;
        const previous: number[] = [];
        return groupsByLane.get(String(lane.id))!.flatMap(group => {
          const representative = group.find(point => selected !== null && sameId(point.id, selected)) ?? group[0];
          const name = group.map(point => point.name).join('/');
          const labelWidth = Math.min(group.length > 1 ? 320 : 160, Math.max(name.length * 6, 45));
          const px = positions.get(String(representative.id))!.x;
          const xs = group.flatMap(point => { const original = findMilestone(sourcePlan, point.id)!; return original.cwvDate ? [x(original.cwvDate)] : []; });
          const left = Math.min(px, ...xs) - labelWidth / 2, right = Math.max(px, ...xs) + labelWidth / 2;
          let labelRow = previous.findIndex(right => right + 8 < left);
          if (labelRow < 0) labelRow = previous.length;
          labelRow = Math.min(labelRow, 2); previous[labelRow] = right;
          const actualDates = [...new Set(group.flatMap(point => { const original = findMilestone(sourcePlan, point.id)!; return original.cwvDate && milestoneGap(original) ? [original.cwvDate] : []; }))].sort();
          return group.map(point => {
          const position = positions.get(String(point.id))!, active = (selectedEdge === null && selected !== null && sameId(selected, point.id)) || (!!gesture && sameId(gesture.source, point.id)), target = gesture?.target !== null && gesture?.target !== undefined && sameId(gesture.target, point.id);
          const hover = hovered !== null && sameId(hovered, point.id);
          const original = findMilestone(sourcePlan, point.id)!;
          const gap = milestoneGap(original);
          const comparePair = gap !== null && gap !== 0;
          const primary = sameId(point.id, representative.id);
          const actualPeers = group.filter(item => findMilestone(sourcePlan, item.id)?.cwvDate === original.cwvDate);
          const actualRepresentative = actualPeers.find(item => sameId(item.id, representative.id)) ?? actualPeers[0];
          const showActual = comparePair && sameId(point.id, actualRepresentative.id);
          if (!primary && !showActual) return null;
          const gapColor = gap !== null && gap < 0 ? "#238636" : "#b34d51";
          const px = position.x, py = position.y;
          const actualX = original.cwvDate ? x(original.cwvDate) : px;
          const lift = 32 + labelRow * 14 + Math.max(0, actualDates.indexOf(original.cwvDate || '')) * 28, actualY = py - lift;
          const handleX = px + 19;
          const hollow = !original.date;
          const dotColor = point.color || (isMain(lane.id) ? "#686b75" : "#858892");
          const dateLabel = (date: string) => new Date(day(date)).toLocaleDateString("en-US", { month: "numeric", day: "numeric", timeZone: "UTC" });
          const description = (primary ? group : actualPeers).map(item => describePoint(item.id)).join('\n\n');
          return <g key={point.id} data-point-id={point.id} data-date-group={primary && group.length > 1 ? group.map(item => item.id).join('/') : undefined} role={readOnly ? "img" : "button"} tabIndex={0} aria-label={`${lane.name}: ${primary ? name : point.name}, POR ${original.date || "not set"}, CWV ${original.cwvDate || "not entered"}, Gap ${gap === null ? "not available" : signedGap(gap)}${readOnly ? "." : ". Enter to inspect."}`} aria-describedby={tooltip?.key === `point:${point.id}` ? tooltipId : undefined} className={`sg-node${active ? " is-selected" : ""}`} onClick={event => { event.stopPropagation(); if (!readOnly && !disabled) event.currentTarget.focus(); closeTooltip(); inspectPoint(point.id, event.currentTarget, primary ? undefined : actualPeers.map(item => item.id)); }} onPointerDown={event => { if (primary) begin(event, point.id); }} onPointerEnter={event => { if (!readOnly) setHovered(point.id); if (event.pointerType !== "touch") showTooltip(event.currentTarget, `point:${point.id}`, description); }} onPointerLeave={() => { setHovered(null); leaveTooltip(); }} onFocus={event => showTooltip(event.currentTarget, `point:${point.id}`, description)} onBlur={closeTooltip} onKeyDown={event => pointKey(event, point.id, original.date, primary ? undefined : actualPeers.map(item => item.id))}>
            {primary && <><circle cx={px} cy={py} r={22} fill="transparent" />
            {(active || target || hover || (keyboardSource !== null && sameId(keyboardSource, point.id))) && <circle cx={px} cy={py} r={15} fill={target ? "#e1ebff" : "#eff4ff"} />}
            {isMain(lane.id) ? <path data-milestone-dot={point.id} data-date-basis={hollow ? "cwv" : "por"} d={`M${px},${py - 7} l7,7 -7,7 -7,-7 Z`} fill={hollow ? "white" : dotColor} stroke={hollow ? dotColor : "white"} strokeWidth={1.5} /> : <circle data-milestone-dot={point.id} data-date-basis={hollow ? "cwv" : "por"} cx={px} cy={py} r={6} fill={hollow ? "white" : dotColor} stroke={hollow ? dotColor : "white"} strokeWidth={1.5} />}</>}
            {showActual && <g data-gap-pair={point.id} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onClick={event => { event.stopPropagation(); closeTooltip(); inspectPoint(point.id, event.currentTarget, actualPeers.map(item => item.id)); }}>
              <circle cx={actualX} cy={actualY} r={16} fill="transparent" />
              <path data-gap-connector={point.id} d={roundedPath(gapRoute(position, actualX, lift), 4)} fill="none" stroke="#9ca2ae" strokeWidth={1.1} pointerEvents="none" />
              {isMain(lane.id) ? <path data-cwv-dot={point.id} d={`M${actualX},${actualY - 7} l7,7 -7,7 -7,-7 Z`} fill={gapColor} stroke="white" strokeWidth={1.5} /> : <circle data-cwv-dot={point.id} cx={actualX} cy={actualY} r={6} fill={gapColor} stroke="white" strokeWidth={1.5} />}
              <text data-gap-days={gap} x={(px + actualX) / 2} y={actualY - 22} textAnchor="middle" fontSize={11} fontWeight={600} fill={gapColor}>{signedGap(gap!)}</text>
              <text x={actualX} y={actualY + 18} textAnchor="middle" className="sg-date">{dateLabel(original.cwvDate!)}</text>
              {actualDates.length > 1 && <text x={actualX} y={actualY - 37} textAnchor="middle" className="sg-point-name" stroke="white" strokeWidth={3} paintOrder="stroke">{actualPeers.map(item => item.name).join('/')}</text>}
            </g>}
            {primary && <><text data-milestone-name x={px} y={py - 19 - labelRow * 13} textAnchor="middle" className="sg-point-name" fill="#24252b" stroke="white" strokeWidth={3} strokeLinejoin="round" paintOrder="stroke">{group.length === 1 && name.length > 24 ? name.slice(0, 22) + "…" : name}</text>
            <text data-milestone-date x={px} y={py + 20 + labelRow * 10} textAnchor="middle" className="sg-date">{dateLabel(point.date!)}</text></>}
            {primary && !structureDisabled && (active || hover) && <g className="sg-connect-handle" onPointerDown={event => begin(event, point.id, true)} aria-label={`Connect from ${point.name}`}>
              <circle cx={handleX} cy={py} r={7} fill="white" stroke="#a2a6b0" /><path d={`M${handleX - 3},${py} h6 M${handleX},${py - 3} v6`} stroke="#6b7280" strokeWidth={1} />
            </g>}
          </g>;
          });
        });
      })}
      {(sourcePlan.generator.annotations ?? []).map(annotation => {
        const index = lanes.findIndex(lane => sameId(lane.id, annotation.timelineId)); if (index < 0) return null;
        return <ScheduleChartAnnotation key={annotation.id} annotation={annotation} x={annotationX(annotation.date)} y={HEADER + index * ROW + annotation.offsetY} disabled={disabled} readOnly={readOnly} local={local} positionAt={annotationPositionAt} onMove={onMoveAnnotation} onResize={onResizeAnnotation} onEdit={onEditAnnotation} onRemove={onRemoveAnnotation} />;
      })}
      {insertPreview && !structureDisabled && <g data-insert-preview={insertPreview.tool} pointerEvents="none">
        <rect x={CHART_LABEL} y={HEADER + (insertPreview.position ? lanes.findIndex(lane => sameId(lane.id, insertPreview.position!.timelineId)) : lanes.length) * ROW} width={width} height={ROW} fill="#edf3fb" opacity={0.45} />
        <line x1={x(insertPreview.date)} x2={x(insertPreview.date)} y1={HEADER} y2={height} stroke="#7d9fc8" strokeDasharray="4 4" />
        {insertPreview.tool === "milestone" ? <circle cx={x(insertPreview.date)} cy={HEADER + (insertPreview.position ? lanes.findIndex(lane => sameId(lane.id, insertPreview.position!.timelineId)) : lanes.length) * ROW + baseline} r={7} fill="#527caa" /> : <rect x={insertPreview.point.x} y={insertPreview.point.y} width={120} height={38} rx={10} fill="#fff" stroke="#a6bbd5" />}
        <text x={insertPreview.point.x + 12} y={insertPreview.point.y - 12} fontSize={11} fill="#45678f">{!insertPreview.position ? `New timeline · ${insertPreview.date}` : insertPreview.tool === "milestone" ? insertPreview.date : insertPreview.tool === "rectangle" ? "Rectangle frame" : "Text annotation"}</text>
      </g>}
    </svg>}
    {!!lanes.length && <div className="sg-lane-labels" aria-label="Timelines" style={{ height, marginTop: -height }} onContextMenu={event => { event.preventDefault(); openTimelineMenu(event.clientX, event.clientY); }}><div className="sg-lane-label-header" style={{ height: HEADER }} />{lanes.map(lane => {
      const label = isMain(lane.id) && lane.hwConfiguration ? `Main · ${lane.hwConfiguration}` : lane.name;
      const dragging = laneDrag?.moved && sameId(laneDrag.id, lane.id);
      const offset = dragging ? laneDrag.clientY - laneDrag.startY + laneDrag.scrollDelta - (laneDrag.to - laneDrag.from) * ROW : 0;
      return <button type="button" key={lane.id} data-timeline-id={lane.id} aria-label={`${label} timeline`} aria-haspopup="menu" disabled={structureDisabled} onPointerEnter={event => { if (!structureDisabled) showTooltip(event.currentTarget, `lane:${lane.id}`, "Drag to reorder · Right-click for actions · Ctrl/Cmd+C/V to copy/paste"); }} onPointerLeave={leaveTooltip} onFocus={event => { if (!structureDisabled) showTooltip(event.currentTarget, `lane:${lane.id}`, "Drag to reorder · Right-click for actions · Ctrl/Cmd+C/V to copy/paste"); }} onBlur={closeTooltip} className={`sg-lane-label${isMain(lane.id) ? " is-main" : ""}${dragging ? " is-dragging" : ""}`} style={{ height: ROW, "--sg-lane-offset": `${baseline - ROW / 2}px`, transform: dragging ? `translateY(${offset}px)` : undefined } as CSSProperties} onPointerDown={event => beginLane(event, lane.id)} onPointerMove={moveLane} onPointerUp={event => finishLane(event)} onPointerCancel={event => finishLane(event, true)} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); openTimelineMenu(event.clientX, event.clientY, lane.id); }} onKeyDown={event => {
        if (event.key === "Escape") { laneDragRef.current = null; setLaneDrag(null); }
        if (structureDisabled) return;
        if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); event.stopPropagation(); closeTooltip(); onRemoveTimeline(lane.id); return; }
        if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          event.preventDefault(); const index = baseLanes.findIndex(item => sameId(item.id, lane.id)), target = baseLanes[index + (event.key === "ArrowUp" ? -1 : 1)];
          if (target) { onReorderTimeline(lane.id, target.id, event.key === "ArrowDown"); setAnnouncement(`${lane.name} moved ${event.key === "ArrowUp" ? "up" : "down"}`); }
        }
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10") || event.key === "Enter" || event.key === " ") {
          event.preventDefault(); const rect = event.currentTarget.getBoundingClientRect(); openTimelineMenu(rect.left + 15, rect.top + ROW / 2, lane.id);
        }
      }}><span className={isMain(lane.id) ? "sg-diamond" : "sg-lane-dot"} /><span>{label}</span><span className="sg-lane-grip" aria-hidden="true">⠿</span>{splitTemplateDates && TEMPLATE_TRACKS.map(track => <small key={track.name} className="sg-track-label" style={{ top: track.offset }}>{track.name}</small>)}</button>;
    })}</div>}
    {tooltip && !pointChoices && <ApplePopover open id={tooltipId} anchorRef={tooltipAnchor} onClose={closeTooltip} role="tooltip" ariaLabel={tooltip.content} width={220} estimatedHeight={100} className="apple-tooltip"><div className="apple-tooltip-content" onPointerEnter={keepTooltip} onPointerLeave={leaveTooltip}>{tooltip.content}</div></ApplePopover>}
    {pointChoices && <ApplePopover open anchorRef={choiceAnchor} onClose={() => setPointChoices(null)} role="menu" ariaLabel="Choose milestone" width={220} estimatedHeight={pointChoices.length * 40} className="apple-action-menu">{pointChoices.map(id => <button key={id} role="menuitem" onClick={() => { setPointChoices(null); onSelect(id); requestAnimationFrame(() => wrapper.current?.querySelector<SVGGElement>(`[data-point-id="${CSS.escape(String(id))}"]`)?.focus()); }}>{findMilestone(sourcePlan, id)?.name}</button>)}</ApplePopover>}
    {context && <><span ref={contextAnchorRef} aria-hidden="true" style={{ position: "fixed", left: context.x, top: context.y, width: 0, height: 0 }} /><ApplePopover open anchorRef={contextAnchorRef} onClose={() => { setContext(null); if (context.after !== undefined) wrapper.current?.querySelector<HTMLButtonElement>(`[data-timeline-id="${CSS.escape(String(context.after))}"]`)?.focus({ preventScroll: true }); }} role="menu" ariaLabel="Timeline actions" width={220} estimatedHeight={240} className="apple-action-menu">{contextLane && timelineDomain(contextLane) === "Main" && onEditHwTimeline && <>
      <button role="menuitem" onClick={() => { setContext(null); onEditHwTimeline(contextLane.id); }}>Edit HW configuration</button>
    </>}{contextLane && timelineDomain(contextLane) === "SW" && onEditSwTimeline && <button role="menuitem" onClick={() => { setContext(null); onEditSwTimeline(contextLane.id); }}>Edit Region / SW PD</button>}{contextLane && !timelineDomain(contextLane) && onRenameTimeline && <button role="menuitem" onClick={() => { setContext(null); onRenameTimeline(contextLane.id); }}>Rename timeline</button>}{contextLane && onHideTimeline && <button role="menuitem" onClick={() => { setContext(null); onHideTimeline(contextLane.id); }}>Hide timeline</button>}{contextLane && onCopyTimeline && <button role="menuitem" onClick={() => { setContext(null); onCopyTimeline(contextLane.id); }}>Copy timeline</button>}<button role="menuitem" onClick={() => { const after = context.after; setContext(null); onAddTimeline(after); }}>＋ {context.after === undefined ? "Add timeline" : "Add timeline below"}</button>{context.after !== undefined && (allowRemoveMain || !isMain(context.after)) && <button role="menuitem" className="sg-remove" onClick={() => { const id = context.after!; setContext(null); onRemoveTimeline(id); }}>Remove this timeline</button>}</ApplePopover></>}
  </div>;
  function findName(id: Id) { return milestoneLabel(plan, id); }
}
