"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowCounterClockwise, ArrowClockwise, ArrowRight, CalendarBlank, CalendarDots, CaretDown, Check, FloppyDisk, LinkSimple, MapPin, Minus, Plus, Trash, X } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "framer-motion";
import AppleSelect from "@/components/AppleSelect";
import AppleDatePicker from "@/components/AppleDatePicker";
import ApplePopover from "@/components/ApplePopover";
import ScheduleMilestoneDetails from "@/components/ScheduleMilestoneDetails";
import ScheduleMilestoneNamePicker from "@/components/ScheduleMilestoneNamePicker";
import ScheduleGeneratorChart from "@/components/ScheduleGeneratorChart";
import ScheduleGeneratorProjectPicker from "@/components/ScheduleGeneratorProjectPicker";
import ScheduleGeneratorTemplatePicker from "@/components/ScheduleGeneratorTemplatePicker";
import ScheduleGeneratorColor from "@/components/ScheduleGeneratorColor";
import SwTimelineFields from "@/components/SwTimelineFields";
import ScheduleInsertTools from "@/components/ScheduleInsertTools";
import { saveAnnotation, removeAnnotation, saveShape, removeShape, type AnnotationPosition } from "@/lib/schedule-annotations";
import { ScheduleBorderControls, ScheduleTextControls } from "@/components/ScheduleDecorationControls";
import type { ScheduleAnnotation, ScheduleShape } from "@/lib/schedule-generator-model";
import { copyTimeline, pasteTimeline, setTimelineVisibility, type TimelineClipboard } from "@/lib/schedule-timeline-copy";
import { assertRequiredScheduleDomains, addHwConfiguration, editHwConfiguration, isPrimaryHw, addSwTimelines, updateSwTimeline, renameCustomTimeline, requiredScheduleDomains, projectStandardFields, timelineCategory, timelineDomain, findStandard, type ScheduleConflict } from "@/lib/project-schedule";
import type { ProductCategory } from "@/lib/schedule-product-category";
import { isMainTimeline, validateMilestoneName, recordActualDate, allMilestones, changedPoints, connectPoints, copyPlan, day, emptyPlan, findMilestone, addTimeline, reorderTimeline, insertMilestone, movePoint, milestoneLabel, readPlan, recalculate, removePoint, removeTimeline, scheduleConnections, setConnectionStyle, reverseTimelineSegment, removeConnection, offsetDate, sameId, shiftScheduleStart, type Id, type Plan } from "@/lib/schedule-generator-model";
import { selfTemplateSavePlan, moveTemplatePoint, shiftTemplateStart, templateDraft, templateKey, type ScheduleTemplate, type TemplateDateBasis } from "@/lib/schedule-templates";
import type { TimeScale } from "@/lib/schedule-generator-time-scale";
import { catalogFromFields, copyStandardFields, DEFAULT_STANDARD_FIELDS, validateStandardFields, type StandardCatalog, type StandardFields } from "@/lib/standard-milestone-library";
import "./ScheduleGenerator.css";

type Loaded = { gantt_json: string };
type Preview = { plan: Plan; label: string };
type Dialog = { kind: "lane" | "point" | "insert" | "hw" | "sw" | "new-point" | "rename"; lane?: Id; date?: string; edgeId?: string; timelineOnly?: boolean; paste?: TimelineClipboard; name?: string; error?: string; timelineName?: string };
type DeleteTarget = { kind: "milestone" | "timeline" | "text annotation" | "frame" | "connection"; id: Id; name: string };
async function rpc<T>(action: string, ...args: unknown[]): Promise<T> {
  const response = await fetch("/api/schedule-generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, args }), credentials: "same-origin" });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "操作失败，请重试");
  return payload.result as T;
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const failure = (error: unknown) => error instanceof Error ? error.message : "操作失败，请重试";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });

