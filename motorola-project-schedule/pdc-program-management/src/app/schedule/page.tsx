"use client";
import { createWorkspaceReads, WorkspaceReadsContext } from "@/lib/workspace-reads";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, Reorder, useReducedMotion } from "framer-motion";
import {
  ChatCircleText,
  Check,
  CheckCircle,
  DotsSixVertical,
  ArrowsInSimple,
  ArrowsLeftRight,
  ArrowsOutSimple,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
  Warning,
  X,
} from "@phosphor-icons/react";
import {
  ISSUE_FIELDS,
  SCHEDULE_TABLES,
  duplicateHeatmapModule,
  heatmapModules,
  matchingHeatmapModule,
  heatmapRisk,
  heatmapRiskStyle,
  parseHeatmapComments,
  parseHeatmapConfig,
  type HeatmapConfig,
  type RiskLevel,
  type ScheduleDashboardData,
  type ScheduleSheetName,
} from "@/lib/schedule-dashboard";
import AppleSelect from "@/components/AppleSelect";
import ApplePopover from "@/components/ApplePopover";
import AppleDatePicker from "@/components/AppleDatePicker";
import IssueEditor from "@/components/IssueEditor";
import ScheduleOverviewWorkspace from "@/components/ScheduleOverviewWorkspace";
import ProjectAltDvt from "@/components/ProjectAltDvt";
import ProjectFty from "@/components/ProjectFty";
import ProjectDart from "@/components/ProjectDart";
import ProjectStatusSchedule, { type ProjectScheduleHandle } from "@/components/ProjectStatusSchedule";
import { COMPLETED_PROJECT, overviewProjectGroups } from "@/lib/project-overview-phase";
import { heatmapDisplayLabel, hasBlankHeatmapLabel } from "@/lib/sw-heatmap-labels";
import { hasBlankIssueBlockTitle, issueBlocks, parseIssueBlocksConfig, type IssueBlocksConfig } from "@/lib/issue-blocks";
import { currentStatusWeek, hasStatusRecord, isNewStatusReport, isStatusWeek, latestStatusWeek, savedStatusWeeks, statusVersionRecord, statusWeekLabel, statusWeekNumber, statusWeekStart } from "@/lib/status-week";
import { createReadCache } from "@/lib/read-cache";
import { moveHeatmapField, orderHeatmapFields } from "@/lib/heatmap-order";
import { swHeatmapProfile } from "@/lib/schedule-product-category";
import {heatmapScope,resolveHeatmap,storedHeatmapConfig} from "@/lib/heatmap-standards";

type ProjectStatusRead = { versions: Record<string, Record<string, Record<string, string>>>; tables: ScheduleDashboardData["tables"] };
const overviewUrl = "/api/schedule-dashboard?view=overview";

type Workspace =
  | "overview"
  | "scheduleOverview"
  | "schedules"
  | "heatmaps"
  | "briefs"
  | "review360"
  | "esg"
  | "fty"
  | "altDvt"
  | "edart"
  | "lotX"
  | "performance"
  | "titc";
type IssueSheet = keyof typeof ISSUE_FIELDS;
type DomainWorkspace = "schedules" | "heatmaps" | "briefs";
type ProjectStatusValue = "" | "on_track" | "middle_risk" | "high_risk";
type PendingEdit = { sheet: ScheduleSheetName; project: string; field: string; value: string };
const statusKey = (sheet: ScheduleSheetName, project: string) => JSON.stringify([sheet, project]);
const statusDraftKey = (sheet: ScheduleSheetName, project: string, week: string) => JSON.stringify([sheet, project, week]);

const STATUS_DRAG_TYPE = "application/x-pdc-status";
const HEATMAP_DRAG_TYPE = "application/x-pdc-heatmap-card";
const HEATMAP_RISK_DRAG_TYPE = "application/x-pdc-heatmap-risk";
const HEATMAP_RISK_ORDER = [null, "low", "middle", "high"] as const;
const NOT_STARTED_DRAG_VALUE = "__not_started__";
const COMPARE_ALL = "__all__";
const COMPARE_UNCATEGORIZED = "__uncategorized__";

const REFERENCE_LINKS: Record<string, string> = {
  CTS: "https://docs.google.com/presentation/d/1hM51rbvRBOEGmw38eMTTdSQBYw-c_FAkT0cJ9KLPGZw/edit#slide=id.g37b056ec8cb_0_14",
  "A16.R3": "https://docs.google.com/spreadsheets/d/1f6SWajhUqhdDL8ouSnuQHOUHj6CGHRNonPGMwoKOeuc/edit?gid=0#gid=0",
  Stability: "https://docs.google.com/spreadsheets/d/1UYXT5yi5ZcxqYzF6Nw7mobRE4KHNMe0HqL-pC1Lvn9E/edit?gid=28019296#gid=28019296",
  Camera: "https://docs.google.com/presentation/d/1rgilQ6W-UINgA9xXkxcNlbi5dg0l65Bd7qKptP3wNN4/edit?slide=id.g276643fb874_0_816#slide=id.g276643fb874_0_816",
};

const workspaceItems: { key: Workspace; label: string; description: string }[] = [
  { key: "overview", label: "Overview", description: "Projects in development" },
];

const projectWorkspaceItems: { key: Exclude<Workspace, "overview">; label: string; placeholder?: boolean }[] = [
  { key: "scheduleOverview", label: "Schedule overview" },
  { key: "schedules", label: "HW Status" },
  { key: "heatmaps", label: "SW Status" },
  { key: "briefs", label: "Camera Status" },
  { key: "fty", label: "FTY" },
  { key: "titc", label: "TITC" },
  { key: "altDvt", label: "ALT/DVT Summary" },
  { key: "edart", label: "eDart/iDart" },
  { key: "review360", label: "360° Review Status", placeholder: true },
  { key: "esg", label: "ESG", placeholder: true },
  { key: "lotX", label: "Lot X", placeholder: true },
  { key: "performance", label: "Performance Card", placeholder: true },
];

const DOMAIN_CONFIG: Record<DomainWorkspace, {
  label: string;
  schedule: "HW Schedule" | "SW Schedule" | "Camera Schedule";
  heatmap: "HW Heatmap" | "SW Heatmap" | "Camera Heatmap";
  issues: IssueSheet;
}> = {
  schedules: { label: "HW", schedule: "HW Schedule", heatmap: "HW Heatmap", issues: "HW Issues" },
  heatmaps: { label: "SW", schedule: "SW Schedule", heatmap: "SW Heatmap", issues: "SW Issues" },
  briefs: { label: "Camera", schedule: "Camera Schedule", heatmap: "Camera Heatmap", issues: "Camera Issues" },
};


const HEALTH_ITEMS = [
  { label: "On Track", status: "on_track", stat: "onTrack", icon: CheckCircle, color: "#1FA76A", tint: "#E5F7EE" },
  { label: "Middle Risk", status: "middle_risk", stat: "middleRisk", icon: Warning, color: "#E5A12B", tint: "#FFF3D9" },
  { label: "High Risk", status: "high_risk", stat: "highRisk", icon: Warning, color: "#E54865", tint: "#FFE8EE" },
  { label: "Early Stage", status: "", stat: "notStarted", icon: CheckCircle, color: "#748196", tint: "#F0F3F6" },
] as const;

const PROJECT_STATUS_STYLE: Record<ProjectStatusValue, { color: string; tint: string; border: string }> = {
  "": { color: "#748196", tint: "#FFFFFF", border: "rgba(15,23,42,0.055)" },
  on_track: { color: "#1FA76A", tint: "#F0FAF5", border: "rgba(31,167,106,0.28)" },
  middle_risk: { color: "#D99216", tint: "#FFF8E8", border: "rgba(229,161,43,0.34)" },
  high_risk: { color: "#E54865", tint: "#FFF1F4", border: "rgba(229,72,101,0.34)" },
};

function fuzzyProjectMatch(project: string, query: string): boolean {
  const normalizedProject = project.toLowerCase();
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery || normalizedProject.includes(normalizedQuery)) return true;
  let queryIndex = 0;
  for (const character of normalizedProject) {
    if (character === normalizedQuery[queryIndex]) queryIndex += 1;
    if (queryIndex === normalizedQuery.length) return true;
  }
  return false;
}


function StageProjectCard({
  project,
  productFamily,
  owner,
  status,
  canEdit,
  onOpen,
  onStatusDrop,
  onComplete,
}: {
  project: string;
  productFamily?: string;
  owner?: string;
  status: ProjectStatusValue;
  canEdit: boolean;
  onOpen: (project: string) => void;
  onStatusDrop: (project: string, status: ProjectStatusValue) => void;
  onComplete: (project: string) => void;
}) {
  const statusStyle = PROJECT_STATUS_STYLE[status] ?? PROJECT_STATUS_STYLE[""];
  return (
    <div
      onDragOver={(event) => {
        if (!canEdit || !event.dataTransfer.types.includes(STATUS_DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!canEdit) return;
        const rawStatus = event.dataTransfer.getData(STATUS_DRAG_TYPE);
        if (!rawStatus) return;
        event.preventDefault();
        event.stopPropagation();
        const nextStatus = rawStatus === NOT_STARTED_DRAG_VALUE ? "" : rawStatus as ProjectStatusValue;
        onStatusDrop(project, nextStatus);
      }}
      onClick={() => onOpen(project)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") onOpen(project);
      }}
      role="button"
      tabIndex={0}
      className="rounded-[13px] border px-3 py-3 text-left shadow-[0_9px_24px_-16px_rgba(15,23,42,0.42)] outline-none transition-[transform,box-shadow,background-color,border-color] hover:-translate-y-0.5 hover:shadow-[0_13px_28px_-15px_rgba(15,23,42,0.48)] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#0066FF]/25"
      style={{ backgroundColor: statusStyle.tint, borderColor: statusStyle.border }}
    >
      <p className="truncate text-[11px] font-semibold tracking-[-0.01em] text-[#273247]">{project}</p>
      <p className="mt-1.5 truncate text-[9.5px] font-medium text-[#778397]">
        {productFamily || "Uncategorized"}
      </p>
      <p className="mt-1.5 truncate text-[9.5px] text-[#8792A5]">
        Owner&nbsp;&nbsp; <span className="font-medium text-[#4B5870]">{owner || "Not assigned"}</span>
      </p>
      {canEdit && <button type="button" onKeyDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); onComplete(project); }} className="mt-2.5 flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-[#1FA76A]/20 bg-[#E5F7EE] text-[10px] font-semibold text-[#167A50] hover:bg-[#D8F2E6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1FA76A]/25"><Check size={12} weight="bold" />Complete</button>}
    </div>
  );
}