type Published = { plan: Plan | null; version: number; canEdit: boolean; category: ProductCategory | null; conflicts: ScheduleConflict[]; library: { fields: StandardFields; catalog: StandardCatalog; version: number } };
export default function ScheduleGeneratorWorkspace({ initialProject }: { initialProject?: string } = {}) {
  const [plan, setPlan] = useState<Plan>(emptyPlan);
  const planRef = useRef(plan);
  const [templates, setTemplates] = useState<ScheduleTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [selected, setSelected] = useState<Id | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [saved, setSaved] = useState(() => JSON.stringify(emptyPlan()));
  const [history, setHistory] = useState<Plan[]>([]);
  const [future, setFuture] = useState<Plan[]>([]);
  const [error, setError] = useState("");
  const [templateWarning, setTemplateWarning] = useState("");
  const [startDate, setStartDate] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [todayRequest, setTodayRequest] = useState(0);
  const [timeScale, setTimeScale] = useState<TimeScale>("month");
  const [showOffsetDays, setShowOffsetDays] = useState(false);
  const scaleId = useId();
  const reducedMotion = useReducedMotion();
  const exportRef = useRef<HTMLButtonElement>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const hiddenRef = useRef<HTMLButtonElement>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const timelineClipboard = useRef<TimelineClipboard | null>(null);
  const [clipboardAnnouncement, setClipboardAnnouncement] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [annotationDraft, setAnnotationDraft] = useState<(ScheduleAnnotation & { error?: string }) | null>(null);
  const [shapeDraft, setShapeDraft] = useState<(ScheduleShape & { error?: string }) | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [conflict, setConflict] = useState(false);
  const [comparisonNotice, setComparisonNotice] = useState(false);
  const [newScheduleNotice, setNewScheduleNotice] = useState(false);
  const [templateSource, setTemplateSource] = useState<ScheduleTemplate | null>(null);
  const [templateBasis, setTemplateBasis] = useState<TemplateDateBasis>("POR");
  const templateBaseline = useRef("");
  const templateSnapshot = useRef<{ project: string; plan: Plan; version: number } | null>(null);
  const preserveDraft = useRef(false);
  const template = templateSource ? templateKey(templateSource) : "";
  const templateProject = templateSource?.kind === "project" ? templateSource.project : undefined;
  const svgRef = useRef<SVGSVGElement>(null);
  const holidayRef = useRef<HTMLButtonElement>(null);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [overviewVersion, setOverviewVersion] = useState<number | null>(null);
  const [versionProject, setVersionProject] = useState("");
  const [standardFields, setStandardFields] = useState<StandardFields>(() => copyStandardFields(DEFAULT_STANDARD_FIELDS));
  const [catalog, setCatalog] = useState<StandardCatalog>(() => catalogFromFields(DEFAULT_STANDARD_FIELDS));
  const [libraryVersion, setLibraryVersion] = useState<number | null>(null);
  const [productClass, setProductClass] = useState<ProductCategory | null>(null);
  const [laneKind, setLaneKind] = useState("Other");
  const [swRegions, setSwRegions] = useState<string[]>(["ROW"]), [swPd, setSwPd] = useState<string[]>([]);
  const [historicalConflicts, setHistoricalConflicts] = useState<ScheduleConflict[]>([]);

  
  const dirty = !loading && JSON.stringify(plan) !== saved;
  const display = preview?.plan ?? plan;
  const point = selected === null ? undefined : findMilestone(display, selected);
  const connections = scheduleConnections(display);
  const edge = connections.find(item => item.id === selectedEdge);
  const changed = preview ? changedPoints(plan, preview.plan) : [];
  const pointLane = point && display.timelines.find(lane => lane.milestones.some(item => sameId(item.id, point.id)));
  const dialogLane = dialog && dialog.kind !== "lane" && dialog.kind !== "hw" && dialog.kind !== "new-point" ? plan.timelines.find(lane => sameId(lane.id, dialog.lane ?? plan.timelines[0]?.id ?? "")) : undefined;
  const projectBound = Boolean(initialProject || plan.settings.roadmapProject);
  const canAddHw = plan.timelines.some(isPrimaryHw);
  const dialogCategory = projectBound && dialogLane ? timelineCategory(dialogLane, productClass) : null;
  const dialogOpen = dialog !== null || newScheduleNotice;
  const deletionOpen = deleteTarget !== null;

  function sync(next: Plan) {
    planRef.current = next; setPlan(next);
    const first = (next.timelines.find(lane => lane.isMain) ?? next.timelines[0])?.milestones.filter(point => point.date).sort((a,b) => day(a.date!) - day(b.date!))[0];
    setStartDate(String(next.settings.startDate || first?.date || today()));
  }
  function initialize(next: Plan, clean = true) {
    preserveDraft.current = false;
    timelineClipboard.current = null; templateSnapshot.current = null; setHiddenOpen(false); setClipboardAnnouncement(""); setAnnotationDraft(null); setShapeDraft(null);
    sync(next); setSaved(clean ? JSON.stringify(next) : ""); setHistory([]); setFuture([]); setPreview(null); setSelectedEdge(null); setInspecting(false);
    const focal = allMilestones(next).find(item => /DVT1/i.test(item.name));
    setSelected(focal?.id ?? null);
    setShowOffsetDays(next.settings.showOffsetDays === true);
    if (["month", "week", "day"].includes(String(next.settings.timeScale))) setTimeScale(next.settings.timeScale as TimeScale);
  }
  function newSchedule() {
    if (initialProject || loading || busy || !canEdit) return;
    initialize(emptyPlan());
    setTemplateSource(null); setTemplateBasis("POR"); templateBaseline.current = "";
    setOverviewVersion(null); setVersionProject(""); setProductClass(null); setHistoricalConflicts([]);
    setTimeScale("month"); setShowAll(false); setZoom(1); setTodayRequest(0);
    setDialog(null); setDeleteTarget(null); setConflict(false); setComparisonNotice(false);
    setHolidayOpen(false); setExportOpen(false); setError(""); setNewScheduleNotice(false);
  }
  const commit = useCallback((next: Plan) => {
    if (next === planRef.current) return;
    const before = planRef.current;
    setHistory(previous => [...previous.slice(-39), before]); setFuture([]);
    planRef.current = next; setPlan(next); setPreview(null); setError("");
    if (next.settings.startDate) setStartDate(String(next.settings.startDate));
  }, []);
  const copyLane = useCallback((id: Id) => {
    if (!canEdit || busy || preview) return;
    timelineClipboard.current = copyTimeline(planRef.current, id);
    setClipboardAnnouncement(`${timelineClipboard.current.lane.name} copied. Press Ctrl+V or Command+V to paste it.`);
    requestAnimationFrame(() => Array.from(document.querySelectorAll<HTMLButtonElement>(".sg-workspace [data-timeline-id]")).find(button => sameId(button.dataset.timelineId!, id))?.focus());
  }, [canEdit, busy, preview]);
  const pasteLane = useCallback((after?: Id) => {
    if (!canEdit || busy || preview || !timelineClipboard.current) return;
    const clip = timelineClipboard.current, domain = timelineDomain(clip.lane);
    if (domain === "Main" || domain === "SW") {
      if (domain === "SW") { setSwRegions([String(clip.lane.swRegion ?? "ROW")]); setSwPd([...(clip.lane.swPd as string[] ?? [])]); }
      setDialog({ kind: domain === "Main" ? "hw" : "sw", paste: clip, lane: after, name: "" });
      return;
    }
    const result = pasteTimeline(planRef.current, clip, after);
    commit(result.plan); setSelected(null); setSelectedEdge(null); setInspecting(false);
    setClipboardAnnouncement("Independent timeline pasted.");
    requestAnimationFrame(() => Array.from(document.querySelectorAll<HTMLButtonElement>(".sg-workspace [data-timeline-id]")).find(button => sameId(button.dataset.timelineId!, result.id))?.focus());
  }, [canEdit, busy, preview, commit]);
  const undo = useCallback(() => {
    if (preview) { setPreview(null); return; }
    if (!history.length) return;
    const next = history.at(-1)!, before = planRef.current;
    setFuture(items => [...items, before]); setHistory(items => items.slice(0, -1)); sync(next); setSelectedEdge(null); setAnnotationDraft(null); setShapeDraft(null);
  }, [history, preview]);
  const redo = useCallback(() => {
    if (!future.length) return;
    const before = planRef.current;
    setHistory(items => [...items, before]); sync(future.at(-1)!); setFuture(items => items.slice(0, -1)); setSelectedEdge(null); setAnnotationDraft(null); setShapeDraft(null);
  }, [future]);
  const tryAction = (fn: () => void) => { try { setError(""); fn(); } catch (err) { setError(failure(err)); } };

  async function readTemplates(): Promise<{ templates: ScheduleTemplate[]; warning?: string }> {
    const response = await fetch("/api/schedule-templates", { cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Unable to load schedule templates.");
    return body;
  }
  function refreshTemplates() {
    void readTemplates().then(body => { setTemplates(body.templates); setTemplateWarning(body.warning || ""); }).catch(err => setError(failure(err)));
  }
  async function readPublished(project: string, signal?: AbortSignal): Promise<Published> {
    const response = await fetch(`/api/schedule-overview?project=${encodeURIComponent(project)}&context=generator`, { cache: "no-store", signal });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || "Unable to load Schedule overview.");
    return body;
  }
  function applyPublished(project: string, body: Published) {
    const next = body.plan ? readPlan(body.plan) : emptyPlan();
    next.settings.roadmapProject = project;
    initialize(next); setOverviewVersion(body.version); setVersionProject(project); setCanEdit(body.canEdit); setTemplateSource(null);
    setProductClass(body.category); setHistoricalConflicts(body.conflicts);
    setStandardFields(body.library.fields); setCatalog(body.library.catalog); setLibraryVersion(body.library.version);
  }
  useEffect(() => {
    let cancelled = false;
    if (initialProject) {
      readPublished(initialProject).then(body => { if (!cancelled) applyPublished(initialProject, body); })
        .catch(err => { if (!cancelled) setError(failure(err)); }).finally(() => { if (!cancelled) setLoading(false); });
      readTemplates().then(body => { if (!cancelled) { setTemplates(body.templates); setTemplateWarning(body.warning || ""); } }).catch(err => { if (!cancelled) setError(failure(err)); });
    } else {
      Promise.allSettled([readTemplates(), fetch("/api/me?page=toolbox-schedule-generate").then(r => r.json())]).then(([list, access]) => {
        if (cancelled) return;
        if (list.status === "fulfilled") { setTemplates(list.value.templates); setTemplateWarning(list.value.warning || ""); } else setError(failure(list.reason));
        if (access.status === "rejected") throw access.reason;
        setCanEdit(access.value.canEdit === true);
        initialize(emptyPlan()); setTemplateSource(null);
      }).catch(err => { if (!cancelled) setError(failure(err)); }).finally(() => { if (!cancelled) setLoading(false); });
    }
    return () => { cancelled = true; };
    // A different workspace project mounts a fresh editor; template changes are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProject]);
  useEffect(() => {
    // A project snapshot already includes the shared field library.
    if (initialProject) return;
    const controller = new AbortController();
    fetch("/api/schedule-standard-fields", { cache: "no-store", signal: controller.signal })
      .then(async response => { if (!response.ok) return; const body = await response.json(); setStandardFields(validateStandardFields(body.fields)); setCatalog(body.catalog); setLibraryVersion(body.version); })
      .catch(() => {});
    return () => controller.abort();
  }, [initialProject]);
  function changeProject(project: string) {
    const current = planRef.current;
    if (project === (current.settings.roadmapProject ?? "")) return;
    if (current.settings.roadmapProject && !templateSource) {
      if ((dirty || preview) && !window.confirm("Discard the current project's unsaved schedule changes?")) return;
      const next = emptyPlan();
      next.settings.roadmapProject = project;
      initialize(next);
      setProductClass(null); setHistoricalConflicts([]); setError("");
    } else {
      preserveDraft.current = !current.settings.roadmapProject && current.timelines.length > 0 && !templateSource;
      const next = copyPlan(current); next.settings.roadmapProject = project; commit(next);
    }
    setOverviewVersion(null); setVersionProject("");
  }
  const destination = String(plan.settings.roadmapProject ?? "");
  const projectDates = Boolean(destination && !templateSource && !initialProject);
  useEffect(() => {
    if (initialProject || loading) return;
    if (!destination) return;
    const controller = new AbortController();
    readPublished(destination, controller.signal).then(body => {
      if (controller.signal.aborted) return;
      if (!templateSource && !preserveDraft.current) applyPublished(destination, body);
      else { setOverviewVersion(templateSnapshot.current?.project === destination ? templateSnapshot.current.version : body.version); setVersionProject(destination); setProductClass(body.category); setHistoricalConflicts(body.conflicts); setCatalog(body.library.catalog); setStandardFields(body.library.fields); setLibraryVersion(body.library.version); commit(projectStandardFields(planRef.current, body.library.catalog, body.category, !preserveDraft.current)); }
    })
      .catch(err => { if (!controller.signal.aborted) setError(failure(err)); });
    return () => controller.abort();
    // Only a destination change loads a project; local draft edits never reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination, loading, initialProject]);
  useEffect(() => {
    const project = initialProject || destination;
    if (!project || dirty || busy || loading || templateSource || dialogOpen) return;
    const controller = new AbortController();
    let refreshing = false;
    let refreshedAt = Date.now();
    const refresh = () => {
      if (refreshing || Date.now() - refreshedAt < 30_000) return;
      refreshing = true;
      void readPublished(project, controller.signal).then(body => { if (!controller.signal.aborted) applyPublished(project, body); })
        .catch(err => { if (!controller.signal.aborted) setError(failure(err)); })
        .finally(() => { refreshing = false; refreshedAt = Date.now(); });
    };
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
    // Never refresh over an unsaved draft or an open milestone dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProject, destination, dirty, busy, loading, templateSource, dialogOpen]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (newScheduleNotice) { if (event.key === "Escape") setNewScheduleNotice(false); return; }
      if (comparisonNotice) { if (event.key === "Escape") setComparisonNotice(false); return; }
      if (deletionOpen) { if (event.key === "Escape") setDeleteTarget(null); return; }
      if ((event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true]")) return;
      if (!dialogOpen && !deletionOpen && !conflict && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && (event.target as HTMLElement)?.closest(".sg-workspace")) {
        const laneId = (event.target as HTMLElement).closest<HTMLElement>("[data-timeline-id]")?.dataset.timelineId;
        if (event.key.toLowerCase() === "c" && laneId !== undefined && canEdit && !busy && !preview) { event.preventDefault(); copyLane(laneId); return; }
        if (event.key.toLowerCase() === "v" && timelineClipboard.current && canEdit && !busy && !preview) { event.preventDefault(); pasteLane(laneId); return; }
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      if (event.key === "Escape") { setPreview(null); setDialog(null); setAnnotationDraft(null); setShapeDraft(null); }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [undo, redo, deletionOpen, comparisonNotice, newScheduleNotice, dialogOpen, conflict, canEdit, busy, preview, copyLane, pasteLane]);

  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLElement>(".sg-change-preview")?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, [preview]);
  useEffect(() => {
    if (!dialogOpen && !conflict && !deletionOpen && !comparisonNotice) return;
    const previous = document.activeElement as HTMLElement | null;
    const modal = document.querySelector<HTMLElement>(deletionOpen ? '[aria-labelledby="sg-delete-title"]' : ".sg-dialog");
    const controls = () => Array.from(modal?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not([type=hidden]):not(:disabled),textarea') ?? []);
    (modal?.querySelector<HTMLElement>("input:not([type=hidden])") ?? controls()[0])?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = controls(), first = items[0], last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", trap);
    return () => { document.removeEventListener("keydown", trap); previous?.focus(); };
  }, [dialogOpen, conflict, deletionOpen, comparisonNotice]);

  async function loadTemplate(key: string, basis: TemplateDateBasis = templateBasis) {
    if (initialProject) return;
    const source = templates.find(item => templateKey(item) === key); if (!source || busy) return;
    const project = String(planRef.current.settings.roadmapProject ?? "");
    if ((preview || dirty && JSON.stringify(planRef.current) !== templateBaseline.current) && !window.confirm("当前有未保存更改，是否放弃并打开另一个排期？")) return;
    setBusy(true); setError("");
    try {
      let input;
      let category = productClass;
      let templateLibrary: Published["library"] | undefined;
      let snapshot: typeof templateSnapshot.current = null;
      if (source.kind === "project") {
        const published = await readPublished(source.project);
        if (!published.plan) throw new Error("This project has no saved schedule. Choose another template.");
        input = published.plan;
        snapshot = { project: source.project, plan: copyPlan(published.plan), version: published.version };
        templateLibrary = published.library;
        if (!project) category = published.category;
      } else {
        const loaded = await rpc<Loaded>("loadGanttProject", source.id);
        input = JSON.parse(loaded.gantt_json);
        if (!project) category = input.settings?.productCategory === "Phone" || input.settings?.productCategory === "IoT" ? input.settings.productCategory : null;
      }
      const next = projectStandardFields(templateDraft(input, project, source.kind === "project" ? source.project : undefined, basis), templateLibrary?.catalog ?? catalog, category, !!project);
      setProductClass(category);
      if (templateLibrary) { setCatalog(templateLibrary.catalog); setStandardFields(templateLibrary.fields); setLibraryVersion(templateLibrary.version); }
      initialize(next, false); setTemplateSource(source); setTemplateBasis(basis); templateBaseline.current = JSON.stringify(next);
      templateSnapshot.current = snapshot;
      if (snapshot?.project === project) { setOverviewVersion(snapshot.version); setVersionProject(project); }
    } catch (err) { setError(failure(err)); } finally { setBusy(false); }
  }
  function connect(source: Id, target: Id) {
    tryAction(() => {
      const next = connectPoints(planRef.current, source, target);
      commit(next);
      const created = next.generator.connections.find(item => sameId(item.source, source) && sameId(item.target, target));
      setSelectedEdge(created?.id ?? null); setSelected(target); setInspecting(true);
    });
  }
  function previewMove(id: Id, date: string) {
    tryAction(() => {
      const next = initialProject ? movePoint(planRef.current, id, date) : moveTemplatePoint(planRef.current, id, date);
      if (!changedPoints(planRef.current, next).length) return;
      setSelected(id); setSelectedEdge(null); setPreview({ plan: next, label: `${findMilestone(next, id)?.name} · ${date}` });
    });
  }
  function addDefaultMilestone(laneId: Id | undefined, date: string) {
    if (!canEdit || busy || preview) return;
    tryAction(() => {
      let next = copyPlan(planRef.current);
      if (laneId === undefined) {
        let name = "Timeline", suffix = 2;
        while (next.timelines.some(lane => lane.name === name)) name = `Timeline ${suffix++}`;
        laneId = crypto.randomUUID(); next = addTimeline(next, laneId, name);
        next.timelines.find(lane => sameId(lane.id, laneId!))!.isMain = false;
      }
      const lane = next.timelines.find(lane => sameId(lane.id, laneId!)); if (!lane) return;
      const category = projectBound ? timelineCategory(lane, productClass) : null;
      if (projectBound && timelineDomain(lane) === "SW" && !category) throw new Error("Set the project's Product Family in Roadmap first.");
      const field = category ? catalog[category].find(field => !field.retired && !lane.milestones.some(point => point.standardFieldId === field.id && !point.scheduleExcluded && !point.standardHidden && (point.date || point.cwvDate))) : undefined;
      if (category && !field) throw new Error("All standard fields are already included in this timeline.");
      const existing = field && lane.milestones.find(point => point.standardFieldId === field.id);
      const id = existing?.id ?? crypto.randomUUID();
      if (existing) { existing.scheduleExcluded = false; existing.standardHidden = false; existing.visible = true; existing.date = date; }
      else lane.milestones.push({ id, name: field?.name ?? "Milestone", ...(field ? { standardFieldId: field.id } : {}), date, deps: [], visible: true });
      if (field) next = projectStandardFields(next, catalog, productClass, projectBound);
      commit(next); setSelected(id); setSelectedEdge(null); setInspecting(true); setAnnotationDraft(null); setShapeDraft(null);
    });
  }
  function openAnnotation(annotation: ScheduleAnnotation) {
    setAnnotationDraft({ ...annotation }); setShapeDraft(null); setSelected(null); setSelectedEdge(null); setInspecting(false);
  }
  function openShape(shape: ScheduleShape) {
    setShapeDraft(structuredClone(shape)); setAnnotationDraft(null); setSelected(null); setSelectedEdge(null); setInspecting(false);
  }
  function addAnnotation(position: AnnotationPosition) {
    if (!canEdit || busy || preview) return;
    const annotation: ScheduleAnnotation = { ...position, id: crypto.randomUUID(), text: "Text" };
    commit(saveAnnotation(planRef.current, annotation)); openAnnotation(annotation);
  }
  function updateAnnotationDraft(changes: Partial<Pick<ScheduleAnnotation, "text" | "style">>) {
    if (!annotationDraft || !canEdit || busy || preview) return;
    const current = planRef.current.generator.annotations?.find(item => item.id === annotationDraft.id); if (!current) return;
    const draft = { ...annotationDraft, ...changes, error: undefined }; setAnnotationDraft(draft);
    const next = saveAnnotation(planRef.current, { ...current, text: draft.text.trim() ? draft.text : current.text, style: draft.style });
    if (JSON.stringify(next) !== JSON.stringify(planRef.current)) commit(next);
  }
  function updateShapeDraft(style: ScheduleShape["style"]) {
    if (!shapeDraft || !canEdit || busy || preview) return;
    const current = planRef.current.generator.shapes?.find(item => item.id === shapeDraft.id); if (!current) return;
    setShapeDraft({ ...current, style, error: undefined }); commit(saveShape(planRef.current, { ...current, style }));
  }
  function validDecorationDraft() {
    if (annotationDraft && !annotationDraft.text.trim()) { setAnnotationDraft({ ...annotationDraft, error: "Enter 1–1000 characters." }); return false; }
    return true;
  }
  function moveAnnotation(id: string, position: AnnotationPosition) {
    if (!canEdit || busy || preview) return;
    const annotation = planRef.current.generator.annotations?.find(item => item.id === id);
    if (annotation) tryAction(() => commit(saveAnnotation(planRef.current, { ...annotation, ...position })));
  }
  function resizeAnnotation(id: string, size: { width: number; height: number }) {
    if (!canEdit || busy || preview) return;
    const annotation = planRef.current.generator.annotations?.find(item => item.id === id);
    if (annotation) tryAction(() => commit(saveAnnotation(planRef.current, { ...annotation, ...size })));
  }
  function submitAnnotation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!annotationDraft || !canEdit || busy || preview) return;
    if (validDecorationDraft()) setAnnotationDraft(null);
  }
  function addShape(from: AnnotationPosition, to: AnnotationPosition) {
    if (!canEdit || busy || preview) return;
    tryAction(() => {
      const shape: ScheduleShape = { id: crypto.randomUUID(), from, to };
      commit(saveShape(planRef.current, shape)); openShape(shape);
      requestAnimationFrame(() => document.querySelector<SVGGElement>(`[data-shape-id="${shape.id}"]`)?.focus());
    });
  }
  function moveShape(id: string, from: AnnotationPosition, to: AnnotationPosition) {
    if (!canEdit || busy || preview) return;
    const shape = planRef.current.generator.shapes?.find(item => item.id === id);
    if (shape) tryAction(() => commit(saveShape(planRef.current, { ...shape, from, to })));
  }
  function remove(id: Id) {
    if (!canEdit || busy || preview) return;
    const point = findMilestone(planRef.current, id);
    if (point) setDeleteTarget({ kind: "milestone", id, name: point.name });
  }
  function requestDecorationDelete(kind: "text annotation" | "frame", id: string) {
    if (!canEdit || busy || preview) return;
    const item = kind === "frame" ? planRef.current.generator.shapes?.find(item => item.id === id) : planRef.current.generator.annotations?.find(item => item.id === id);
    if (item) setDeleteTarget({ kind, id, name: "text" in item ? item.text : "Rectangle frame" });
  }
  function requestConnectionDelete(id: string) {
    if (!canEdit || busy || preview) return;
    const connection = scheduleConnections(planRef.current).find(item => item.id === id);
    if (connection) setDeleteTarget({ kind: "connection", id, name: `${milestoneLabel(planRef.current, connection.source)} → ${milestoneLabel(planRef.current, connection.target)}` });
  }
  function confirmDelete() {
    if (!deleteTarget || !canEdit || busy || preview) return;
    tryAction(() => {
      if (deleteTarget.kind === "connection") {
        const connection = scheduleConnections(planRef.current).find(item => item.id === deleteTarget.id);
        if (connection) commit(removeConnection(planRef.current, connection));
        setSelectedEdge(null); setDeleteTarget(null); return;
      }
      if (deleteTarget.kind === "text annotation" || deleteTarget.kind === "frame") {
        commit(deleteTarget.kind === "frame" ? removeShape(planRef.current, String(deleteTarget.id)) : removeAnnotation(planRef.current, String(deleteTarget.id)));
        if (deleteTarget.kind === "frame") setShapeDraft(null); else setAnnotationDraft(null);
        setSelected(null); setSelectedEdge(null); setInspecting(false); setDeleteTarget(null);
        return;
      }
      const lane = planRef.current.timelines.find(lane => sameId(lane.id, deleteTarget.id));
      const domain = lane && timelineDomain(lane);
      if (projectBound && deleteTarget.kind === "timeline" && domain && requiredScheduleDomains(productClass).includes(domain)) throw new Error(`${requiredScheduleDomains(productClass).join(", ")} timelines are required. Trim their fields instead.`);
      const point = findMilestone(planRef.current, deleteTarget.id);
      if (deleteTarget.kind === "milestone" && point?.standardFieldId) {
        const next = copyPlan(planRef.current); findMilestone(next, point.id)!.scheduleExcluded = true;
        commit(projectStandardFields(next, catalog, productClass, projectBound));
      } else commit(deleteTarget.kind === "timeline" ? removeTimeline(planRef.current, deleteTarget.id, !projectBound) : removePoint(planRef.current, deleteTarget.id));
      setSelected(null); setSelectedEdge(null); setInspecting(false); setDeleteTarget(null);
    });
  }
  async function save() {
    if (!validDecorationDraft()) return;
    if (historicalConflicts.length) { setError("Historical schedule conflicts require review before saving."); return; }
    if (libraryVersion === null) { setError("Wait for the standard field library to load."); return; }
    if (!initialProject && !projectDates && templateBasis === "POR/CWV") { setComparisonNotice(true); return; }
    const project = initialProject || String(planRef.current.settings.roadmapProject ?? "");
    if (!project) { setError("Choose a Roadmap project before saving."); return; }
    try { assertRequiredScheduleDomains(planRef.current, productClass); }
    catch (err) { setError(failure(err)); return; }
    if (busy || preview || !canEdit || overviewVersion === null || versionProject !== project) return;
    const snapshot = templateSnapshot.current?.project === project ? selfTemplateSavePlan(planRef.current, templateSnapshot.current.plan, templateBasis) : copyPlan(planRef.current);
    snapshot.settings.roadmapProject = project; snapshot.settings.startDate = startDate; snapshot.settings.timeScale = timeScale; snapshot.settings.showOffsetDays = showOffsetDays;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/schedule-overview?context=generator", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, plan: snapshot, version: overviewVersion, templateProject, libraryVersion }) });
      const result = await response.json();
      if (response.status === 409) { setConflict(true); return; }
      if (!response.ok || !result.ok) throw new Error(result.error || "Unable to save Schedule overview.");
      const editorPlan = templateSnapshot.current?.project === project ? { ...copyPlan(planRef.current), settings: { ...snapshot.settings } } : snapshot;
      if (templateSnapshot.current?.project === project) templateSnapshot.current = { project, plan: copyPlan(snapshot), version: result.version };
      sync(editorPlan); setSaved(JSON.stringify(editorPlan)); setOverviewVersion(result.version); refreshTemplates();
    } catch (err) { setError(failure(err)); } finally { setBusy(false); }
  }
  function dialogSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!dialog || !canEdit || busy || preview) return;
    const form = new FormData(event.currentTarget), active = dialog;
    const name = String(form.get("name") ?? "").trim();
    try {
      if (active.kind === "rename") commit(renameCustomTimeline(planRef.current, active.lane!, name));
      else if (active.kind === "new-point") {
        const laneId = crypto.randomUUID(), id = crypto.randomUUID(), date = String(form.get("date") || active.date || today());
        day(date);
        if (!name || name.length > 150) throw new Error("Enter a milestone name of 1–150 characters.");
        const next = addTimeline(planRef.current, laneId, String(form.get("timelineName") ?? ""));
        const lane = next.timelines.find(item => sameId(item.id, laneId))!;
        lane.isMain = false;
        const renamed = renameCustomTimeline(next, laneId, lane.name);
        renamed.timelines.find(item => sameId(item.id, laneId))!.milestones.push({ id, name, date, deps: [], visible: true });
        commit(renamed); setSelected(id); setSelectedEdge(null); setInspecting(false);
      }
      else if (active.kind === "lane" && projectBound && (laneKind === "Camera" || laneKind === "Main")) {
        if (planRef.current.timelines.some(lane => timelineDomain(lane) === laneKind)) throw new Error(`${laneKind} timeline already exists.`);
        const next = copyPlan(planRef.current);
        next.timelines.push({ id: crypto.randomUUID(), name: laneKind, scheduleDomain: laneKind, isMain: laneKind === "Main", milestones: [] });
        commit(projectStandardFields(next, catalog, productClass, false)); setLaneKind("Other");
      }
      else if (active.kind === "lane") {
        if (canAddHw && laneKind === "HW") {
          let next = addHwConfiguration(planRef.current, name, catalog, productClass);
          if (active.lane !== undefined) next = reorderTimeline(next, next.timelines.at(-1)!.id, active.lane, true);
          if (!projectBound && templateProject) next.settings.roadmapProject = templateProject;
          commit(next);
        }
        else if (projectBound && laneKind === "SW") commit(addSwTimelines(planRef.current, swRegions, swPd, productClass, false));
        else {
          const id = crypto.randomUUID(), next = addTimeline(planRef.current, id, name, active.lane);
          if (!projectBound) next.timelines.find(lane => sameId(lane.id, id))!.isMain = false;
          commit(next);
        }
      }
      else if (active.paste && (active.kind === "hw" || active.kind === "sw")) {
        const copy = pasteTimeline(planRef.current, active.paste, active.lane, active.kind === "hw" ? "Main" : "SW");
        const next = active.kind === "hw" ? editHwConfiguration(copy.plan, copy.id, name) : updateSwTimeline(copy.plan, copy.id, swRegions[0], swPd, productClass);
        if (!projectBound && templateProject) next.settings.roadmapProject = templateProject;
        commit(next);
      }
      else if (active.kind === "hw") {
        const next = editHwConfiguration(planRef.current, active.lane!, name);
        if (!projectBound && templateProject) next.settings.roadmapProject = templateProject;
        commit(next);
      }
      else if (active.kind === "sw") commit(updateSwTimeline(planRef.current, active.lane!, swRegions[0], swPd, productClass));
      else {
        const laneId = String(form.get("lane") ?? active.lane ?? plan.timelines[0]?.id ?? "");
        const lane = planRef.current.timelines.find(item => sameId(item.id, laneId))!;
        const group = projectBound ? timelineCategory(lane, productClass) : null;
        if (projectBound && timelineDomain(lane) === "SW" && !group) throw new Error("Set the project's Product Family in Roadmap first.");
        const standard = group ? findStandard(catalog, group, name) : undefined;
        if (group && (!standard || standard.retired)) throw new Error("Choose an active standard field.");
        if (standard && lane.milestones.some(point => point.standardFieldId === standard.id && !point.scheduleExcluded && !point.standardHidden && (point.date || point.cwvDate))) throw new Error("This field is already included in this timeline.");
        const archived = standard && lane.milestones.find(point => point.standardFieldId === standard.id);
        if (archived) {
          const next = copyPlan(planRef.current), restored = findMilestone(next, archived.id)!;
          restored.scheduleExcluded = false;
          if (!restored.date) restored.date = String(form.get("date") || active.date || today());
          commit(projectStandardFields(next, catalog, productClass));
          setSelected(restored.id); setSelectedEdge(null); setDialog(null);
          return;
        }
        const canonical = standard?.name ?? (projectBound ? validateMilestoneName(planRef.current, laneId, name, standardFields.Main) : name.trim()), id = crypto.randomUUID();
        if (active.kind === "insert") {
          const next = insertMilestone(planRef.current, active.edgeId!, laneId, id, canonical, standardFields.Main);
          if (standard) findMilestone(next, id)!.standardFieldId = standard.id;
          commit(next);
          setInspecting(true);
        } else {
          const next = copyPlan(planRef.current), lane = next.timelines.find(item => sameId(item.id, laneId))!;
          lane.milestones.push({ id, name: canonical, ...(standard ? { standardFieldId: standard.id } : {}), date: String(form.get("date") || active.date || today()), deps: [], visible: true });
          commit(next); if (!startDate) setStartDate(String(form.get("date") || active.date || today()));
        }
        setSelected(id); setSelectedEdge(null);
      }
      setDialog(null);
    } catch (err) { setDialog({ ...active, error: failure(err) }); }
  }
  function submitShape(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!shapeDraft || !canEdit || busy || preview) return;
    setShapeDraft(null);
  }
  function exportFile(type: "svg" | "png") {
    const name = `${String(planRef.current.settings.roadmapProject || "Schedule")}-Schedule`;
    const svg = svgRef.current?.cloneNode(true) as SVGSVGElement | undefined;
    if (!svg) return;
    svg.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns", "http://www.w3.org/2000/svg");
    svg.querySelectorAll('[data-insert-preview],[data-export-exclude]').forEach(element => element.remove());
    // The SVG is a live data chart, not a screenshot: exports stay vector-editable.
    const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
    style.textContent = "text{font-family:Arial,sans-serif}.sg-year,.sg-month,.sg-date{fill:#6f7480;font-size:11px}.sg-point-name{font-size:11px;font-weight:500}.sg-connect-handle{display:none}";
    svg.prepend(style);
    svg.querySelectorAll('path[marker-end]').forEach(path => { path.setAttribute('marker-end', 'url(#schedule-generator-arrow)'); });
    const lanes = display.timelines.filter(lane => lane.visible !== false);
    const rowHeight = Number(svg.dataset.rowHeight || 180), rowBaseline = Number(svg.dataset.rowBaseline || 132);
    lanes.forEach((lane, index) => {
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text"); label.textContent = lane.name; label.setAttribute("x", "12"); label.setAttribute("y", String(76 + index * rowHeight + rowBaseline)); label.setAttribute("font-size", "13"); label.setAttribute("dominant-baseline", "central"); svg.append(label);
    });
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" });
    if (type === "svg") { download(blob, `${name}.svg`); return; }
    const url = URL.createObjectURL(blob), image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas"), scale = Math.min(2, 16384 / image.width, 16384 / image.height); canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d"); if (!context) return;
      context.scale(scale, scale); context.fillStyle = "white"; context.fillRect(0, 0, image.width, image.height); context.drawImage(image, 0, 0);
      canvas.toBlob(file => { if (file) download(file, `${name}.png`); }, "image/png"); URL.revokeObjectURL(url);
    };
    image.onerror = () => { URL.revokeObjectURL(url); setError("图片导出失败，请使用 SVG 或 JSON 导出"); }; image.src = url;
  }

  return <div className="workspace-page-frame sg-page">
    <section className="workspace-content-surface sg-workspace" aria-label="Schedule Generator" aria-busy={busy || loading}>
      <p className="sg-sr-only" aria-live="polite">{clipboardAnnouncement}</p>
      <div className="sg-main">
        <header className="sg-toolbar"><div className="sg-toolbar-fields">{initialProject ? <label className="sg-field"><span>Project</span><input aria-label="Project" value={initialProject} readOnly /></label> : <ScheduleGeneratorProjectPicker value={String(plan.settings.roadmapProject ?? "")} disabled={busy || loading || !!preview || !canEdit} onChange={changeProject} />}<ScheduleGeneratorTemplatePicker templates={templates} value={template} disabled={!!initialProject || busy || loading || !!preview || !canEdit} onChoose={key => void loadTemplate(key)} onOpen={refreshTemplates} />{!initialProject && <label className="sg-field"><span>Template dates</span><AppleSelect ariaLabel="Template date basis" value={templateBasis} disabled={busy || loading || !!preview || !canEdit} className="sg-apple-control" options={[{ value: "POR", label: "POR" }, { value: "CWV", label: "CWV" }, { value: "POR/CWV", label: "POR / CWV" }]} onChange={value => { const basis = value as TemplateDateBasis; if (basis === templateBasis) return; if (templateSource) void loadTemplate(template, basis); else setTemplateBasis(basis); }} /></label>}<label className="sg-field sg-start-date"><span>Start date</span><AppleDatePicker calendarOnly ariaLabel="Schedule anchor date" disabled={busy || loading || !!preview || !canEdit} value={String(preview?.plan.settings.startDate || startDate)} onChange={date => { commit(initialProject ? shiftScheduleStart(planRef.current, date) : shiftTemplateStart(planRef.current, date)); setStartDate(date); }} /></label><div className="sg-field sg-holidays sg-toolbar-holidays"><span>Holidays</span><button type="button" ref={holidayRef} className="apple-control sg-holiday-trigger" aria-label="Holidays" aria-describedby="sg-holiday-count" aria-haspopup="dialog" aria-expanded={holidayOpen} onClick={() => setHolidayOpen(value => !value)}><CalendarBlank size={17} /><span id="sg-holiday-count" className="apple-control-value">{display.holidays.filter(h => h.enabled !== false).length} active</span><CaretDown size={12} /></button><ApplePopover open={holidayOpen} anchorRef={holidayRef} onClose={() => setHolidayOpen(false)} ariaLabel="Holidays" width={340} estimatedHeight={400} className="apple-holiday-panel"><fieldset disabled={!canEdit || busy}><p>Calendar days, excluding enabled holidays. Weekends are included.</p>{display.holidays.map((holiday, index) => <div className="sg-holiday" key={index}><label className="sg-check"><input type="checkbox" checked={holiday.enabled !== false} onChange={event => { const next = copyPlan(preview?.plan ?? planRef.current); next.holidays[index].enabled = event.target.checked; setPreview({ plan: recalculate(next), label: "Holiday calendar updated" }); }} /><input className="sg-holiday-name" aria-label={`Holiday ${index + 1} name`} value={holiday.name} onChange={event => { const next = copyPlan(preview?.plan ?? planRef.current); next.holidays[index].name = event.target.value; if (preview) setPreview({ ...preview, plan: next }); else commit(next); }} /></label><div className="sg-date-fields"><AppleDatePicker ariaLabel={`${holiday.name} start`} value={holiday.start} onChange={value => tryAction(() => { const next = copyPlan(preview?.plan ?? planRef.current); next.holidays[index].start = value; if (day(next.holidays[index].end) < day(value)) throw new Error("假期结束日期不能早于开始日期"); setPreview({ plan: recalculate(next), label: "Holiday calendar updated" }); })} /><AppleDatePicker ariaLabel={`${holiday.name} end`} value={holiday.end} onChange={value => tryAction(() => { const next = copyPlan(preview?.plan ?? planRef.current); next.holidays[index].end = value; if (day(value) < day(next.holidays[index].start)) throw new Error("假期结束日期不能早于开始日期"); setPreview({ plan: recalculate(next), label: "Holiday calendar updated" }); })} /></div></div>)}<button className="sg-text-button" onClick={() => { const next = copyPlan(planRef.current); next.holidays.push({ name: "Holiday", start: today(), end: today(), enabled: true }); commit(next); }}>Add holiday</button></fieldset></ApplePopover></div><div className="sg-plan-actions">{!initialProject && <button type="button" className="sg-button" aria-label="New schedule" disabled={loading || busy || !canEdit} onClick={() => { if (dirty || preview) setNewScheduleNotice(true); else newSchedule(); }}><Plus size={16} /><span>New</span></button>}<button className="sg-button sg-primary sg-save" aria-label="Save" disabled={loading || busy || !!preview || !canEdit || !!destination && (overviewVersion === null || versionProject !== destination)} onClick={() => void save()}><FloppyDisk size={16} /><span>Save</span></button></div></div><div className="sg-toolbar-actions">{display.timelines.some(lane => lane.visible === false) && <><button ref={hiddenRef} type="button" className="sg-button" aria-label="Hidden timelines" aria-haspopup="menu" aria-expanded={hiddenOpen} disabled={busy || !!preview || !canEdit} onClick={() => setHiddenOpen(value => !value)}>Hidden ({display.timelines.filter(lane => lane.visible === false).length})<CaretDown size={12} /></button><ApplePopover open={hiddenOpen} anchorRef={hiddenRef} onClose={() => setHiddenOpen(false)} role="menu" ariaLabel="Hidden timelines" width={280} estimatedHeight={240} className="apple-action-menu">{display.timelines.filter(lane => lane.visible === false).map(lane => <button key={lane.id} role="menuitem" onClick={() => { commit(setTimelineVisibility(planRef.current, lane.id, true)); setHiddenOpen(false); }}>Show {lane.name}</button>)}</ApplePopover></>}<div className="sg-time-scale" role="group" aria-label="Date display">{([["month", "Month"], ["week", "Week"], ["day", "Day"]] as const).map(([scale, label]) => <button key={scale} type="button" aria-pressed={timeScale === scale} onClick={() => setTimeScale(scale)}>{timeScale === scale && <motion.span aria-hidden="true" layoutId={`schedule-time-scale-${scaleId}`} className="sg-time-scale-thumb" transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} />}<span className="sg-time-scale-label">{label}</span></button>)}</div>{initialProject && <button type="button" className="sg-icon apple-tooltip-trigger" aria-label="Today" data-tooltip="Go to today" disabled={loading || busy || !display.timelines.some(lane => lane.visible !== false)} onClick={() => setTodayRequest(value => value + 1)}><MapPin size={18} aria-hidden="true" /></button>}<button className="sg-icon apple-tooltip-trigger" aria-label="Undo" data-tooltip="Undo" disabled={!history.length && !preview || !canEdit} onClick={undo}><ArrowCounterClockwise size={18} /></button><button className="sg-icon apple-tooltip-trigger" aria-label="Redo" data-tooltip="Redo" disabled={!future.length || !canEdit} onClick={redo}><ArrowClockwise size={18} /></button><button className={`sg-icon apple-tooltip-trigger${showAll ? " is-active" : ""}`} aria-label="Show all dependencies" aria-pressed={showAll} data-tooltip="Show all dependencies" onClick={() => setShowAll(value => !value)}><LinkSimple size={18} /></button><ScheduleInsertTools disabled={loading || busy || !!preview || !canEdit || !display.timelines.some(lane => lane.visible !== false)} onAdd={tool => { const lane = planRef.current.timelines.find(item => item.visible !== false); if (!lane) return; const date = lane.milestones.find(point => point.date)?.date || startDate || today(); if (tool === "milestone") addDefaultMilestone(lane.id, date); else if (tool === "text") addAnnotation({ timelineId: lane.id, date, offsetY: 20 }); else addShape({ timelineId: lane.id, date, offsetY: 20 }, { timelineId: lane.id, date: offsetDate(date, 30, []), offsetY: 140 }); }} /><button className={`sg-icon apple-tooltip-trigger${showOffsetDays ? " is-active" : ""}`} aria-label="Show all offset days" aria-pressed={showOffsetDays} data-tooltip="show all offset days" onClick={() => setShowOffsetDays(value => !value)}><CalendarDots size={18} /></button><button ref={exportRef} className="sg-button" aria-label="Export" aria-haspopup="menu" aria-expanded={exportOpen} disabled={loading || busy} onClick={() => { if (validDecorationDraft()) setExportOpen(value => !value); }}>Export<CaretDown size={12} /></button><ApplePopover open={exportOpen} anchorRef={exportRef} onClose={() => setExportOpen(false)} role="menu" ariaLabel="Export schedule" width={200} estimatedHeight={150}><button role="menuitem" className="apple-option" onClick={() => { setExportOpen(false); exportFile("svg"); exportRef.current?.focus(); }}>SVG</button><button role="menuitem" className="apple-option" onClick={() => { setExportOpen(false); exportFile("png"); exportRef.current?.focus(); }}>PNG</button></ApplePopover></div></header>
        {templateWarning && <div className="sg-message" role="status"><span>{templateWarning}</span></div>}
        {error && <div className="sg-message is-error" role="alert"><span>{error}</span><button className="sg-icon" aria-label="Dismiss message" onClick={() => setError("")}><X size={14} /></button></div>}
        <div className={`sg-canvas-wrap${preview ? " is-preview" : ""}`}>{loading ? <div className="sg-loading"><CalendarBlank size={26} /><p>Opening your schedule…</p></div> : <ScheduleGeneratorChart allowRemoveMain={!projectBound} disabled={busy || !!preview || !canEdit} plan={display} selected={selected} selectedEdge={selectedEdge} showAll={showAll} showOffsetDays={showOffsetDays} zoom={zoom} timeScale={timeScale} templateMode={!initialProject && !projectDates} splitTemplateDates={projectDates || (!initialProject && templateBasis === "POR/CWV")} showToday={!!initialProject} todayRequest={todayRequest} onSelect={id => { setAnnotationDraft(null); setShapeDraft(null); setSelected(id); setSelectedEdge(null); setInspecting(id !== null); }} onRemoveConnection={requestConnectionDelete} onSelectEdge={connection => { setAnnotationDraft(null); setShapeDraft(null); setSelectedEdge(connection.id); setSelected(connection.target); setInspecting(true); }} onInteractionStart={() => {}} onConnect={connect} onMove={previewMove} onRemove={remove} onRemoveAnnotation={id => requestDecorationDelete("text annotation", id)} onRemoveShape={id => requestDecorationDelete("frame", id)} onAdd={(lane, date) => setDialog({ kind: "point", lane, date })} onDropMilestone={addDefaultMilestone} onAddTimelineMilestone={date => { if (!canEdit || busy || preview) return; let timelineName = "Timeline", suffix = 2; while (planRef.current.timelines.some(lane => lane.name.trim().toLowerCase() === timelineName.toLowerCase())) timelineName = `Timeline ${suffix++}`; setDialog({ kind: "new-point", date, timelineName }); }} onRenameTimeline={id => { if (!canEdit || busy || preview) return; const lane = planRef.current.timelines.find(item => sameId(item.id, id)); if (lane && !timelineDomain(lane)) setDialog({ kind: "rename", lane: id, name: lane.name }); }} onAddShape={addShape} onMoveShape={moveShape} onEditShape={id => { if (!canEdit || busy || preview) return; const shape = planRef.current.generator.shapes?.find(item => item.id === id); if (shape) openShape(shape); }} onAddAnnotation={addAnnotation} onMoveAnnotation={moveAnnotation} onResizeAnnotation={resizeAnnotation} onEditAnnotation={id => { if (!canEdit || busy || preview) return; const annotation = planRef.current.generator.annotations?.find(item => item.id === id); if (annotation) openAnnotation(annotation); }} onEditHwTimeline={id => {
          const lane = planRef.current.timelines.find(item => sameId(item.id, id));
          if (lane) setDialog({ kind: "hw", lane: id, name: String(lane.hwConfiguration ?? "Main") });
        }} onEditSwTimeline={id => { const lane = planRef.current.timelines.find(item => sameId(item.id, id)); if (!lane || timelineDomain(lane) !== "SW") return; setSwRegions([String(lane.swRegion)]); setSwPd([...(lane.swPd as string[])]); setDialog({ kind: "sw", lane: id }); }} onCopyTimeline={copyLane} onHideTimeline={id => { commit(setTimelineVisibility(planRef.current, id, false)); setSelected(null); setSelectedEdge(null); setInspecting(false); }} onAddTimeline={lane => { setLaneKind("Other"); setDialog({ kind: "lane", lane }); }} onRemoveTimeline={id => {
          const lane = planRef.current.timelines.find(item => sameId(item.id, id));
          if (lane && (!projectBound || !isMainTimeline(planRef.current, id))) setDeleteTarget({ kind: "timeline", id, name: lane.name });
        }} onReorderTimeline={(source, target, after) => commit(reorderTimeline(planRef.current, source, target, after))} svgRef={svgRef} />}
          <div className="sg-zoom"><button className="sg-icon" aria-label="Zoom out" disabled={zoom <= .75} onClick={() => setZoom(value => Math.max(.75, value - .25))}><Minus size={14} /></button><span>{Math.round(zoom * 100)}%</span><button className="sg-icon" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(value => Math.min(3, value + .25))}><Plus size={14} /></button></div>
      {(point || edge) && inspecting && !preview && <aside key={selectedEdge ?? selected} className="sg-inspector" aria-label="Selected milestone details"><div className="sg-inspector-heading"><span>{edge ? "Connection" : "Milestone"}</span><button className="sg-icon" aria-label="Close details" onClick={() => { setInspecting(false); setSelected(null); setSelectedEdge(null); }}><X size={16} /></button></div>
        <fieldset disabled={!canEdit || busy} className="sg-inspector-fields">{edge ? <><h2>{milestoneLabel(plan, edge.source)}<ArrowRight size={16} />{milestoneLabel(plan, edge.target)}</h2><p className="sg-muted">{edge.timelineId !== undefined ? "Connects adjacent milestones on this timeline." : "The arrow points to the dependent milestone."}</p><ScheduleGeneratorColor label="Connection color" value={edge.color} onChange={color => commit(setConnectionStyle(planRef.current, edge, { color }))} /><label className="sg-field"><span>Line type</span><AppleSelect ariaLabel="Connection line type" value={edge.lineType ?? "solid"} className="sg-apple-control" onChange={value => commit(setConnectionStyle(planRef.current, edge, { lineType: value as "solid" | "dashed" | "dotted" }))} options={[{value:"solid",label:"Solid"},{value:"dashed",label:"Dashed"},{value:"dotted",label:"Dotted"}]} /></label><form key={`${edge.id}-${edge.offset}`} onSubmit={event => { event.preventDefault(); const value = Number(new FormData(event.currentTarget).get("offset")); tryAction(() => { if (!Number.isInteger(value) || Math.abs(value) > 10000) throw new Error("请输入 -10000 至 10000 的整数天数"); if (edge.timelineId !== undefined) { const source = findMilestone(planRef.current, edge.source)!; setPreview({ plan: movePoint(planRef.current, edge.target, offsetDate(source.date!, value, planRef.current.holidays)), label: "Timeline interval updated" }); } else { const next = copyPlan(planRef.current); next.generator.connections.find(item => item.id === edge.id)!.offset = value; setPreview({ plan: recalculate(next, [], [edge.target]), label: "Dependency interval updated" }); } }); }}><label className="sg-field"><span>Offset days</span><input aria-label="Dependency offset days" name="offset" required type="number" step="1" min={-10000} max={10000} defaultValue={edge.offset} /></label><button className="sg-button" type="submit">Preview interval</button></form><p className="sg-muted">0 = same day. Positive = after the source. Negative = before the source.</p><button className="sg-button" onClick={() => setDialog({ kind: "insert", edgeId: edge.id, timelineOnly: edge.timelineId !== undefined, lane: plan.timelines.find(lane => lane.milestones.some(item => sameId(item.id, edge.target)))?.id })}><Plus size={16} />Insert milestone</button><button className="sg-button" onClick={() => { if (edge.timelineId !== undefined) commit(reverseTimelineSegment(planRef.current, edge)); else connect(edge.target, edge.source); }}><ArrowCounterClockwise size={16} />Reverse arrow</button><button className="sg-text-button sg-remove" onClick={() => requestConnectionDelete(edge.id)}><Trash size={15} />Remove connection</button></> : point && <><ScheduleMilestoneDetails templateMode={!initialProject} point={point} category={projectBound && pointLane ? timelineCategory(pointLane, productClass) : null} standardFields={standardFields} editable={canEdit && !busy} onChange={changes => tryAction(() => { const next = copyPlan(planRef.current); const values = projectBound && changes.name !== undefined && pointLane && isMainTimeline(next, pointLane.id) ? { ...changes, name: validateMilestoneName(next, pointLane.id, changes.name, standardFields.Main) } : changes; Object.assign(findMilestone(next, point.id)!, values); commit(next); })} onPorDate={value => previewMove(point.id, value)} onActualDate={value => commit(recordActualDate(planRef.current, point.id, value))} onRemove={() => remove(point.id)} /><div className="sg-section-heading">Connections</div>{connections.filter(item => sameId(item.source, point.id) || sameId(item.target, point.id)).map(item => <button key={item.id} className="sg-connection-row" onClick={() => setSelectedEdge(item.id)}>{milestoneLabel(plan, item.source)}<ArrowRight size={12} />{milestoneLabel(plan, item.target)}<small>{item.offset > 0 ? "+" : ""}{item.offset}d</small></button>)}</>}
        </fieldset>
      </aside>}
      {shapeDraft && !preview && <aside className="sg-inspector sg-decoration-inspector" aria-labelledby="sg-shape-title"><div className="sg-inspector-heading"><span>Rectangle frame</span><button type="button" className="sg-icon" aria-label="Close rectangle frame" onClick={() => setShapeDraft(null)}><X size={16} /></button></div><fieldset disabled={!canEdit || busy}><h2 id="sg-shape-title">Rectangle frame</h2><form onSubmit={submitShape}><ScheduleBorderControls value={shapeDraft.style ?? {}} onChange={updateShapeDraft} />{shapeDraft.error && <p role="alert" className="apple-calendar-error">{shapeDraft.error}</p>}<div className="sg-dialog-actions"><button type="button" className="sg-button sg-annotation-delete" disabled={busy || !canEdit} onClick={() => requestDecorationDelete("frame", shapeDraft.id)}>Delete</button><button type="button" className="sg-button" onClick={() => setShapeDraft(null)}>Close</button><button type="submit" className="sg-button sg-primary" disabled={busy || !canEdit}>Done</button></div></form></fieldset></aside>}
      {annotationDraft && !preview && <aside className="sg-inspector sg-decoration-inspector" aria-labelledby="sg-annotation-title"><div className="sg-inspector-heading"><span>Text annotation</span><button type="button" className="sg-icon" aria-label="Close text annotation" onClick={() => setAnnotationDraft(null)}><X size={16} /></button></div><fieldset disabled={!canEdit || busy}><h2 id="sg-annotation-title">Text annotation</h2><form onSubmit={submitAnnotation}><label className="sg-field"><span>Text</span><textarea required maxLength={1000} rows={5} aria-label="Annotation text" value={annotationDraft.text} onChange={event => updateAnnotationDraft({ text: event.target.value })} /></label><ScheduleTextControls value={annotationDraft.style ?? {}} onChange={style => updateAnnotationDraft({ style })} />{annotationDraft.error && <p role="alert" className="apple-calendar-error">{annotationDraft.error}</p>}<div className="sg-dialog-actions">{plan.generator.annotations?.some(item => item.id === annotationDraft.id) && <button type="button" className="sg-button sg-annotation-delete" disabled={busy || !canEdit} onClick={() => requestDecorationDelete("text annotation", annotationDraft.id)}>Delete</button>}<button type="button" className="sg-button" onClick={() => setAnnotationDraft(null)}>Close</button><button type="submit" className="sg-button sg-primary" disabled={busy || !canEdit}>Done</button></div></form></fieldset></aside>}
        </div>
        {preview ? <div className="sg-change-preview" tabIndex={-1} role="region" aria-label="Preview schedule changes"><CalendarBlank size={20} /><div><strong>{preview.label}</strong><span>{changed.length} milestone{changed.length === 1 ? "" : "s"} shift{changed.length === 1 ? "s" : ""}{changed.length ? ` · ${changed.slice(0, 3).map(item => item.name).join(", ")}${changed.length > 3 ? "…" : ""}` : ""}</span></div><button className="sg-button sg-primary" onClick={() => commit(preview.plan)}><Check size={16} />Apply change</button><button className="sg-button" onClick={() => setPreview(null)}>Cancel</button></div> : null}
      </div>

    </section>


    {dialog && <div className="sg-dialog-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setDialog(null); }}><section role="dialog" aria-modal="true" aria-labelledby="sg-dialog-title" className="sg-dialog"><button className="sg-icon sg-dialog-close" aria-label="Close dialog" onClick={() => setDialog(null)}><X size={18} /></button><h2 id="sg-dialog-title">{dialog.kind === "new-point" ? "Add milestone and timeline" : dialog.kind === "rename" ? "Rename timeline" : dialog.kind === "hw" ? "Edit HW configuration" : dialog.kind === "sw" ? "Edit Region / SW PD" : dialog.kind === "insert" ? "Insert milestone" : dialog.kind === "point" ? "Add milestone" : "Add timeline"}</h2><form onSubmit={dialogSubmit}>{dialog.kind === "hw" && !projectBound && <p className="sg-muted">{templateProject ? `Changes will be saved to ${templateProject} when you click Save.` : "Select a destination project before saving this configuration."}</p>}<>{dialog.kind === "new-point" && <label className="sg-field"><span>Timeline name</span><input name="timelineName" aria-label="New timeline name" required maxLength={150} defaultValue={dialog.timelineName} /></label>}{dialog.kind === "lane" && (projectBound || canAddHw) && <label className="sg-field"><span>Category</span><AppleSelect ariaLabel="Timeline category" value={laneKind} onChange={setLaneKind} options={[...(projectBound ? [{value:"SW",label:"SW"}] : []), ...(canAddHw ? [{value:"HW",label:"HW"}] : []), ...(["Main", "Camera"] as const).filter(domain => projectBound && !plan.timelines.some(lane => timelineDomain(lane) === domain)).map(domain => ({value:domain,label:domain === "Main" ? "HW" : domain})), {value:"Other",label:"Other"}]} /></label>}{(dialog.kind === "lane" && projectBound && laneKind === "SW") || dialog.kind === "sw" ? <SwTimelineFields singleRegion={dialog.kind === "sw"} regions={swRegions} pd={swPd} onRegions={setSwRegions} onPd={setSwPd} /> : dialog.kind === "lane" && projectBound && (laneKind === "Camera" || laneKind === "Main") ? null : <label className="sg-field"><span>{dialog.kind === "rename" ? "Timeline name" : dialog.kind === "new-point" ? "Milestone name" : (dialog.kind === "hw" || dialog.kind === "lane" && laneKind === "HW") ? "Configuration name" : "Name"}</span>{dialogCategory ? <ScheduleMilestoneNamePicker key={String(dialogLane?.id)} name="name" required value={dialog.name ?? ""} names={standardFields[dialogCategory]} category={dialogCategory} onChange={name => setDialog({ ...dialog, name, error: undefined })} /> : <input key={String(dialog.lane)} autoFocus required name="name" aria-label={dialog.kind === "rename" ? "Timeline name" : dialog.kind === "new-point" ? "Milestone name" : undefined} maxLength={dialog.kind === "hw" || dialog.kind === "lane" && laneKind === "HW" ? 80 : 150} defaultValue={dialog.name ?? ""} />}</label>}</>{(dialog.kind === "point" || dialog.kind === "insert" || dialog.kind === "new-point") && <>{dialog.kind === "new-point" ? null : dialog.timelineOnly ? <input type="hidden" name="lane" value={String(dialog.lane)} /> : <label className="sg-field"><span>Timeline</span><AppleSelect name="lane" ariaLabel="New milestone timeline" className="sg-apple-control" value={String(dialog.lane ?? plan.timelines[0]?.id ?? "")} onChange={lane => setDialog({ ...dialog, lane, name: "", error: undefined })} options={plan.timelines.map(lane => ({ value:String(lane.id), label:lane.name }))} /></label>}{dialog.kind === "point" || dialog.kind === "new-point" ? <label className="sg-field"><span>Date</span><AppleDatePicker name="date" ariaLabel="New milestone date" required defaultValue={dialog.date ?? today()} /></label> : <p>The milestone is placed halfway through this connection’s day interval. Both arrows keep the original appearance and direction.</p>}</>}{dialog.error && <p role="alert" className="apple-calendar-error">{dialog.error}</p>}<div className="sg-dialog-actions"><button type="button" className="sg-button" onClick={() => setDialog(null)}>Cancel</button><button className="sg-button sg-primary" type="submit">Done</button></div></form></section></div>}
    {deleteTarget && <div className="sg-dialog-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setDeleteTarget(null); }}><section role="alertdialog" aria-modal="true" aria-labelledby="sg-delete-title" aria-describedby="sg-delete-description" className="sg-dialog"><h2 id="sg-delete-title">Delete {deleteTarget.kind}?</h2><p id="sg-delete-description">Delete “{deleteTarget.name}”{deleteTarget.kind === "timeline" ? " and all its milestones and connections" : deleteTarget.kind === "milestone" ? " and its connections" : ""}? You can undo this change.</p><div className="sg-dialog-actions"><button type="button" className="sg-button" onClick={() => setDeleteTarget(null)}>Cancel</button><button type="button" className="sg-button sg-primary" disabled={!canEdit || busy} onClick={confirmDelete}>Delete</button></div></section></div>}
    {comparisonNotice && <div className="sg-dialog-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setComparisonNotice(false); }}><section className="sg-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sg-comparison-title" aria-describedby="sg-comparison-description"><h2 id="sg-comparison-title">Comparison view only</h2><p id="sg-comparison-description">This comparison view is for reference only and cannot be saved. To save a schedule, select POR or CWV under Template dates.</p><div className="sg-dialog-actions"><button type="button" className="sg-button sg-primary" onClick={() => setComparisonNotice(false)}>OK</button></div></section></div>}
    {newScheduleNotice && <div className="sg-dialog-backdrop" onPointerDown={event => { if (event.target === event.currentTarget) setNewScheduleNotice(false); }}><section className="sg-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sg-new-title" aria-describedby="sg-new-description"><h2 id="sg-new-title">Start a new schedule?</h2><p id="sg-new-description">Your unsaved changes will be discarded. Saved schedules will not be changed.</p><div className="sg-dialog-actions"><button type="button" className="sg-button" onClick={() => setNewScheduleNotice(false)}>Cancel</button><button type="button" className="sg-button sg-primary" disabled={loading || busy || !canEdit} onClick={newSchedule}>Start new</button></div></section></div>}
    {conflict && <div className="sg-dialog-backdrop"><section className="sg-dialog" role="alertdialog" aria-modal="true" aria-labelledby="sg-conflict-title"><h2 id="sg-conflict-title">A newer schedule is available</h2><p>Your changes are still here. Reloading will replace this draft with the latest saved Schedule overview.</p><div className="sg-conflict-actions"><button className="sg-button" onClick={() => setConflict(false)}>Keep editing</button><button className="sg-button sg-primary" onClick={() => { setConflict(false); setBusy(true); readPublished(destination).then(body => applyPublished(destination, body)).catch(err => setError(failure(err))).finally(() => setBusy(false)); }}>Reload latest</button></div></section></div>}
  </div>;
}