function StatusWeekControl({ week, currentWeek, versions, disabled, pending, onChange }: {
  week: string; currentWeek: string; versions: Record<string, Record<string, string>>;
  disabled: boolean; pending: boolean; onChange: (week: string) => void;
}) {
  const weeks = savedStatusWeeks(currentWeek, versions);
  return <div className="flex shrink-0 items-center gap-2 text-[10px] text-[#748198]">
    <span className="hidden font-semibold xl:block">Week</span>
    <div className="w-[240px]"><AppleSelect ariaLabel="Status weekly version" value={week} disabled={disabled || !weeks.length} onChange={onChange} className="h-9 text-[10px]" options={weeks.length ? weeks.map(value => ({ value, label: `${statusWeekNumber(value)} · ${statusWeekLabel(value).replaceAll('-', '/')}` })) : [{ value: "", label: "No saved reports" }]} /></div>
    {pending && <span className="sr-only">Save changes before switching weeks</span>}
  </div>;
}

function HeatmapCell({
  field,
  display,
  risk,
  comment,
  canEdit,
  canRename = false,
  onRiskChange,
  onLabelSave,
  onCommentChange,
  onDelete,
  onReorderDrop,
  onReorderMove,
  reorderColumns = 4,
}: {
  field: string;
  display: string;
  risk: RiskLevel | null;
  comment: string;
  canEdit: boolean;
  canRename?: boolean;
  onRiskChange: (risk: RiskLevel | null) => void;
  onLabelSave?: (value: string) => void;
  onCommentChange?: (value: string) => void;
  onDelete?: () => void;
  onReorderDrop?: (source: string, target: string) => void;
  onReorderMove?: (field: string, offset: number) => void;
  reorderColumns?: number;
}) {
  const reference = REFERENCE_LINKS[display];
  const cardRef = useRef<HTMLDivElement>(null);
  const commentButtonRef = useRef<HTMLButtonElement>(null);
  const tooltipCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();
  const [commentEditorOpen, setCommentEditorOpen] = useState(false);
  const [commentTooltipOpen, setCommentTooltipOpen] = useState(false);
  const [reorderTarget, setReorderTarget] = useState(false);
  const reducedMotion = useReducedMotion();
  const hasComment = Boolean(comment.trim());
  const riskStyle = heatmapRiskStyle(risk);

  useEffect(() => () => {
    if (tooltipCloseTimer.current) clearTimeout(tooltipCloseTimer.current);
  }, []);

  function showCommentTooltip() {
    if (tooltipCloseTimer.current) clearTimeout(tooltipCloseTimer.current);
    if (hasComment && !commentEditorOpen) setCommentTooltipOpen(true);
  }

  function hideCommentTooltip() {
    if (tooltipCloseTimer.current) clearTimeout(tooltipCloseTimer.current);
    tooltipCloseTimer.current = setTimeout(() => setCommentTooltipOpen(false), 120);
  }

  return (
    <motion.div
      layout={!reducedMotion}
      transition={{ type: "spring", stiffness: 390, damping: 38 }}
      ref={cardRef}
      tabIndex={hasComment && !canEdit ? 0 : undefined}
      role={hasComment && !canEdit ? "group" : undefined}
      aria-label={hasComment && !canEdit ? `${display}, ${riskStyle.label}, comment available` : undefined}
      aria-describedby={commentTooltipOpen ? tooltipId : undefined}
      onPointerEnter={(event) => { if (event.pointerType !== "touch") showCommentTooltip(); }}
      onPointerLeave={hideCommentTooltip}
      onFocus={() => { if (!canEdit) showCommentTooltip(); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) hideCommentTooltip(); }}
      onDragOver={(event) => {
        if (!canEdit || !event.dataTransfer.types.some(type => type === HEATMAP_DRAG_TYPE || type === HEATMAP_RISK_DRAG_TYPE)) return;
        setCommentTooltipOpen(false);
        event.preventDefault();
        if (event.dataTransfer.types.includes(HEATMAP_DRAG_TYPE)) {
          event.dataTransfer.dropEffect = "move";
          setReorderTarget(true);
        } else event.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => setReorderTarget(false)}
      onDrop={(event) => {
        event.preventDefault();
        setReorderTarget(false);
        if (!canEdit) return;
        const source = event.dataTransfer.getData(HEATMAP_DRAG_TYPE);
        if (source) onReorderDrop?.(source, field);
        else {
          const value = event.dataTransfer.getData(HEATMAP_RISK_DRAG_TYPE);
          if (value === "unrated") onRiskChange(null);
          else if (value === "low" || value === "middle" || value === "high") onRiskChange(value);
        }
      }}
      className={`relative flex min-h-[82px] cursor-default flex-col items-center justify-center rounded-xl border p-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8A97AA]/35 ${reorderTarget ? "border-[#0066FF]/60 ring-2 ring-[#0066FF]/20" : "border-black/[0.07]"}`}
      style={{ backgroundColor: riskStyle.tint }}
    >
      {canEdit ? (
        <button type="button" aria-label={`Change risk for ${display}: ${riskStyle.label}`}
          className="absolute right-[5px] top-[5px] grid size-6 cursor-pointer place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/35"
          onClick={() => onRiskChange(HEATMAP_RISK_ORDER[(HEATMAP_RISK_ORDER.indexOf(risk) + 1) % HEATMAP_RISK_ORDER.length])}>
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ backgroundColor: riskStyle.color }} />
        </button>
      ) : <span aria-label={riskStyle.label} role="img" className="absolute right-3 top-3 size-2.5 rounded-sm" style={{ backgroundColor: riskStyle.color }} />}
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete ${display}`}
          onClick={onDelete}
          className="absolute left-2.5 top-2.5 grid h-6 w-6 place-items-center rounded-md bg-white/75 text-[#D55252] shadow-sm transition-transform active:scale-[0.94]"
        >
          <Trash size={12} weight="bold" aria-hidden="true" />
        </button>
      )}
      {canEdit && onReorderDrop && (
        <button
          type="button"
          draggable
          aria-label={`Move ${display}`}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
          onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData(HEATMAP_DRAG_TYPE, field); }}
          onDragEnd={() => setReorderTarget(false)}
          onKeyDown={(event) => {
            const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -reorderColumns, ArrowDown: reorderColumns };
            const offset = offsets[event.key];
            if (!offset) return;
            event.preventDefault();
            onReorderMove?.(field, offset);
          }}
          className="absolute bottom-2 left-2 grid h-6 w-6 cursor-grab place-items-center rounded-md bg-white/75 text-[#65758F] shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/35 active:cursor-grabbing"
        >
          <DotsSixVertical size={15} weight="bold" aria-hidden="true" />
        </button>
      )}
      {canRename ? (
        <input
          type="text"
          value={display}
          placeholder="Enter name"
          aria-label={`Edit ${field} label`}
          onChange={(event) => {
            onLabelSave?.(event.currentTarget.value);
          }}
        className="h-8 w-full rounded-md border border-black/[0.07] bg-white/70 px-2 text-center text-[11px] font-semibold text-[#26344E] outline-none focus:border-[#0066FF]/40 focus:bg-white"
      />
    ) : reference ? (
        <a href={reference} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} className="block text-center text-[11px] font-semibold text-[#26344E]">{display}</a>
      ) : (
        <p className="text-center text-[11px] font-semibold text-[#26344E]">{display}</p>
      )}
      {canEdit && (
          <button
            ref={commentButtonRef}
            type="button"
            aria-label={`${hasComment ? "Edit" : "Add"} comments for ${display}`}
            aria-expanded={commentEditorOpen}
            onClick={() => { setCommentTooltipOpen(false); setCommentEditorOpen(true); }}
            className={`absolute bottom-2 right-2 grid h-6 w-6 place-items-center rounded-md bg-white/75 shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/35 ${hasComment ? "text-[#3E6DAE]" : "text-[#8A97AA]"}`}
          >
            <ChatCircleText size={14} weight={hasComment ? "fill" : "regular"} aria-hidden="true" />
          </button>
      )}
      <ApplePopover open={commentTooltipOpen && hasComment && !commentEditorOpen} id={tooltipId} anchorRef={cardRef} onClose={() => setCommentTooltipOpen(false)} role="tooltip" ariaLabel={`${display} comments`} width={280} estimatedHeight={100} className="apple-tooltip">
        <div className="apple-tooltip-content" onPointerEnter={showCommentTooltip} onPointerLeave={hideCommentTooltip}>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">Comments</p>
          <p className="whitespace-pre-wrap text-[11px] text-[#354158]">{comment}</p>
        </div>
      </ApplePopover>
      {canEdit && <ApplePopover open={commentEditorOpen} anchorRef={commentButtonRef} onClose={() => setCommentEditorOpen(false)} ariaLabel={`Edit comments for ${display}`} width={300} estimatedHeight={210} className="p-3">
        <label className="block text-[11px] font-semibold text-[#354158]" htmlFor={`${tooltipId}-editor`}>Comments · {display}</label>
        <textarea
          id={`${tooltipId}-editor`}
          autoFocus
          value={comment}
          onChange={(event) => onCommentChange?.(event.currentTarget.value)}
          placeholder="Add the reason for this risk…"
          rows={4}
          className="mt-2 w-full resize-y rounded-xl border border-black/[0.07] bg-[#F8FAFD] px-3 py-2 text-[11px] leading-5 text-[#354158] outline-none focus:border-[#0066FF]/30 focus:ring-2 focus:ring-[#0066FF]/10"
        />
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[10px] text-[#8794AA]">Click page Save to apply.</p>
          <button type="button" onClick={() => setCommentEditorOpen(false)} className="rounded-lg bg-[#F0F3F7] px-3 py-1.5 text-[11px] font-semibold text-[#354158] hover:bg-[#E8EDF4]">Done</button>
        </div>
      </ApplePopover>}
    </motion.div>
  );
}

function EmptyProjectWorkspace() {
  return (
    <div className="rounded-2xl border border-dashed border-black/[0.10] bg-[#FBFCFE] px-6 py-16 text-center">
      <p className="text-[13px] font-semibold text-[#354158]">Select a project to open its workspace</p>
      <p className="mt-2 text-[11px] text-[#8794AA]">Use Search project above to find any Roadmap project.</p>
    </div>
  );
}

function ScheduleCompareDialog({
  currentProject,
  selectedProjects,
  candidateProjects,
  query,
  sheet,
  projectMeta,
  onQueryChange,
  onToggleProject,
  onSetProjects,
  onClose,
}: {
  currentProject: string;
  selectedProjects: string[];
  candidateProjects: string[];
  query: string;
  sheet: "HW Schedule" | "SW Schedule" | "Camera Schedule";
  projectMeta: ScheduleDashboardData["projectMeta"];
  onQueryChange: (value: string) => void;
  onToggleProject: (project: string) => void;
  onSetProjects: (projects: string[]) => void;
  onClose: () => void;
}) {
  const [maximized, setMaximized] = useState(false);
  const [designTeam, setDesignTeam] = useState(COMPARE_ALL);
  const [productFamily, setProductFamily] = useState(COMPARE_ALL);
  const [launchYear, setLaunchYear] = useState(COMPARE_ALL);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const comparedProjects = [currentProject, ...selectedProjects];
  const filterOptions = useMemo(() => {
    const designs = new Set<string>();
    const families = new Set<string>();
    const years = new Set<string>();
    let missingDesign = false;
    let missingFamily = false;
    let missingYear = false;
    for (const project of candidateProjects) {
      const meta = projectMeta[project];
      if (meta?.designTeam) designs.add(meta.designTeam); else missingDesign = true;
      if (meta?.productFamily) families.add(meta.productFamily); else missingFamily = true;
      if (meta?.launchYear) years.add(meta.launchYear); else missingYear = true;
    }
    return {
      designs: [...designs].sort(), families: [...families].sort(), years: [...years].sort(),
      missingDesign, missingFamily, missingYear,
    };
  }, [candidateProjects, projectMeta]);
  const visibleCandidates = useMemo(() => candidateProjects.filter((project) => {
    const meta = projectMeta[project];
    if (!fuzzyProjectMatch(project, query)) return false;
    if (designTeam !== COMPARE_ALL && (meta?.designTeam || COMPARE_UNCATEGORIZED) !== designTeam) return false;
    if (productFamily !== COMPARE_ALL && (meta?.productFamily || COMPARE_UNCATEGORIZED) !== productFamily) return false;
    if (launchYear !== COMPARE_ALL && (meta?.launchYear || COMPARE_UNCATEGORIZED) !== launchYear) return false;
    return true;
  }), [candidateProjects, designTeam, launchYear, productFamily, projectMeta, query]);
  const allVisibleSelected = visibleCandidates.length > 0 && visibleCandidates.every((project) => selectedProjects.includes(project));

  function toggleVisibleProjects() {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleCandidates);
      onSetProjects(selectedProjects.filter((project) => !visibleSet.has(project)));
      return;
    }
    onSetProjects([...new Set([...selectedProjects, ...visibleCandidates])]);
  }

  return createPortal(
    <motion.div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#0B1220]/20 p-3 backdrop-blur-[3px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <motion.section
        layout
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-compare-title"
        initial={{ opacity: 0, y: 24, scale: 0.965, filter: "blur(10px)" }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, y: 18, scale: 0.975, filter: "blur(7px)" }}
        transition={{ type: "spring", stiffness: 390, damping: 34 }}
        className={`flex w-full flex-col overflow-hidden border border-white/75 bg-white/90 shadow-[0_40px_110px_-38px_rgba(11,18,32,0.55)] backdrop-blur-2xl ${maximized ? "h-[calc(100vh-24px)] max-w-none rounded-[22px]" : "h-[min(82vh,760px)] max-w-[1420px] rounded-[28px]"}`}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-6 py-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">{sheet}</p>
            <h2 id="schedule-compare-title" className="mt-1 text-[21px] font-semibold tracking-[-0.025em] text-[#0B1220]">Compare schedules</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={maximized ? "Restore comparison window" : "Maximize comparison window"}
              onClick={() => setMaximized((current) => !current)}
              className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[#EEF2F7] text-[#53617A] transition-[background-color,transform] hover:bg-[#E3E9F1] active:scale-[0.9]"
            >
              {maximized ? <ArrowsInSimple size={17} weight="bold" aria-hidden="true" /> : <ArrowsOutSimple size={17} weight="bold" aria-hidden="true" />}
            </button>
            <button type="button" aria-label="Close comparison" onClick={onClose} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[#EEF2F7] text-[#53617A] transition-[background-color,transform] hover:bg-[#E3E9F1] active:scale-[0.9]">
              <X size={17} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b border-black/[0.06] bg-white/55 p-4 lg:border-b-0 lg:border-r">
            <label className="relative block">
              <MagnifyingGlass size={15} weight="bold" aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" />
              <input
                type="search"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                placeholder="Search projects"
                aria-label="Search comparison projects"
                className="h-10 w-full rounded-xl border border-black/[0.08] bg-white/85 pl-9 pr-3 text-[12px] text-[#26344E] outline-none focus:border-[#0066FF]/40 focus:ring-4 focus:ring-[#0066FF]/[0.08]"
              />
            </label>
            <div className="mt-2.5 grid gap-1.5">
              <AppleSelect classificationKind="team" value={designTeam} onChange={setDesignTeam} ariaLabel="Filter by Design Team" className="h-8" options={[
                { value: COMPARE_ALL, label: "Design Team · All" },
                ...filterOptions.designs.map((value) => ({ value, label: value })),
                ...(filterOptions.missingDesign ? [{ value: COMPARE_UNCATEGORIZED, label: "Uncategorized" }] : []),
              ]} />
              <AppleSelect classificationKind="family" value={productFamily} onChange={setProductFamily} ariaLabel="Filter by Product Family" className="h-8" options={[
                { value: COMPARE_ALL, label: "Product Family · All" },
                ...filterOptions.families.map((value) => ({ value, label: value })),
                ...(filterOptions.missingFamily ? [{ value: COMPARE_UNCATEGORIZED, label: "Uncategorized" }] : []),
              ]} />
              <AppleSelect value={launchYear} onChange={setLaunchYear} ariaLabel="Filter by Launch Year" className="h-8" options={[
                { value: COMPARE_ALL, label: "Launch Year · All" },
                ...filterOptions.years.map((value) => ({ value, label: value })),
                ...(filterOptions.missingYear ? [{ value: COMPARE_UNCATEGORIZED, label: "Uncategorized" }] : []),
              ]} />
            </div>
            <div className="mt-2 flex items-center gap-2">
              <button type="button" disabled={visibleCandidates.length === 0} onClick={toggleVisibleProjects} className="min-w-0 flex-1 cursor-pointer truncate rounded-lg bg-[#EAF3FF] px-2.5 py-2 text-[10px] font-semibold text-[#1262C7] transition-[background-color,transform] hover:bg-[#DCEBFF] active:scale-[0.98] disabled:cursor-default disabled:opacity-45">
                {allVisibleSelected ? `Remove filtered (${visibleCandidates.length})` : `Select filtered (${visibleCandidates.length})`}
              </button>
              {selectedProjects.length > 0 && <button type="button" onClick={() => onSetProjects([])} className="cursor-pointer rounded-lg px-2 py-2 text-[10px] font-semibold text-[#748196] hover:bg-black/[0.04]">Clear</button>}
            </div>
            <div className="mt-3 rounded-xl border border-[#0066FF]/15 bg-[#EEF5FF] px-3 py-2.5">
              <p className="truncate text-[11px] font-semibold text-[#17375E]">{currentProject}</p>
              <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.12em] text-[#2671D9]">Current project</p>
            </div>
            <div className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {visibleCandidates.map((project) => {
                const selected = selectedProjects.includes(project);
                const meta = projectMeta[project];
                return (
                  <button
                    key={project}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onToggleProject(project)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[11px] font-medium transition-colors ${selected ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"}`}
                  >
                    <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${selected ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>
                      {selected && <Check size={10} weight="bold" aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{project}</span>
                      <span className={`mt-0.5 block truncate text-[8.5px] ${selected ? "text-white/60" : "text-[#96A0B2]"}`}>{meta?.productFamily || "Uncategorized"}{meta?.launchYear ? ` · ${meta.launchYear}` : ""}</span>
                    </span>
                  </button>
                );
              })}
              {visibleCandidates.length === 0 && <p className="px-3 py-6 text-center text-[11px] text-[#8A97AA]">No matching projects</p>}
            </div>
          </aside>

          <div className="min-h-0 min-w-0 overflow-auto bg-white">
            {selectedProjects.length === 0 ? (
              <div className="grid h-full min-h-[280px] place-items-center px-8 text-center">
                <div>
                  <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#EEF4FF] text-[#0066FF]"><ArrowsLeftRight size={21} weight="bold" /></div>
                  <p className="mt-4 text-[13px] font-semibold text-[#26344E]">Choose one or more projects</p>
                  <p className="mt-1 text-[11px] text-[#8794AA]">Selected schedules will appear beside {currentProject}.</p>
                </div>
              </div>
            ) : (
              <div className="space-y-6 p-5">{comparedProjects.map(project => <section key={project}>
                <h3 className="px-4 py-3 text-[12px] font-semibold text-[#26344E]">{project}</h3>
                <ProjectStatusSchedule project={project} domain={sheet === "HW Schedule" ? "Main" : sheet === "SW Schedule" ? "SW" : "Camera"} editing={false} onDirty={() => {}} />
              </section>)}</div>
            )}
          </div>
        </div>
      </motion.section>
    </motion.div>,
    document.body,
  );
}

export default function SchedulePage() {
  const [workspaceReads] = useState(createWorkspaceReads);
  const [payload, setPayload] = useState<ScheduleDashboardData | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>("overview");
  const [selectedProject, setSelectedProject] = useState("");
  const [draggedStatus, setDraggedStatus] = useState<ProjectStatusValue | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [projectQuery, setProjectQuery] = useState("");
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [overviewEditing, setOverviewEditing] = useState(false);
  const [pageEditing, setPageEditing] = useState(false);
  const projectScheduleRef = useRef<ProjectScheduleHandle>(null);
  const [scheduleDirty, setScheduleDirty] = useState(false);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [saveWeek, setSaveWeek] = useState("");
  const [pendingEdits, setPendingEdits] = useState<Record<string, PendingEdit>>({});
  const [selectedWeeks, setSelectedWeeks] = useState<Record<string, string>>({});
  const [statusHistory, setStatusHistory] = useState<Record<string, Record<string, Record<string, string>>>>({});
  const historyReads = useRef(new Map<string, ReturnType<typeof createReadCache<ProjectStatusRead>>>());
  const [statusDrafts, setStatusDrafts] = useState<Record<string, Record<string, string>>>({});
  const [savingPage, setSavingPage] = useState(false);
  const [newHeatmapItem, setNewHeatmapItem] = useState("");
  const [scheduleMenu, setScheduleMenu] = useState<{ x: number; y: number } | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareQuery, setCompareQuery] = useState("");
  const [compareProjects, setCompareProjects] = useState<string[]>([]);
  const workspaceContentRef = useRef<HTMLDivElement>(null);
  const issueBlockDrafts = useRef(new Map<string, IssueBlocksConfig>());
  const liveStatusBeforeEdit = useRef<{ schedule: Record<string, string>; heatmap: Record<string, string>; issues: Record<string, string> } | null>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const confirmSaveRef = useRef<HTMLButtonElement>(null);
  const cancelSaveRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!saveConfirmOpen) return;
    confirmSaveRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingPage) {
        setSaveConfirmOpen(false);
        saveButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [saveConfirmOpen, savingPage]);

  useEffect(() => {
    workspaceContentRef.current?.scrollTo(0, 0);
  }, [workspace, selectedProject]);

  useEffect(() => {
    let cancelled = false;
    fetch(overviewUrl, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load schedule workspace");
        return body as ScheduleDashboardData;
      })
      .then((body) => {
        if (cancelled) return;
        setPayload(body);
        if (body.syncWarning) setMessage(body.syncWarning);
      })
      .catch((error) => {
        if (!cancelled) setMessage(error instanceof Error ? error.message : "Unable to load schedule workspace");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const domain = workspace === "schedules" || workspace === "heatmaps" || workspace === "briefs"
    ? DOMAIN_CONFIG[workspace]
    : null;
  const thisWeek = currentStatusWeek();
  const heatmapKey = domain ? statusKey(domain.heatmap, selectedProject) : "";
  const issuesKey = domain ? statusKey(domain.issues, selectedProject) : "";
  const weekKey = domain ? JSON.stringify([domain.label, selectedProject]) : "";
  const heatmapVersions = statusHistory[heatmapKey];
  const issuesVersions = statusHistory[issuesKey];
  const availableWeeks = savedStatusWeeks(thisWeek, heatmapVersions, issuesVersions);
  const selectedWeek = availableWeeks.includes(selectedWeeks[weekKey]) ? selectedWeeks[weekKey] : latestStatusWeek(thisWeek, heatmapVersions, issuesVersions);
  const heatmapWeek = selectedWeek;
  const issuesWeek = selectedWeek;
  const statusRecord = (sheet: ScheduleSheetName, week: string): Record<string, string> => {
    return statusVersionRecord(week, statusHistory[statusKey(sheet, selectedProject)], statusDrafts[statusDraftKey(sheet, selectedProject, week)]);
  };
  const heatmapRecord = domain ? statusRecord(domain.heatmap, heatmapWeek) : {};
  const issueRecord = domain ? statusRecord(domain.issues, issuesWeek) : {};
  const heatmapHasVersion = hasStatusRecord(heatmapRecord) || !!heatmapVersions && Object.hasOwn(heatmapVersions, selectedWeek);
  const issuesHasVersion = hasStatusRecord(issueRecord) || !!issuesVersions && Object.hasOwn(issuesVersions, selectedWeek);
  const showBasicFormat = isNewStatusReport(heatmapVersions, issuesVersions);
  useEffect(() => {
    if (!domain || !selectedProject || pageEditing) return;
    let cancelled = false;
    let read = historyReads.current.get(selectedProject);
    if (!read) {
      read = createReadCache(30_000, () => fetch(`/api/status-history?baseline=1&project=${encodeURIComponent(selectedProject)}`, { cache: "no-store" })
      .then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to load weekly status versions.");
      return body as ProjectStatusRead;
    }));
      historyReads.current.set(selectedProject, read);
    }
    const refresh = () => read.get().then(({ versions, tables }) => {
      if (cancelled) return;
      if (tables) setPayload(current => {
        if (!current) return current;
        const merged = { ...current.tables };
        for (const name of Object.keys(tables) as ScheduleSheetName[]) {
          merged[name] = { ...merged[name], [selectedProject]: tables[name][selectedProject] ?? {} };
        }
        return { ...current, tables: merged };
      });
      setStatusHistory(current => {
        const next = { ...current };
        for (const section of Object.values(DOMAIN_CONFIG)) {
          for (const sheet of [section.heatmap, section.issues]) next[statusKey(sheet, selectedProject)] = versions[sheet] ?? {};
        }
        return next;
      });
    }).catch(error => { if (!cancelled) setMessage(error instanceof Error ? error.message : "Unable to load weekly status versions."); });
    void refresh();
    window.addEventListener("focus", refresh);
    return () => { cancelled = true; window.removeEventListener("focus", refresh); };
  }, [domain, selectedProject, pageEditing]);
  const canEdit = payload?.canEdit ?? false;
  const domainEditAllowed = domain
    ? payload?.canEditScopes?.[domain.label === "HW" ? "hw" : domain.label === "SW" ? "sw" : "camera"] ?? canEdit
    : false;
  useEffect(() => {
    if (workspace !== "overview" || pageEditing || overviewEditing) return;
    const controller = new AbortController();
    let refreshing = false;
    let refreshedAt = Date.now();
    const refresh = () => {
      if (refreshing || Date.now() - refreshedAt < 30_000) return;
      refreshing = true;
      return fetch(overviewUrl, { cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error('Unable to refresh project schedule.'); return response.json(); })
      .then(body => { if (!controller.signal.aborted) setPayload(body); })
      .catch(error => { if (!controller.signal.aborted) setMessage(error.message); })
      .finally(() => { refreshing = false; refreshedAt = Date.now(); });
    };
    window.addEventListener('focus', refresh);
    return () => { controller.abort(); window.removeEventListener('focus', refresh); };
  }, [selectedProject, workspace, pageEditing, overviewEditing]);
  const roadmapProjects = useMemo(() => payload?.roadmapProjects ?? [], [payload?.roadmapProjects]);
  const savedHeatmapConfig = parseHeatmapConfig(heatmapRecord["Options Config"] ?? "");
  const selectedMeta=payload?.projectMeta?.[selectedProject];
  const profile = domain?.heatmap === "SW Heatmap" ? swHeatmapProfile(selectedMeta?.familyKey??selectedMeta?.productFamily) : null;
  const scope=heatmapScope(selectedMeta?.familyKey??selectedMeta?.productFamily,selectedMeta?.productCategory);
  const familyMap = domain ? resolveHeatmap(payload?.heatmapTemplates??[],scope,domain.heatmap,heatmapRecord,savedHeatmapConfig) : null;
  const heatmapConfig = familyMap?.config ?? savedHeatmapConfig;
  const baseHeatmapFields = domain ? (SCHEDULE_TABLES[domain.heatmap] as readonly string[]).filter(field => field !== "Project" && !field.endsWith(" Label") && field !== "Options Config" && field !== "Comments Config") : [];
  const allHeatmapFields = familyMap ? familyMap.modules.map(item=>item.id) : [...baseHeatmapFields, ...heatmapConfig.custom.map(item => item.id)];
  const visibleHeatmapFields = orderHeatmapFields(allHeatmapFields.filter(field => !heatmapConfig.hidden.includes(field)), heatmapConfig.order);
  const cardGroups = familyMap ? familyMap.groupNames.map(group=>({group,fields:visibleHeatmapFields.filter(id=>(familyMap.modules.find(m=>m.id===id)?.group||"")===group)}))
    : [{group:"",fields:visibleHeatmapFields}];
  const heatmapComments = domain ? parseHeatmapComments(heatmapRecord["Comments Config"] ?? "") : {};
  const groupedHeatmap=cardGroups.some(g=>g.group&&g.fields.length);
  const visibleGroups=cardGroups.filter(g=>g.fields.length);
  const heatmapRows=familyMap?.groupLayout==="vertical"&&groupedHeatmap
    ? [{vertical:true,groups:visibleGroups}] : visibleGroups.map(group=>({vertical:false,groups:[group]}));
  const issueBlockConfig = domain ? parseIssueBlocksConfig(issueRecord["Blocks Config"] ?? "", domain.issues) : null;
  const visibleIssueBlocks = domain && issueBlockConfig ? issueBlocks(domain.issues, issueRecord, issueBlockConfig) : [];

  const phaseGroups = useMemo(() => overviewProjectGroups(roadmapProjects, payload), [payload, roadmapProjects]);
  const overviewStages = useMemo(() => [...new Set([...(payload?.overviewStages ?? []), ...Object.keys(phaseGroups)])], [payload?.overviewStages, phaseGroups]);

  const assignedProjects = useMemo(
    () => Object.values(phaseGroups).flat(),
    [phaseGroups],
  );

  const healthStats = useMemo(() => {
    const status = { onTrack: 0, middleRisk: 0, highRisk: 0, notStarted: 0 };
    for (const project of assignedProjects) {
      const value = payload?.tables["HW Schedule"][project]?.Status;
      if (value === "on_track") status.onTrack += 1;
      else if (value === "middle_risk") status.middleRisk += 1;
      else if (value === "high_risk") status.highRisk += 1;
      else status.notStarted += 1;
    }
    return status;
  }, [assignedProjects, payload]);

  const filteredProjects = useMemo(
    () => {
      const query = projectQuery.trim();
      if (!query) return [];
      return roadmapProjects.filter((project) => fuzzyProjectMatch(project, query));
    },
    [projectQuery, roadmapProjects],
  );

  const comparisonCandidateProjects = useMemo(
    () => roadmapProjects.filter((project) => project !== selectedProject),
    [roadmapProjects, selectedProject],
  );

  function setLocalCell(sheet: ScheduleSheetName, project: string, field: string, value: string) {
    setPayload((current) => {
      if (!current) return current;
      return {
        ...current,
        tables: {
          ...current.tables,
          [sheet]: {
            ...current.tables[sheet],
            [project]: { ...current.tables[sheet][project], [field]: value },
          },
        },
      };
    });
  }

  function stageCell(sheet: ScheduleSheetName, project: string, field: string, value: string) {
    if (!pageEditing || !domainEditAllowed) return;
    const week = sheet === domain?.heatmap ? heatmapWeek : sheet === domain?.issues ? issuesWeek : thisWeek;
    if (sheet !== domain?.heatmap && sheet !== domain?.issues) setLocalCell(sheet, project, field, value);
    else {
      const key = statusDraftKey(sheet, project, week);
      setStatusDrafts(current => ({ ...current, [key]: { ...(current[key] ?? statusHistory[statusKey(sheet, project)]?.[week] ?? {}), [field]: value } }));
    }
    const key = `${sheet}:${project}:${field}`;
    setPendingEdits((current) => ({ ...current, [key]: { sheet, project, field, value } }));
  }

  function stageIssueBlocks(update: (config: IssueBlocksConfig) => IssueBlocksConfig) {
    if (!domain || !selectedProject) return;
    const sheet = domain.issues, key = `${sheet}:${selectedProject}`;
    const current = issueBlockDrafts.current.get(key) ?? parseIssueBlocksConfig(issueRecord["Blocks Config"] ?? "", sheet);
    const next = update(current);
    issueBlockDrafts.current.set(key, next);
    stageCell(sheet, selectedProject, "Blocks Config", JSON.stringify(next));
  }

  function reorderIssueBlocks(ids: string[]) {
    stageIssueBlocks(config => ({ ...config, order: [...ids, ...config.order.filter(id => !ids.includes(id))] }));
  }

  function moveIssueBlockBy(id: string, offset: number) {
    const ids = visibleIssueBlocks.map(block => block.id);
    const index = ids.indexOf(id), target = index + offset;
    if (index < 0 || target < 0 || target >= ids.length) return;
    ids.splice(target, 0, ...ids.splice(index, 1));
    reorderIssueBlocks(ids);
  }

  function stageHeatmapComment(field: string, value: string) {
    if (!domain) return;
    const next = { ...heatmapComments };
    if (value) next[field] = value;
    else delete next[field];
    stageCell(domain.heatmap, selectedProject, "Comments Config", JSON.stringify(next));
  }

  function stageHeatmapConfig(next: HeatmapConfig) {
    if (domain) stageCell(domain.heatmap, selectedProject, "Options Config", JSON.stringify(storedHeatmapConfig(next)));
  }

  function renameCustomHeatmap(field:string,label:string) {
    const id=payload?.heatmapTemplates?.some(t=>t.scope===scope&&t.sheet===domain?.heatmap)?field:familyMap?.defaults.get(field)??field;
    if(id!==field&&domain&&heatmapComments[field]){
      const comments={...heatmapComments,[id]:heatmapComments[field]};
      delete comments[field];
      stageCell(domain.heatmap,selectedProject,"Comments Config",JSON.stringify(comments));
    }
    stageHeatmapConfig({...heatmapConfig,order:heatmapConfig.order.map(key=>key===field?id:key),
      custom:heatmapConfig.custom.map(item=>item.id===field?{...item,id,label}:item)});
  }

  function reorderHeatmapCard(source: string, target: string) {
    if (!domain || !pageEditing || !allHeatmapFields.includes(source) || !allHeatmapFields.includes(target)) return;
    if (familyMap && !cardGroups.some(g=>g.fields.includes(source)&&g.fields.includes(target))) return;
    const next = moveHeatmapField(orderHeatmapFields(allHeatmapFields, heatmapConfig.order), source, target);
    stageHeatmapConfig({ ...heatmapConfig, order: next });
  }

  function moveHeatmapCardBy(field: string, offset: number, visibleFields: string[]) {
    const index = visibleFields.indexOf(field);
    const target = visibleFields[index + offset];
    if (target) reorderHeatmapCard(field, target);
  }

  function addHeatmapItem() {
    const label = newHeatmapItem.trim();
    if (!domain || !label) return;
    const modules = familyMap?.modules ?? heatmapModules(domain.heatmap, heatmapRecord, heatmapConfig);
    if (matchingHeatmapModule(modules.filter(item => !heatmapConfig.hidden.includes(item.id)), { label })) {
      setMessage(`“${label}” already exists in this Heatmap.`);
      return;
    }
    const hidden = matchingHeatmapModule(modules.filter(item => heatmapConfig.hidden.includes(item.id)), { label });
    stageHeatmapConfig(hidden ? { ...heatmapConfig, hidden: heatmapConfig.hidden.filter(id => id !== hidden.id) }
      : { ...heatmapConfig, custom: [...heatmapConfig.custom, { id: `custom-${crypto.randomUUID()}`, label, risk: null }] });
    setMessage(null);
    setNewHeatmapItem("");
  }

  async function savePageChanges(targetWeek: string): Promise<boolean> {
    const edits = Object.values(pendingEdits);
    if (!domainEditAllowed) return false;
    if (!isStatusWeek(targetWeek) || targetWeek > thisWeek) {
      setMessage("Choose this week or a past week to save the report.");
      return false;
    }
    if (domain && edits.some(edit => edit.sheet === domain.heatmap) && hasBlankHeatmapLabel(edits, heatmapConfig, domain.heatmap)) {
      setMessage(`${domain.label} Heatmap labels cannot be empty. Enter a name or delete the option before saving.`);
      return false;
    }
    if (domain && issueBlockConfig && edits.some(edit => edit.sheet === domain.issues && edit.field === "Blocks Config") && hasBlankIssueBlockTitle(issueBlockConfig, domain.issues)) {
      setMessage("Text block titles cannot be empty. Name each visible block before saving.");
      return false;
    }
    const statusChanged = domain && edits.some(edit => edit.sheet === domain.heatmap || edit.sheet === domain.issues);
    const saveReport = domain && (statusChanged || targetWeek !== selectedWeek);
    const duplicate = saveReport && duplicateHeatmapModule(domain.heatmap, heatmapRecord, profile,familyMap?.modules);
    if (duplicate) {
      setMessage(`“${duplicate}” already exists in this Heatmap. Rename or remove the duplicate before saving.`);
      return false;
    }
    if (edits.length === 0 && !projectScheduleRef.current?.dirty && !saveReport) {
      setPageEditing(false);
      return true;
    }
    setSavingPage(true);
    setMessage(null);
    try {
      await projectScheduleRef.current?.save();
      const liveEdits = edits.filter(edit => edit.sheet === domain?.schedule || (payload?.storageMode !== 'unified' && targetWeek === thisWeek));
      if (liveEdits.length) {
        const response = await fetch("/api/schedule-dashboard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ edits: liveEdits }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Save failed");
      }
      if (liveEdits.length) historyReads.current.get(selectedProject)?.invalidate();
      if (domain && saveReport) {
        const records = ([[domain.heatmap, heatmapRecord], [domain.issues, issueRecord]] as const).map(([sheet, record]) => ({
          sheet, record: {...Object.fromEntries(Object.entries(record).filter(([field]) => (SCHEDULE_TABLES[sheet] as readonly string[]).includes(field))),
            ...(familyMap && sheet===domain.heatmap?{"Options Config":JSON.stringify(storedHeatmapConfig({...heatmapConfig,order:orderHeatmapFields(allHeatmapFields,heatmapConfig.order)}))}:{})},
        }));
        const response = await fetch("/api/status-history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: selectedProject, week: targetWeek, records }) });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to save weekly status version.");
        historyReads.current.get(selectedProject)?.invalidate();
        setStatusHistory(current => {
          const next = { ...current };
          for (const { sheet } of records) next[statusKey(sheet, selectedProject)] = { ...current[statusKey(sheet, selectedProject)], [targetWeek]: body.records[sheet] };
          return next;
        });
      }
      if (domain && saveReport) setStatusDrafts(current => {
        const next = { ...current };
        delete next[statusDraftKey(domain.heatmap, selectedProject, selectedWeek)];
        delete next[statusDraftKey(domain.issues, selectedProject, selectedWeek)];
        return next;
      });
      if (domain && targetWeek !== thisWeek && selectedWeek === thisWeek && liveStatusBeforeEdit.current) {
        const original = liveStatusBeforeEdit.current;
        setPayload(current => current ? { ...current, tables: { ...current.tables,
          [domain.heatmap]: { ...current.tables[domain.heatmap], [selectedProject]: original.heatmap },
          [domain.issues]: { ...current.tables[domain.issues], [selectedProject]: original.issues },
        } } : current);
      }
      if (domain && saveReport) setSelectedWeeks(current => ({ ...current, [weekKey]: targetWeek }));
      liveStatusBeforeEdit.current = null;
      setPendingEdits({});
      issueBlockDrafts.current.clear();
      setPageEditing(false);
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed");
      return false;
    } finally {
      setSavingPage(false);
    }
  }

  function resetPageEditor() {
    setSaveConfirmOpen(false);
    projectScheduleRef.current?.cancel();
    setScheduleDirty(false);
    setPageEditing(false);
    setPendingEdits({});
    setNewHeatmapItem("");
    issueBlockDrafts.current.clear();
    if (domain && liveStatusBeforeEdit.current) {
      const original = liveStatusBeforeEdit.current;
      setPayload(current => current ? { ...current, tables: { ...current.tables,
        [domain.schedule]: { ...current.tables[domain.schedule], [selectedProject]: original.schedule },
        [domain.heatmap]: { ...current.tables[domain.heatmap], [selectedProject]: original.heatmap },
        [domain.issues]: { ...current.tables[domain.issues], [selectedProject]: original.issues },
      } } : current);
    }
    if (domain) setStatusDrafts(current => {
      const next = { ...current };
      delete next[statusDraftKey(domain.heatmap, selectedProject, selectedWeek)];
      delete next[statusDraftKey(domain.issues, selectedProject, selectedWeek)];
      return next;
    });
    liveStatusBeforeEdit.current = null;
  }

  async function saveCell(sheet: ScheduleSheetName, project: string, field: string, value: string) {
    if (!canEdit) {
      setMessage("Sign in with an approved account to edit Schedule data.");
      return;
    }
    const previous = payload?.tables[sheet][project]?.[field] ?? "";
    const key = `${sheet}:${project}:${field}`;
    setLocalCell(sheet, project, field, value);
    setSavingKey(key);
    setMessage(null);
    try {
      const response = await fetch("/api/schedule-dashboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sheet, project, field, value }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Save failed");
    } catch (error) {
      setLocalCell(sheet, project, field, previous);
      setMessage(error instanceof Error ? error.message : "Save failed");
    } finally {
      setSavingKey((current) => (current === key ? null : current));
    }
  }


  function openProject(project: string) {
    setOverviewEditing(false);
    resetPageEditor();
    setSelectedProject(project);
    setProjectQuery("");
    setProjectPickerOpen(false);
    setWorkspace(current => current === "overview" ? "schedules" : current);
    setScheduleMenu(null);
    setCompareOpen(false);
    setCompareProjects([]);
    setCompareQuery("");
  }

  function openScheduleMenu(event: React.MouseEvent<HTMLElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pageEditing || overviewEditing) {
      setScheduleMenu(null);
      return;
    }
    const margin = 58;
    setScheduleMenu({
      x: Math.min(window.innerWidth - margin, Math.max(margin, event.clientX)),
      y: Math.min(window.innerHeight - margin, Math.max(margin, event.clientY)),
    });
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1600px] px-6 py-14 lg:px-10">
        <div className="h-7 w-64 animate-pulse rounded-lg bg-[#DDE6F5]" />
        <div className="mt-3 h-4 w-[420px] animate-pulse rounded bg-[#E8EDF5]" />
        <div className="mt-10 h-[420px] animate-pulse rounded-3xl border border-black/[0.05] bg-white" />
      </div>
    );
  }

  return (
    <div
      className="flex h-[calc(100vh-72px)] flex-col overflow-hidden bg-[#fafafa] px-5 pb-4 pt-4 text-[#0B1220] sm:px-8 lg:px-10"
      onContextMenuCapture={(event) => {
        if (!pageEditing && !overviewEditing) return;
        event.preventDefault();
        event.stopPropagation();
        setScheduleMenu(null);
      }}
    >
      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_48px_-20px_rgba(15,23,42,0.10)]"
      >
        <div className="relative z-20 flex gap-1 overflow-visible border-b border-black/[0.06] px-4 pt-3 sm:px-6 lg:px-8">
          {workspaceItems.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={pageEditing}
              onClick={() => {
                setOverviewEditing(false);
                resetPageEditor();
                setWorkspace(item.key);
                setSelectedProject("");
                setProjectQuery("");
                setProjectPickerOpen(false);
              }}
              className={`relative min-w-[165px] px-4 pb-4 pt-2 text-left outline-none transition-colors disabled:cursor-default disabled:opacity-55 ${workspace === item.key ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`}
            >
              <span className="block text-[13px] font-semibold">{item.label}</span>
              {item.description && <span className="mt-0.5 block text-[10px]">{item.description}</span>}
              {workspace === item.key && (
                <motion.span layoutId="workspace-active" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" />
              )}
            </button>
          ))}
          <button
            type="button"
            disabled={pageEditing}
            onClick={() => {
              setOverviewEditing(false);
              resetPageEditor();
              setWorkspace(workspace === "overview" ? "schedules" : workspace);
            }}
            className={`relative min-w-[165px] px-4 pb-4 pt-2 text-left outline-none transition-colors disabled:cursor-default disabled:opacity-55 ${workspace !== "overview" ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`}
          >
            <span className="block truncate text-[13px] font-semibold">
              {selectedProject || "Project workspace"}
            </span>
            {selectedProject && <span className="mt-0.5 block text-[10px]">Project workspace</span>}
            {workspace !== "overview" && (
              <motion.span layoutId="workspace-active" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" />
            )}
          </button>
          {workspace === "overview" && (
            <div className="ml-auto flex h-[48px] shrink-0 items-center gap-1 self-start rounded-xl border border-black/[0.055] bg-[#FBFCFE] px-2 shadow-[0_8px_22px_-20px_rgba(15,23,42,0.35)]">
              <span className="whitespace-nowrap px-2 text-[10px] font-semibold text-[#354158]">Health Summary</span>
              {HEALTH_ITEMS.map((item) => {
                const HealthIcon = item.icon;
                const active = draggedStatus === item.status;
                return (
                  <div
                    key={item.label}
                    draggable={overviewEditing}
                    title={overviewEditing ? `Drag ${item.label} onto a project` : item.label}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "copy";
                      event.dataTransfer.setData(
                        STATUS_DRAG_TYPE,
                        item.status || NOT_STARTED_DRAG_VALUE,
                      );
                      setDraggedStatus(item.status);
                    }}
                    onDragEnd={() => setDraggedStatus(null)}
                    className={`flex h-9 items-center gap-2 rounded-lg px-2 transition-[background-color,transform,box-shadow] ${
                      overviewEditing ? "cursor-grab active:cursor-grabbing" : "cursor-default"
                    } ${active ? "scale-[1.03] bg-white shadow-sm" : "hover:bg-white/85"}`}
                  >
                    <span
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full"
                      style={{ backgroundColor: item.tint, color: item.color }}
                    >
                      <HealthIcon size={16} weight="regular" aria-hidden="true" />
                    </span>
                    <span className="min-w-[52px]">
                      <span className="block text-[12px] font-semibold leading-3 tabular-nums text-[#172033]">
                        {healthStats[item.stat]}
                      </span>
                      <span className="mt-1 block whitespace-nowrap text-[8.5px] leading-none text-[#748196]">
                        {item.label}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {domain && selectedProject && (
            <div className="ml-auto flex h-[48px] items-center self-start">
              <StatusWeekControl
                week={selectedWeek}
                currentWeek={thisWeek}
                versions={{ ...heatmapVersions, ...issuesVersions }}
                disabled={savingPage || pageEditing || !heatmapVersions || !issuesVersions}
                pending={!!Object.keys(pendingEdits).length}
                onChange={week => {
                  issueBlockDrafts.current.clear();
                  setSelectedWeeks(current => ({ ...current, [weekKey]: week }));
                }}
              />
            </div>
          )}
          {workspace !== "overview" && (
            <div className={`relative h-[48px] w-[280px] shrink-0 self-start ${domain && selectedProject ? "ml-3" : "ml-auto"}`}>
              <label className="sr-only" htmlFor="project-workspace-picker">Select project</label>
              <input
                id="project-workspace-picker"
                type="search"
                disabled={pageEditing}
                value={projectQuery}
                onFocus={() => setProjectPickerOpen(Boolean(projectQuery.trim()))}
                onChange={(event) => {
                  const nextQuery = event.target.value;
                  setProjectQuery(nextQuery);
                  setProjectPickerOpen(Boolean(nextQuery.trim()));
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && filteredProjects[0]) openProject(filteredProjects[0]);
                  if (event.key === "Escape") setProjectPickerOpen(false);
                }}
                placeholder={selectedProject ? `Search project · ${selectedProject}` : "Search project"}
                autoComplete="off"
                className="h-10 w-full rounded-xl border border-black/[0.09] bg-[#FBFCFE] px-3.5 text-[12px] text-[#26344E] shadow-[0_8px_22px_-20px_rgba(15,23,42,0.4)] outline-none transition-colors placeholder:text-[#9AA6B8] focus:border-[#0066FF]/40 focus:bg-white disabled:cursor-not-allowed disabled:opacity-55"
              />
              <AnimatePresence>
                {projectPickerOpen && Boolean(projectQuery.trim()) && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.98 }}
                    animate={{ opacity: 1, y: 4, scale: 1 }}
                    exit={{ opacity: 0, y: -2, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute left-0 right-0 top-10 z-50 max-h-[310px] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.34)]"
                  >
                    {filteredProjects.length > 0 ? (
                      filteredProjects.map((project) => (
                        <button
                          key={project}
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => openProject(project)}
                          className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-[12px] font-medium text-[#26344E] transition-colors hover:bg-[#F2F6FC] focus-visible:bg-[#F2F6FC] focus-visible:outline-none"
                        >
                          <span className="truncate">{project}</span>
                          <span className="ml-3 shrink-0 text-[9.5px] text-[#8A97AA]">
                            {payload?.projectMeta[project]?.productFamily || "Uncategorized"}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-4 text-center text-[11px] text-[#8A97AA]">No matching projects</p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      <WorkspaceReadsContext.Provider value={workspaceReads}><main className="min-h-0 flex-1 flex flex-col overflow-hidden px-6 py-8 lg:px-8">
        {domain && pageEditing && !selectedWeek && <p className="mb-3 rounded-xl bg-[#F2F5FA] px-4 py-3 text-[11px] text-[#718096]">Unsaved draft. Existing source data is available for review; it will belong to a week only after you confirm Save.</p>}
        {message && <div role="alert" className="mb-3 flex shrink-0 items-center justify-between gap-3 rounded-xl bg-[#FFF4F4] px-4 py-3 text-[12px] text-[#A3323B]"><span>{message}</span><button type="button" aria-label="Dismiss error" onClick={() => setMessage(null)}><X size={14} /></button></div>}
        {workspace !== "overview" && selectedProject && (
          <div className="mb-7 flex shrink-0 max-w-full overflow-x-auto rounded-xl border border-black/[0.07] bg-[#F2F5FA] p-1">
            {projectWorkspaceItems.map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={pageEditing && item.key !== workspace}
                onClick={() => setWorkspace(item.key)}
                className={`relative shrink-0 rounded-lg px-4 py-2 text-[12px] font-medium transition-colors disabled:cursor-default disabled:opacity-50 ${workspace === item.key ? "text-[#0B1220]" : "text-[#718096] hover:text-[#33415C]"}`}
              >
                {workspace === item.key && (
                  <motion.span layoutId="project-workspace-active" className="absolute inset-0 rounded-lg border border-black/[0.06] bg-white shadow-sm" />
                )}
                <span className="relative">{item.label}</span>
              </button>
            ))}
          </div>
        )}
        <div ref={workspaceContentRef} className={workspace === "scheduleOverview" || workspace === "fty" || workspace === "titc" || workspace === "altDvt" || workspace === "edart" ? "min-h-0 flex-1 flex flex-col overflow-hidden" : "min-h-0 flex-1 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"}>
          {workspace === "edart" && selectedProject && <ProjectDart key={selectedProject} project={selectedProject} canEdit={payload?.canEditScopes?.hw ?? canEdit} editing={pageEditing} onEdit={setPageEditing}/>}
        <AnimatePresence mode="wait">
          {workspace === "altDvt" && selectedProject && <ProjectAltDvt key={"alt:"+selectedProject} project={selectedProject} canEdit={payload?.canEditScopes?.hw ?? canEdit} editing={pageEditing} onEdit={setPageEditing}/>}
          {(workspace === "fty" || workspace === "titc") && selectedProject && <ProjectFty key={workspace+":"+selectedProject} kind={workspace} project={selectedProject} canEdit={payload?.canEditScopes?.hw ?? canEdit} editing={pageEditing} onEdit={setPageEditing}/>}
          {workspace === "scheduleOverview" && selectedProject && <motion.div key={`schedule-overview:${selectedProject}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="min-h-0 flex-1 overflow-hidden"><ScheduleOverviewWorkspace key={selectedProject} project={selectedProject} /></motion.div>}
          {workspace === "overview" && (
            <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
              <div className="min-w-0 overflow-x-auto px-px pb-2 pt-1">
                <div style={{ gridTemplateColumns: `repeat(${overviewStages.length}, minmax(112px, 1fr))`, minWidth: Math.max(1120, overviewStages.length * 112) }} className="grid h-[calc(100vh-210px)] min-h-[520px] max-h-[760px] overflow-hidden rounded-[17px] border border-black/[0.055] bg-[#FCFDFE]">
                  {overviewStages.map((phase, index) => {
                    return (
                      <section
                        key={phase}
                        className={`relative flex min-h-0 flex-col bg-[#FCFDFE] px-3 pb-3 ${index > 0 ? "border-l border-black/[0.055]" : ""}`}
                      >
                        <div className="sticky top-0 z-10 shrink-0 bg-[#FCFDFE] pb-3 pt-4">
                          <div className="relative flex h-5 items-center justify-center">
                            <span className="absolute left-0 text-[9px] font-medium tracking-[0.12em] text-[#9AA6B8]">
                              {String(index + 1).padStart(2, "0")}
                            </span>
                            <h3 className="text-center text-[13px] font-semibold tracking-[-0.015em] text-[#172033]">{phase}</h3>
                          </div>
                          <p className="mt-2 text-center text-[10px] font-medium tabular-nums text-[#70809A]">
                            {phaseGroups[phase].length} {phaseGroups[phase].length === 1 ? "project" : "projects"}
                          </p>
                          <div className="relative mt-3 h-px bg-[#2F80ED]">
                            <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1672E8] shadow-[0_0_0_2px_rgba(255,255,255,0.9)]" />
                          </div>
                        </div>
                        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pt-3 pr-0.5">
                          {phaseGroups[phase].map((project) => (
                            <StageProjectCard
                              key={project}
                              project={project}
                              productFamily={payload?.projectMeta[project]?.productFamily}
                              owner={payload?.tables["HW Schedule"][project]?.Owner}
                              status={(payload?.tables["HW Schedule"][project]?.Status ?? "") as ProjectStatusValue}
                              canEdit={overviewEditing}
                              onComplete={project => void saveCell("HW Schedule", project, "Phase", COMPLETED_PROJECT)}
                              onOpen={openProject}
                              onStatusDrop={(targetProject, status) => {
                                saveCell("HW Schedule", targetProject, "Status", status);
                                setDraggedStatus(null);
                              }}
                            />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}

          {domain && selectedProject && (
            <motion.div key="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}>
              <div onContextMenuCapture={openScheduleMenu}><ProjectStatusSchedule key={selectedProject} ref={projectScheduleRef} project={selectedProject} domain={domain.label === "HW" ? "Main" : domain.label as "SW" | "Camera"} editing={pageEditing} onDirty={setScheduleDirty} onPhaseChange={overviewPhase => setPayload(current => current ? { ...current, mainSchedules: { ...current.mainSchedules, [selectedProject]: { version: 0, columns: [], ...current.mainSchedules?.[selectedProject], overviewPhase } } } : current)} owner={
                <div className="flex justify-end items-center gap-2 text-[11px] text-[#8794AA]">
                  {domain.label === "HW" && canEdit && payload?.tables["HW Schedule"][selectedProject]?.Phase === COMPLETED_PROJECT && <button type="button" disabled={!!savingKey} onClick={() => void saveCell("HW Schedule", selectedProject, "Phase", "")} className="rounded-lg bg-[#EEF4FF] px-3 py-2 font-medium text-[#0066FF]">Reopen in Overview</button>}
                  <span>Owner</span>{pageEditing ? <input aria-label="Schedule owner" className="rounded-lg border border-black/[0.08] px-3 py-2" value={payload?.tables[domain.schedule][selectedProject]?.Owner ?? ""} onChange={event => stageCell(domain.schedule, selectedProject, "Owner", event.target.value)} /> : <span>{payload?.tables[domain.schedule][selectedProject]?.Owner || "Not assigned"}</span>}
                </div>
              } /></div>

              <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(320px,1fr)_minmax(0,2fr)]">
                <section className="min-w-0 rounded-2xl border border-black/[0.07] bg-white p-4 shadow-[0_18px_50px_-38px_rgba(11,18,32,0.55)]">
                  <div className="flex flex-nowrap items-center gap-2 overflow-x-auto border-b border-black/[0.06] pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <p className="mr-auto text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Heatmap</p>
                    {pageEditing && HEATMAP_RISK_ORDER.map(risk => {
                      const { label, tint } = heatmapRiskStyle(risk);
                      return (
                      <button
                        key={risk ?? "unrated"}
                        type="button"
                        aria-label={label}
                        draggable
                        onDragStart={event => {
                          event.dataTransfer.effectAllowed = "copy";
                          event.dataTransfer.setData(HEATMAP_RISK_DRAG_TYPE, risk ?? "unrated");
                        }}
                        className="size-5 shrink-0 cursor-grab rounded-[4px] border border-black/[0.07] active:cursor-grabbing"
                        style={{ backgroundColor: tint }}
                      />
                    );})}
                  </div>
                  {pageEditing && <p className="mt-2 text-[10px] text-[#7A8799]">Click a card’s color dot to cycle its risk. Drag a card’s handle to reorder, or focus it and use the arrow keys.{domain.heatmap === "Camera Heatmap" ? " Camera cards stay within their group." : ""}</p>}
                  {pageEditing && (
                    <div className="mt-3 flex items-center gap-2 rounded-xl border border-black/[0.06] bg-[#F7F9FC] p-2">
                      <input
                        type="text"
                        value={newHeatmapItem}
                        onChange={(event) => setNewHeatmapItem(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter") return;
                          event.preventDefault();
                          addHeatmapItem();
                        }}
                        placeholder="New heatmap option"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-black/[0.08] bg-white px-2.5 text-[10px] text-[#26344E] outline-none focus:border-[#0066FF]/40"
                      />
                      <button
                        type="button"
                        onClick={addHeatmapItem}
                        className="flex h-8 items-center gap-1 rounded-lg bg-[#0B1220] px-2.5 text-[10px] font-semibold text-white active:scale-[0.97]"
                      >
                        <Plus size={12} weight="bold" aria-hidden="true" /> Add
                      </button>
                    </div>
                  )}
                  {!heatmapHasVersion && !showBasicFormat && !pageEditing ? <p className="py-12 text-center text-[12px] text-[#8A95A8]">{selectedWeek ? "No Heatmap was saved for this week." : "No saved Heatmap report."}</p> : <div className="mt-4 space-y-4">
                    {heatmapRows.map(({vertical,groups})=><div key={groups[0].group} className={vertical?"grid grid-flow-col auto-cols-[minmax(7rem,1fr)] gap-2 overflow-x-auto":undefined}>{groups.map(({group,fields})=>(
                    <div key={group} className={vertical?"min-w-0 space-y-2":"grid grid-cols-4 gap-2"}>
                      {groupedHeatmap&&<h3 className={(vertical?"text-center":"col-span-full text-left")+" text-[10px] font-semibold uppercase tracking-[0.14em] text-[#53627A]"}>{group||"Other"}</h3>}
                      {fields.map((field) => {
                        const customItem = heatmapConfig.custom.find(item => item.id === field);
                        if (customItem) return (
                          <HeatmapCell
                            key={`${heatmapWeek}:${field}:${pageEditing}`}
                            field={field}
                            display={customItem.label}
                            risk={customItem.risk}
                            comment={heatmapComments[field] ?? ""}
                            canEdit={pageEditing}
                            canRename={pageEditing}
                            reorderColumns={vertical?1:4}
                            onReorderDrop={reorderHeatmapCard}
                            onReorderMove={(source, offset) => moveHeatmapCardBy(source, offset, fields)}
                            onCommentChange={(value) => stageHeatmapComment(field, value)}
                            onRiskChange={risk => stageHeatmapConfig({ ...heatmapConfig, custom: heatmapConfig.custom.map(item => item.id === field ? { ...item, risk } : item) })}
                            onLabelSave={(label) => renameCustomHeatmap(field,label)}
                            onDelete={pageEditing ? () => stageHeatmapConfig(familyMap?.defaults.has(field)
                              ? {...heatmapConfig,hidden:[...new Set([...heatmapConfig.hidden,field])]}
                              : { ...heatmapConfig, custom: heatmapConfig.custom.filter(item => item.id !== field) }) : undefined}
                          />
                        );
                        return (
                            <HeatmapCell
                              key={`${heatmapWeek}:${field}:${pageEditing}`}
                              field={field}
                              display={heatmapDisplayLabel(heatmapRecord[`${field} Label`], familyMap?.modules.find(m=>m.id===field)?.label??field)}
                              risk={heatmapRisk(heatmapRecord[field])}
                              comment={heatmapComments[field] ?? ""}
                              canEdit={pageEditing}
                              reorderColumns={vertical?1:4}
                              onCommentChange={(value) => stageHeatmapComment(field, value)}
                              canRename={pageEditing}
                              onReorderDrop={reorderHeatmapCard}
                              onReorderMove={(source, offset) => moveHeatmapCardBy(source, offset, fields)}
                              onRiskChange={risk => stageCell(domain.heatmap, selectedProject, field, risk ?? "")}
                              onLabelSave={(label) => stageCell(domain.heatmap, selectedProject, `${field} Label`, label)}
                              onDelete={pageEditing ? () => stageHeatmapConfig({ ...heatmapConfig, hidden: [...new Set([...heatmapConfig.hidden, field])] }) : undefined}
                            />
                        );
                      })}
                    </div>
                    ))}</div>)}</div>}
                </section>

                <section className="min-w-0 rounded-2xl border border-black/[0.07] bg-[#FBFCFE] p-4">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Executive summaries &amp; issues</p>
                    {pageEditing && <div className="flex items-center gap-2">
                      {!!issueBlockConfig?.hidden.length && <button type="button" className="rounded-lg px-3 py-1.5 text-[11px] font-medium text-[#526078] hover:bg-[#EEF2F8]" onClick={() => stageIssueBlocks(config => ({ ...config, hidden: [] }))}>Restore deleted ({issueBlockConfig.hidden.length})</button>}
                      <button type="button" className="flex items-center gap-1 rounded-lg bg-[#EDF3FF] px-3 py-1.5 text-[11px] font-semibold text-[#2563EB] hover:bg-[#E4EDFF]" onClick={() => stageIssueBlocks(config => ({ ...config, custom: [...config.custom, { id: `custom:${crypto.randomUUID()}`, title: "", body: "", format: "" }] }))}><Plus size={13} /> Add text block</button>
                    </div>}
                  </div>
                  <Reorder.Group as="div" axis="y" values={visibleIssueBlocks.map(block => block.id)} onReorder={ids => { if (pageEditing) reorderIssueBlocks(ids); }} className="space-y-3">
                    {(issuesHasVersion || showBasicFormat || pageEditing) && visibleIssueBlocks.map((block) => (
                      <IssueEditor
                        key={`${domain.issues}:${selectedProject}:${issuesWeek}:${block.id}`}
                        field={block.field ?? block.id}
                        sheet={domain.issues}
                        project={selectedProject}
                        value={block.body}
                        formatValue={block.format}
                        title={block.title}
                        canEdit={pageEditing}
                        reorderId={pageEditing ? block.id : undefined}
                        onMove={pageEditing ? offset => moveIssueBlockBy(block.id, offset) : undefined}
                        onTitleChange={pageEditing ? title => stageIssueBlocks(config => block.field
                          ? { ...config, titles: { ...config.titles, [block.field!]: title } }
                          : { ...config, custom: config.custom.map(item => item.id === block.id ? { ...item, title } : item) }) : undefined}
                        onDelete={pageEditing ? () => stageIssueBlocks(config => ({ ...config, hidden: [...new Set([...config.hidden, block.id])] })) : undefined}
                        onSave={block.field ? stageCell : (_sheet, _project, field, value) => stageIssueBlocks(config => ({ ...config, custom: config.custom.map(item => item.id === block.id
                          ? { ...item, [field.endsWith(" Format") ? "format" : "body"]: value }
                          : item) }))}
                      />
                    ))}
                    {!issuesHasVersion && !showBasicFormat && !pageEditing ? <p className="py-8 text-center text-[12px] text-[#8A95A8]">{selectedWeek ? "No executive summary or issues were saved for this week." : "No saved executive summary or issues report."}</p> : !visibleIssueBlocks.length && <p className="py-8 text-center text-[12px] text-[#8A95A8]">No text blocks are visible. {pageEditing ? "Add a block or restore deleted blocks." : "Choose Edit to add a block."}</p>}
                  </Reorder.Group>
                </section>
              </div>
            </motion.div>
          )}

          {workspace !== "overview" && !selectedProject && <EmptyProjectWorkspace />}

          {projectWorkspaceItems
            .filter((item) => item.placeholder && item.key === workspace)
            .map((item) => (
              <motion.div
                key={item.key}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="rounded-2xl border border-black/[0.07] bg-[#FBFCFE] px-6 py-10"
              >
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">
                  Project workspace
                </p>
                <h2 className="mt-2 text-[24px] font-semibold tracking-[-0.025em] text-[#0B1220]">
                  {item.label}
                </h2>
                <p className="mt-2 text-[13px] text-[#718096]">
                  This tab is ready. Google Sheets connection will be added later.
                </p>
              </motion.div>
            ))}
        </AnimatePresence>
        </div>
      </main></WorkspaceReadsContext.Provider>
      </motion.section>

      {((workspace === "overview" && canEdit) || (domain && selectedProject && domainEditAllowed)) && (
        <div className="workspace-floating-actions flex items-center gap-2">
          {domain && selectedProject && pageEditing && (Object.keys(pendingEdits).length > 0 || scheduleDirty) && (
            <span className="flex h-9 items-center rounded-full bg-[#FFF3D8] px-3 text-[11px] font-semibold text-[#9A6418] shadow-[0_10px_26px_-12px_rgba(154,100,24,0.4)]">
              {Object.keys(pendingEdits).length + Number(scheduleDirty)} unsaved
            </span>
          )}
          {(overviewEditing || pageEditing) && <button type="button" disabled={savingPage} onClick={() => {
            resetPageEditor();
            setOverviewEditing(false);
            setScheduleMenu(null);
            setDraggedStatus(null);
            setMessage(null);
          }} className="h-12 rounded-full border border-black/[0.07] bg-white px-6 text-[14px] font-semibold text-[#526078] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.15)] transition-colors hover:bg-[#F1F4F8] disabled:opacity-60">Cancel</button>}
          <motion.button
            ref={saveButtonRef}
            type="button"
            disabled={savingPage || !!(domain && (!heatmapVersions || !issuesVersions))}
            onClick={() => {
              if (workspace === "overview") {
                setOverviewEditing((current) => !current);
                setScheduleMenu(null);
                return;
              }
              if (pageEditing) {
                setMessage(null);
                setSaveWeek(currentStatusWeek());
                setSaveConfirmOpen(true);
              }
              else {
                setScheduleMenu(null);
                if (domain) liveStatusBeforeEdit.current = {
                  schedule: { ...payload?.tables[domain.schedule][selectedProject] },
                  heatmap: { ...payload?.tables[domain.heatmap][selectedProject] },
                  issues: { ...payload?.tables[domain.issues][selectedProject] },
                };
                if (domain && !selectedWeek) setStatusDrafts(current => ({ ...current,
                  [statusDraftKey(domain.heatmap, selectedProject, "")]: { ...payload?.tables[domain.heatmap][selectedProject] },
                  [statusDraftKey(domain.issues, selectedProject, "")]: { ...payload?.tables[domain.issues][selectedProject] },
                }));
                setPageEditing(true);
              }
            }}
            className={`flex h-12 items-center gap-2 rounded-full px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-60 ${overviewEditing || pageEditing ? "bg-[#0B1220] hover:bg-[#1F2937]" : "bg-[#2563EB] hover:bg-[#1d4ed8]"}`}
          >
            {overviewEditing || pageEditing ? <Check size={15} weight="bold" aria-hidden="true" /> : <PencilSimple size={15} weight="bold" aria-hidden="true" />}
            {savingPage ? "Saving…" : workspace === "overview" ? (overviewEditing ? "Save" : "Edit") : (pageEditing ? "Save" : "Edit")}
          </motion.button>
        </div>
      )}

      {typeof document !== "undefined" && createPortal(
        <AnimatePresence>
          {saveConfirmOpen && domain && (
            <motion.div
              key="status-save-confirmation"
              className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0B1220]/30 p-4 backdrop-blur-[4px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={event => { if (event.target === event.currentTarget && !savingPage) { setSaveConfirmOpen(false); saveButtonRef.current?.focus(); } }}
            >
              <motion.section
                role="dialog"
                aria-modal="true"
                aria-labelledby="status-save-title"
                aria-describedby="status-save-description"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
                transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: "easeOut" }}
                onKeyDown={event => {
                  if (event.key !== "Tab") return;
                  const weekTrigger = event.currentTarget.querySelector<HTMLButtonElement>(".apple-date-trigger");
                  if (event.shiftKey && document.activeElement === weekTrigger) { event.preventDefault(); confirmSaveRef.current?.focus(); }
                  if (!event.shiftKey && document.activeElement === confirmSaveRef.current) { event.preventDefault(); weekTrigger?.focus(); }
                }}
                className="max-h-[calc(100dvh-32px)] w-full max-w-[430px] overflow-y-auto overscroll-contain rounded-[22px] border border-white/80 bg-white/95 p-6 shadow-[0_32px_90px_-30px_rgba(11,18,32,0.5)] backdrop-blur-2xl"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#58739A]">{domain.label} status · {selectedProject}</p>
                <h2 id="status-save-title" className="mt-2 text-[21px] font-semibold tracking-[-0.025em] text-[#0B1220]">Save to {statusWeekNumber(saveWeek)}?</h2>
                <p id="status-save-description" className="mt-2 text-[13px] font-medium text-[#40506A]">{statusWeekLabel(saveWeek).replaceAll("-", "/")}</p>
                <p className="mt-5 text-[11px] font-semibold text-[#526078]">Choose save week</p>
                <AppleDatePicker inlineCalendar ariaLabel="Choose save week" value={saveWeek} disabled={savingPage} onChange={date => { const week = statusWeekStart(date); if (week) { setSaveWeek(week); setMessage(null); } }} max={statusWeekLabel(thisWeek).split(' — ')[1]} className="mt-2 [&_.apple-date-trigger]:h-10" />
                {saveWeek !== selectedWeek && (heatmapVersions?.[saveWeek] || issuesVersions?.[saveWeek]) && <p className="mt-3 rounded-xl bg-[#FFF5DC] px-3 py-2 text-[11px] text-[#8B5A12]">This week already has a saved status. Confirming will replace its Heatmap and text blocks with the version currently shown.</p>}
                <p className="mt-3 text-[12px] leading-5 text-[#718096]">Heatmap and Executive summaries &amp; issues will be saved to this weekly version. Schedule changes update the shared live schedule.</p>
                {message && <p role="alert" className="mt-3 rounded-xl bg-[#FFF4F4] px-3 py-2 text-[11px] text-[#A3323B]">{message}</p>}
                <div className="mt-6 flex justify-end gap-2">
                  <button ref={cancelSaveRef} type="button" disabled={savingPage} onClick={() => { setSaveConfirmOpen(false); saveButtonRef.current?.focus(); }} className="h-10 rounded-xl bg-[#F1F4F8] px-4 text-[12px] font-semibold text-[#526078] transition-colors hover:bg-[#E8EDF4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8BADE4] disabled:opacity-50">Cancel</button>
                  <button ref={confirmSaveRef} type="button" disabled={savingPage} onClick={async () => { if (await savePageChanges(saveWeek)) { setSaveConfirmOpen(false); saveButtonRef.current?.focus(); } }} className="h-10 rounded-xl bg-[#0B1220] px-4 text-[12px] font-semibold text-white transition-colors hover:bg-[#26344E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8BADE4] disabled:opacity-50">{savingPage ? "Saving…" : "Confirm save"}</button>
                </div>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {scheduleMenu && createPortal(
        <AnimatePresence>
          <motion.button
            key="schedule-menu-dismiss"
            type="button"
            aria-label="Close schedule menu"
            className="fixed inset-0 z-[79] cursor-default bg-transparent"
            onClick={() => setScheduleMenu(null)}
            onContextMenu={(event) => { event.preventDefault(); setScheduleMenu(null); }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          />
          <motion.button
            key="schedule-compare-action"
            type="button"
            aria-label="Compare schedules"
            style={{ left: scheduleMenu.x, top: scheduleMenu.y }}
            onClick={() => {
              setScheduleMenu(null);
              setCompareQuery("");
              setCompareProjects([]);
              setCompareOpen(true);
            }}
            initial={{ opacity: 0, scale: 0.2, rotate: -16, filter: "blur(8px)" }}
            animate={{ opacity: 1, scale: 1, rotate: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.35, rotate: 10, filter: "blur(6px)" }}
            transition={{ type: "spring", stiffness: 430, damping: 28 }}
            className="fixed z-[80] flex h-[86px] w-[86px] -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center justify-center gap-1 rounded-full border border-white/80 bg-white/82 text-[#172033] shadow-[0_20px_55px_-18px_rgba(11,18,32,0.48)] backdrop-blur-2xl active:scale-[0.94]"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#EAF3FF] text-[#0066FF]"><ArrowsLeftRight size={17} weight="bold" aria-hidden="true" /></span>
            <span className="text-[10px] font-semibold">Compare</span>
          </motion.button>
        </AnimatePresence>,
        document.body,
      )}

      <AnimatePresence>
        {compareOpen && domain && selectedProject && (
          <ScheduleCompareDialog
            key={`${domain.schedule}:${selectedProject}`}
            currentProject={selectedProject}
            selectedProjects={compareProjects}
            candidateProjects={comparisonCandidateProjects}
            query={compareQuery}
            sheet={domain.schedule}
            projectMeta={payload?.projectMeta ?? {}}
            onQueryChange={setCompareQuery}
            onToggleProject={(project) => setCompareProjects((current) => current.includes(project) ? current.filter((item) => item !== project) : [...current, project])}
            onSetProjects={setCompareProjects}
            onClose={() => { setCompareOpen(false); setCompareQuery(""); }}
          />
        )}
      </AnimatePresence>

    </div>
  );
}
