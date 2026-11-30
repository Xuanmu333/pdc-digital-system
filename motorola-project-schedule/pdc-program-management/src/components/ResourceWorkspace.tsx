"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import AppleSelect from "@/components/AppleSelect";
import { Archive, ArrowCounterClockwise, CaretLeft, CaretRight, Check, DotsSixVertical, PencilSimple, Plus, Trash, X } from "@phosphor-icons/react";
import {
  RESOURCE_ARCHIVED_PROJECT, RESOURCE_GROUPS, currentResourcePeriod, formatFte, isValidPeriod, moveResourceRow, offsetResourcePeriod, periodLabel, periodTotals, resourceEntriesInOrder, resourcePeriods,
  type AllocationRecord, type CapacityRecord, type ResourceData, type ResourceGroupId, type ResourceProjectRow,
} from "@/lib/resource-model";

type ResourceResponse = ResourceData & { permissions: Record<ResourceGroupId, "view" | "edit" | null> };
type MatrixRow = { id: string; function: string; project: string; source: "roadmap" | "other"; values: Record<string, string> };
type MatrixDraft = { headcounts: Record<string, Record<string, string>>; archivedTotals: Record<string, Record<string, string>>; rows: MatrixRow[]; archived: string[] };
type GapDisplay = "percent" | "people";

async function fetchResource(): Promise<ResourceResponse> {
  const response = await fetch("/api/resource", { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Unable to load Resource");
  return result;
}

function gapLabel(gap: number | null, display: GapDisplay) {
  return gap === null ? "—" : `${gap > 0 ? "+" : ""}${display === "percent" ? `${Math.round(gap)}%` : formatFte(gap)}`;
}

function gapTone(gap: number | null) {
  return gap === null ? "text-[#8A96AB]" : gap < 0 ? "text-[#C34048]" : "text-[#17835B]";
}

function cardGap(data: ResourceData, group: ResourceGroupId, period: string, functionName: string, display: GapDisplay) {
  const total = periodTotals(data, group, period, functionName);
  if (display === "percent") return total.gap;
  const hasData = data.capacities.some((item) => item.group === group && item.period === period && item.function === functionName)
    || data.allocations.some((item) => item.group === group && item.period === period && item.function === functionName);
  return hasData ? total.headcount - total.demand : null;
}

function archiveKey(functionName: string, project: string) {
  return `${functionName}\u0000${project}`;
}

function allocationSource(item: AllocationRecord | ResourceProjectRow, projects: string[]) {
  return item.source ?? (projects.includes(item.project) ? "roadmap" : "other");
}

function withTpmProjects(rows: MatrixRow[], functions: readonly string[]) {
  const next = [...rows];
  for (const row of rows) {
    const project = row.project.trim();
    if (row.function !== "TPM" || row.source !== "roadmap" || !project) continue;
    for (const functionName of functions) {
      if (functionName !== "TPM" && !next.some((item) => item.function === functionName && item.project.trim() === project)) {
        next.push({ id: crypto.randomUUID(), function: functionName, project, source: row.source, values: {} });
      }
    }
  }
  return next;
}

function renameTpmProject(rows: MatrixRow[], rowId: string, value: string, archived: string[]) {
  const target = rows.find((row) => row.id === rowId);
  const previousName = target?.project.trim();
  const nextName = value.trim();
  return rows.flatMap((row) => {
    if (row.id === rowId) return [{ ...row, project: value }];
    const followsTpm = target?.function === "TPM" && target.source === "roadmap" && previousName && row.function !== "TPM" && row.project.trim() === previousName && row.source === target.source
      && Object.values(row.values).every((amount) => !amount.trim()) && !archived.includes(archiveKey(row.function, previousName));
    if (!followsTpm) return [row];
    if (!nextName || rows.some((item) => item.id !== row.id && item.function === row.function && item.project.trim() === nextName)) return [];
    return [{ ...row, project: value }];
  });
}

function draftFromData(data: ResourceData, groupId: ResourceGroupId, year: number): MatrixDraft {
  const group = RESOURCE_GROUPS.find((item) => item.id === groupId)!;
  const headcounts = Object.fromEntries(group.functions.map((name) => [name, {} as Record<string, string>]));
  data.capacities.filter((item) => item.group === groupId && item.period.startsWith(`${year}-`))
    .forEach((item) => { headcounts[item.function][item.period] = String(item.headcount); });
  const archivedTotals = Object.fromEntries(group.functions.map((name) => [name, {} as Record<string, string>]));
  const rows = new Map<string, MatrixRow>();
  resourceEntriesInOrder(data.allocations, data.projectRows).filter((item) => item.group === groupId && item.period.startsWith(`${year}-`)).forEach((item) => {
    if (item.project === RESOURCE_ARCHIVED_PROJECT) {
      if ("fte" in item) archivedTotals[item.function][item.period] = String(item.fte);
      return;
    }
    const key = `${item.function}\u0000${item.project}`;
    if (!rows.has(key)) rows.set(key, { id: key, function: item.function, project: item.project, source: allocationSource(item, data.projects), values: {} });
    if ("fte" in item) rows.get(key)!.values[item.period] = String(item.fte);
  });
  return { headcounts, archivedTotals, rows: withTpmProjects([...rows.values()], group.functions), archived: data.archivedProjects.filter((item) => item.group === groupId).map((item) => archiveKey(item.function, item.project)) };
}

function defaultStaffingRange() {
  const current = currentResourcePeriod("month");
  return [offsetResourcePeriod(current, "month", -9), offsetResourcePeriod(current, "month", 3)] as const;
}

function smoothPath(points: Array<{ x: number; y: number }>) {
  if (!points.length) return "";
  if (points.length === 1) return `M${points[0].x},${points[0].y}`;
  const slopes = points.slice(1).map((point, index) => (point.y - points[index].y) / (point.x - points[index].x));
  const tangents = points.map((_, index) => {
    if (index === 0) return slopes[0];
    if (index === points.length - 1) return slopes.at(-1)!;
    const before = slopes[index - 1];
    const after = slopes[index];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points.slice(1).reduce((path, point, index) => {
    const previous = points[index];
    const third = (point.x - previous.x) / 3;
    return `${path} C${previous.x + third},${previous.y + tangents[index] * third} ${point.x - third},${point.y - tangents[index + 1] * third} ${point.x},${point.y}`;
  }, `M${points[0].x},${points[0].y}`);
}

function ResourceChart({ data, groupId, functionName }: { data: ResourceData; groupId: ResourceGroupId; functionName: string | null }) {
  const group = RESOURCE_GROUPS.find((item) => item.id === groupId)!;
  const [defaultRange] = useState(defaultStaffingRange);
  const [rangeStart, setRangeStart] = useState(defaultRange[0]);
  const [rangeEnd, setRangeEnd] = useState(defaultRange[1]);
  const currentYear = new Date().getFullYear();
  const dataPeriods = [...data.capacities, ...data.allocations].filter((item) => item.group === groupId && isValidPeriod(item.period, group.cadence)).map((item) => item.period);
  const dataYears = dataPeriods.map((item) => Number(item.slice(0, 4))).filter((year) => year >= 2000 && year <= 2100);
  const firstYear = Math.min(currentYear, Number(rangeStart.slice(0, 4)), ...dataYears);
  const lastYear = Math.max(currentYear, Number(rangeEnd.slice(0, 4)), ...dataYears);
  const allPeriods = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index)
    .flatMap((year) => resourcePeriods(year, group.cadence));
  const periods = allPeriods.filter((item) => item >= rangeStart && item <= rangeEnd);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const totalsByPeriod = periods.map((period) => periodTotals(data, groupId, period, functionName ?? undefined));
  const gaps = totalsByPeriod.map((total) => total.gap);
  const populated = gaps.filter((value): value is number => value !== null);
  const hasEntries = [...data.capacities, ...data.allocations].some((item) => item.group === groupId && (!functionName || item.function === functionName) && item.period >= rangeStart && item.period <= rangeEnd);
  const plotRef = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(1000);
  useEffect(() => {
    if (!hasEntries || !plotRef.current) return;
    const observer = new ResizeObserver(([entry]) => setPlotWidth(Math.max(760, Math.round(entry.contentRect.width))));
    observer.observe(plotRef.current);
    return () => observer.disconnect();
  }, [hasEntries]);
  const maxAbs = Math.max(20, Math.ceil(Math.max(...populated.map(Math.abs), 0) / 10) * 10);
  const left = 54;
  const right = plotWidth - 128;
  const top = 25;
  const bottom = 270;
  const x = (index: number) => periods.length === 1 ? (left + right) / 2 : left + (index / (periods.length - 1)) * (right - left);
  const y = (gap: number) => top + ((maxAbs - gap) / (2 * maxAbs)) * (bottom - top);
  const zero = y(0);
  const legendX = plotWidth - 110;
  const surplusLegendY = (top + zero) / 2 - 13;
  const shortageLegendY = zero + (bottom - zero) / 3 - 13;
  const segments: Array<Array<{ x: number; y: number }>> = [];
  let segment: Array<{ x: number; y: number }> = [];
  gaps.forEach((gap, index) => {
    if (gap === null) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push({ x: x(index), y: y(gap) });
  });
  if (segment.length) segments.push(segment);
  const currentIndex = periods.indexOf(currentResourcePeriod(group.cadence));
  const hoveredPeriod = hoveredIndex === null ? null : periods[hoveredIndex];
  const hoveredTotals = hoveredIndex === null ? null : totalsByPeriod[hoveredIndex];
  const hoveredGap = hoveredTotals?.gap ?? null;
  const hoverX = hoveredIndex === null ? 0 : x(hoveredIndex);
  const tooltipX = Math.min(Math.max(hoverX - 122, left), right - 244);
  const tooltipY = hoveredGap !== null && y(hoveredGap) < top + 120 ? y(hoveredGap) + 14 : hoveredGap !== null ? y(hoveredGap) - 112 : top + 12;
  const hoveredHasData = hoveredPeriod !== null && (data.capacities.some((item) => item.group === groupId && item.period === hoveredPeriod && (!functionName || item.function === functionName))
    || data.allocations.some((item) => item.group === groupId && item.period === hoveredPeriod && (!functionName || item.function === functionName)));
  const chartPeriodOptions = allPeriods.map((item) => ({ value: item, label: periodLabel(item) }));
  const tickStride = Math.max(1, Math.ceil(periods.length / 12));

  return (
    <section className="rounded-[22px] border border-[#E7EBF2] bg-white p-5 shadow-[0_10px_34px_rgba(13,29,59,0.035)] sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Resource status</p></div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
          <span className="text-[#8A96A8]">From</span><div className="w-[130px]"><AppleSelect value={rangeStart} onChange={(value) => { setRangeStart(value); setHoveredIndex(null); }} ariaLabel="Staffing gap start period" className="h-9" options={chartPeriodOptions.filter((item) => item.value <= rangeEnd)} /></div>
          <span className="text-[#8A96A8]">To</span><div className="w-[130px]"><AppleSelect value={rangeEnd} onChange={(value) => { setRangeEnd(value); setHoveredIndex(null); }} ariaLabel="Staffing gap end period" className="h-9" options={chartPeriodOptions.filter((item) => item.value >= rangeStart)} /></div>
        </div>
      </div>
      {hasEntries ? <div ref={plotRef} className="mt-5 w-full overflow-x-auto rounded-[18px] border border-[#E8EDF4] bg-[linear-gradient(180deg,#FBFDFF_0%,#FFFFFF_72%)] px-3 pt-3 sm:px-4">
        <svg viewBox={`0 0 ${plotWidth} 310`} className="h-[310px] min-w-[760px] w-full" role="img" aria-label={`${functionName ?? group.label} staffing gap from ${periodLabel(rangeStart)} to ${periodLabel(rangeEnd)}. Green indicates surplus and red indicates shortage.`} onMouseLeave={() => setHoveredIndex(null)}>
          <defs>
            <linearGradient id={`resource-surplus-${groupId}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={zero} y2={top}><stop stopColor="#17835B" stopOpacity=".06" /><stop offset="1" stopColor="#17835B" stopOpacity=".24" /></linearGradient>
            <linearGradient id={`resource-shortage-${groupId}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={zero} y2={bottom}><stop stopColor="#C34048" stopOpacity=".06" /><stop offset="1" stopColor="#C34048" stopOpacity=".22" /></linearGradient>
            <clipPath id={`resource-above-zero-${groupId}`}><rect x={left} y={top} width={right - left} height={zero - top} /></clipPath>
            <clipPath id={`resource-below-zero-${groupId}`}><rect x={left} y={zero} width={right - left} height={bottom - zero} /></clipPath>
          </defs>
          {[-maxAbs, 0, maxAbs].map((tick) => <g key={tick}><line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? "#B8C5D6" : "#E7EDF4"} strokeWidth={tick === 0 ? 1.5 : 1} strokeDasharray={tick === 0 ? "" : "3 6"} /><text x={left - 13} y={y(tick) + 4} textAnchor="end" fill={tick === 0 ? "#62738B" : "#9AA7B9"} fontSize="11" fontWeight={tick === 0 ? "600" : "400"}>{tick}%</text></g>)}
          {currentIndex >= 0 && <g><line x1={x(currentIndex)} x2={x(currentIndex)} y1={top} y2={bottom} stroke="#80A4E9" strokeWidth="1.5" strokeDasharray="4 5" /><rect x={Math.max(left, Math.min(x(currentIndex) - 26, right - 52))} y="5" width="52" height="19" rx="9.5" fill="#EAF2FF" /><text x={Math.max(left + 26, Math.min(x(currentIndex), right - 26))} y="18" textAnchor="middle" fill="#3568B8" fontSize="9" fontWeight="700" letterSpacing=".06em">CURRENT</text></g>}
          {segments.map((part, index) => {
            const line = smoothPath(part);
            const area = `M${part[0].x},${zero} ${line.replace(/^M/, "L")} L${part.at(-1)!.x},${zero} Z`;
            return <g key={index}>
              <g clipPath={`url(#resource-above-zero-${groupId})`}><path d={area} fill={`url(#resource-surplus-${groupId})`} /><path d={line} fill="none" stroke="#17835B" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></g>
              <g clipPath={`url(#resource-below-zero-${groupId})`}><path d={area} fill={`url(#resource-shortage-${groupId})`} /><path d={line} fill="none" stroke="#C34048" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></g>
              {part.length === 1 && <circle cx={part[0].x} cy={part[0].y} r="3.5" fill={part[0].y < zero ? "#17835B" : part[0].y > zero ? "#C34048" : "#A8B5C8"} />}
            </g>;
          })}
          {gaps.map((gap, index) => gap !== null && <g key={periods[index]}><circle cx={x(index)} cy={y(gap)} r="8" fill={gap < 0 ? "#C34048" : "#17835B"} opacity=".13" /><circle cx={x(index)} cy={y(gap)} r="4" fill={gap < 0 ? "#C34048" : "#17835B"} stroke="white" strokeWidth="1.8" /></g>)}
          {periods.map((period, index) => (index === 0 || index === periods.length - 1 || index === currentIndex || index % tickStride === 0) && <g key={period}>{index === currentIndex && <rect x={x(index) - 29} y="281" width="58" height="24" rx="9" fill="#EAF2FF" />}<text x={x(index)} y="297" textAnchor="middle" fill={index === currentIndex ? "#245DB5" : gaps[index] !== null ? "#576985" : "#9AA7B9"} fontSize="11" fontWeight={index === currentIndex || gaps[index] !== null ? "600" : "400"}>{`${new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5, 7)) - 1, 1)))} ’${period.slice(2, 4)}`}</text></g>)}
          <g pointerEvents="none"><rect x={legendX} y={surplusLegendY} width="90" height="26" rx="13" fill="#F3FAF6" stroke="#DDEFE6" /><circle cx={legendX + 14} cy={surplusLegendY + 13} r="4" fill="#17835B" /><text x={legendX + 24} y={surplusLegendY + 17} fill="#237557" fontSize="11" fontWeight="600">Surplus</text></g>
          <g pointerEvents="none"><rect x={legendX} y={shortageLegendY} width="90" height="26" rx="13" fill="#FFF7F7" stroke="#F3DEE0" /><circle cx={legendX + 14} cy={shortageLegendY + 13} r="4" fill="#C34048" /><text x={legendX + 24} y={shortageLegendY + 17} fill="#B84952" fontSize="11" fontWeight="600">Shortage</text></g>
          {periods.map((item, index) => <rect key={item} x={index === 0 ? left : (x(index - 1) + x(index)) / 2} y={top} width={(index === periods.length - 1 ? right : (x(index) + x(index + 1)) / 2) - (index === 0 ? left : (x(index - 1) + x(index)) / 2)} height={305 - top} fill="transparent" onMouseEnter={() => setHoveredIndex(index)} onFocus={() => setHoveredIndex(index)} onBlur={() => setHoveredIndex(null)} tabIndex={0} aria-label={`${periodLabel(item)} staffing details`} />)}
          {hoveredIndex !== null && hoveredPeriod && hoveredTotals && <g pointerEvents="none">
            <line x1={hoverX} x2={hoverX} y1={top} y2={bottom} stroke="#8CA9DA" strokeWidth="1" strokeDasharray="4 4" />
            {hoveredGap !== null && <circle cx={hoverX} cy={y(hoveredGap)} r="5" fill={hoveredGap < 0 ? "#C34048" : "#17835B"} stroke="white" strokeWidth="2" />}
            <rect x={tooltipX} y={tooltipY} width="244" height="98" rx="13" fill="white" stroke="#E2E8F0" filter="drop-shadow(0 8px 16px rgba(15, 23, 42, 0.14))" />
            <text x={tooltipX + 14} y={tooltipY + 22} fill="#17243B" fontSize="12" fontWeight="600">{periodLabel(hoveredPeriod)}</text>
            <text x={tooltipX + 14} y={tooltipY + 43} fill="#73839B" fontSize="11">Current headcount</text><text x={tooltipX + 230} y={tooltipY + 43} fill="#34455F" fontSize="11" textAnchor="end">{hoveredHasData ? formatFte(hoveredTotals.headcount) : "—"}</text>
            <text x={tooltipX + 14} y={tooltipY + 62} fill="#73839B" fontSize="11">Demand (FTE)</text><text x={tooltipX + 230} y={tooltipY + 62} fill="#34455F" fontSize="11" textAnchor="end">{hoveredHasData ? formatFte(hoveredTotals.demand) : "—"}</text>
            <text x={tooltipX + 14} y={tooltipY + 81} fill="#73839B" fontSize="11">Gap</text><text x={tooltipX + 230} y={tooltipY + 81} fill={hoveredGap === null ? "#8A96AB" : hoveredGap < 0 ? "#C34048" : "#17835B"} fontSize="11" fontWeight="600" textAnchor="end">{hoveredHasData ? `${gapLabel(hoveredTotals.headcount - hoveredTotals.demand, "people")} people · ${gapLabel(hoveredGap, "percent")}` : "—"}</text>
          </g>}
        </svg>
      </div> : <div className="mt-6 flex h-[290px] items-center justify-center rounded-[18px] border border-dashed border-[#DDE4EE] bg-[#F8FAFD] text-[14px] text-[#8895A8]">No staffing data for {functionName ?? "this group"} in this period.</div>}
      <p className="mt-2 text-[11px] text-[#8A96A8]">Gap % = (current headcount − demand) ÷ demand.</p>
    </section>
  );
}

export default function ResourceWorkspace() {
  const [view, setView] = useState<ResourceGroupId>("pdi-ii");
  const [year, setYear] = useState(new Date().getFullYear());
  const [period, setPeriod] = useState(currentResourcePeriod("month"));
  const [gapDisplay, setGapDisplay] = useState<GapDisplay>("percent");
  const [selectedFunction, setSelectedFunction] = useState<string | null>(null);
  const [data, setData] = useState<ResourceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<MatrixDraft>({ headcounts: {}, archivedTotals: {}, rows: [], archived: [] });
  const [draftChanged, setDraftChanged] = useState(false);
  const [expandedArchived, setExpandedArchived] = useState<string[]>([]);
  const [activeProjectRow, setActiveProjectRow] = useState<string | null>(null);
  const [draggedRowId, setDraggedRowId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const reducedMotion = useReducedMotion();
  const group = RESOURCE_GROUPS.find((item) => item.id === view)!;
  const periods = useMemo(() => resourcePeriods(year, group.cadence), [year, group.cadence]);
  const demandPeriods = useMemo(() => [...new Set([
    ...resourcePeriods(new Date().getFullYear(), group.cadence),
    ...resourcePeriods(Number(period.slice(0, 4)), group.cadence),
    ...(data?.capacities ?? []).filter((item) => item.group === view && isValidPeriod(item.period, group.cadence)).map((item) => item.period),
    ...(data?.allocations ?? []).filter((item) => item.group === view && isValidPeriod(item.period, group.cadence)).map((item) => item.period),
  ])].sort(), [data, view, group.cadence, period]);
  const cardFunctions = view === "pdiv" ? group.functions.map((name) => name === "RF" ? "ANT" : name === "ANT" ? "RF" : name) : group.functions;

  useEffect(() => {
    let active = true;
    fetchResource().then((result) => { if (active) {
      const requested = new URLSearchParams(window.location.search).get("tab");
      const selected = RESOURCE_GROUPS.find((item) => item.id === requested && result.permissions[item.id])
        ?? RESOURCE_GROUPS.find((item) => result.permissions[item.id]);
      if (selected) { setView(selected.id); setPeriod(currentResourcePeriod(selected.cadence)); }
      setData(result); setError(""); setLoading(false);
    } })
      .catch((reason) => { if (active) { setError(reason instanceof Error ? reason.message : "Unable to load Resource"); setLoading(false); } });
    return () => { active = false; };
  }, []);

  const chooseView = (groupId: ResourceGroupId) => {
    if (!data?.permissions[groupId]) return;
    const nextGroup = RESOURCE_GROUPS.find((item) => item.id === groupId)!;
    setView(groupId);
    setSelectedFunction(null);
    setPeriod(currentResourcePeriod(nextGroup.cadence));
    window.history.replaceState(null, "", `/resource?tab=${groupId}`);
  };
  const chooseYear = (nextYear: number) => {
    if (!data || draftChanged) return;
    setYear(nextYear);
    setDraft(draftFromData(data, view, nextYear));
    setExpandedArchived([]);
  };
  const startEditing = () => {
    if (!data || data.permissions[view] !== "edit") return;
    setDraft(draftFromData(data, view, year));
    setDraftChanged(false);
    setExpandedArchived([]);
    setError("");
    setEditing(true);
  };
  const cancelEditing = () => { setEditing(false); setError(""); setDraftChanged(false); };
  const reorderRow = (sourceId: string, targetId: string, after: boolean) => {
    const source = draft.rows.find((row) => row.id === sourceId);
    const target = draft.rows.find((row) => row.id === targetId);
    if (!source || !target || draft.archived.includes(archiveKey(source.function, source.project.trim())) !== draft.archived.includes(archiveKey(target.function, target.project.trim()))) return;
    const rows = moveResourceRow(draft.rows, sourceId, targetId, after);
    if (rows === draft.rows) return;
    setDraft((previous) => ({ ...previous, rows }));
    setDraftChanged(true);
  };
  const setHeadcount = (functionName: string, selectedPeriod: string, value: string) => {
    setDraft((previous) => ({ ...previous, headcounts: { ...previous.headcounts, [functionName]: { ...previous.headcounts[functionName], [selectedPeriod]: value } } }));
    setDraftChanged(true);
  };
  const setAllocation = (rowId: string, selectedPeriod: string, value: string) => {
    setDraft((previous) => ({ ...previous, rows: previous.rows.map((row) => row.id === rowId ? { ...row, values: { ...row.values, [selectedPeriod]: value } } : row) }));
    setDraftChanged(true);
  };
  const setArchivedTotal = (functionName: string, selectedPeriod: string, value: string) => {
    setDraft((previous) => ({ ...previous, archivedTotals: { ...previous.archivedTotals, [functionName]: { ...previous.archivedTotals[functionName], [selectedPeriod]: value } } }));
    setDraftChanged(true);
  };
  const setProject = (rowId: string, value: string) => {
    setDraft((previous) => ({ ...previous, rows: renameTpmProject(previous.rows, rowId, value, previous.archived) }));
    setDraftChanged(true);
  };
  const commitProject = (rowId: string, value: string) => {
    setDraft((previous) => {
      const rows = renameTpmProject(previous.rows, rowId, value, previous.archived);
      const row = rows.find((item) => item.id === rowId);
      return { ...previous, rows: row?.function === "TPM" && row.source === "roadmap" && data?.projects.includes(value.trim()) ? withTpmProjects(rows, group.functions) : rows };
    });
    setDraftChanged(true);
  };
  const addProjectRow = (functionName: string, source: MatrixRow["source"]) => {
    setDraft((previous) => ({ ...previous, rows: [...previous.rows, { id: crypto.randomUUID(), function: functionName, project: "", source, values: {} }] }));
    setDraftChanged(true);
  };
  const toggleArchived = (functionName: string, project: string, source: MatrixRow["source"]) => {
    setDraft((previous) => {
      const archived = new Set(previous.archived);
      const shouldArchive = !archived.has(archiveKey(functionName, project.trim()));
      for (const name of functionName === "TPM" && source === "roadmap" ? group.functions : [functionName]) {
        const key = archiveKey(name, project.trim());
        if (shouldArchive) archived.add(key);
        else archived.delete(key);
      }
      return { ...previous, rows: functionName === "TPM" && source === "roadmap" ? withTpmProjects(previous.rows, group.functions) : previous.rows, archived: [...archived] };
    });
    setDraftChanged(true);
  };
  const convertOther = (row: MatrixRow) => {
    if (!data) return;
    const project = data.projects.find((name) => name.toLowerCase() === row.project.trim().toLowerCase());
    if (!project) { setError(`${row.project.trim() || "This project"} was not found in Roadmap.`); return; }
    if (draft.rows.some((item) => item.id !== row.id && item.function === row.function && item.project.trim() === project)) {
      setError(`${project} is already listed under ${row.function}.`);
      return;
    }
    setDraft((previous) => {
      const archived = [...previous.archived];
      const oldKey = archiveKey(row.function, row.project.trim());
      const newKey = archiveKey(row.function, project);
      if (archived.includes(oldKey) && !archived.includes(newKey)) archived.push(newKey);
      return {
        ...previous,
        rows: withTpmProjects(previous.rows.map((item) => item.id === row.id ? { ...item, project, source: "roadmap" } : item), group.functions),
        archived,
      };
    });
    setDraftChanged(true);
    setError("");
  };
  const save = async () => {
    if (!data || data.permissions[view] !== "edit") return;
    if (!draftChanged) { setEditing(false); return; }
    const capacities: CapacityRecord[] = [];
    const allocations: AllocationRecord[] = [];
    const projectRows: ResourceProjectRow[] = [];
    for (const functionName of group.functions) {
      for (const selectedPeriod of periods) {
        const value = draft.headcounts[functionName]?.[selectedPeriod]?.trim();
        if (!value) continue;
        const headcount = Number(value);
        if (!Number.isFinite(headcount) || headcount < 0) { setError(`Invalid headcount: ${functionName}, ${periodLabel(selectedPeriod)}`); return; }
        capacities.push({ group: view, period: selectedPeriod, function: functionName, headcount });
      }
    }
    const projectNames = new Set([...data.projects, ...[...data.allocations, ...data.projectRows].filter((item) => item.group === view && item.period.startsWith(`${year}-`) && allocationSource(item, data.projects) === "roadmap").map((item) => item.project)]);
    const rowKeys = new Set<string>();
    const otherProjects: Array<{ function: string; project: string }> = [];
    for (const [order, row] of withTpmProjects(draft.rows, group.functions).entries()) {
      const filled = periods.filter((selectedPeriod) => row.values[selectedPeriod]?.trim());
      const project = row.project.trim();
      if (!project && !filled.length) continue;
      if (!project || project === RESOURCE_ARCHIVED_PROJECT || project.includes("\u0000")) { setError(`Enter a valid project name for ${row.function}.`); return; }
      if (row.source === "roadmap" && !projectNames.has(project)) { setError(`Choose a Roadmap project for ${row.function}: ${project}`); return; }
      const key = `${row.function}\u0000${project}`;
      if (rowKeys.has(key)) { setError(`${project} is listed more than once under ${row.function}.`); return; }
      rowKeys.add(key);
      if (row.source === "other") otherProjects.push({ function: row.function, project });
      if (!filled.length) projectRows.push({ group: view, period: periods[0], function: row.function, project, source: row.source, order });
      for (const selectedPeriod of filled) {
        const fte = Number(row.values[selectedPeriod]);
        if (!Number.isFinite(fte) || fte < 0) { setError(`Invalid FTE: ${project}, ${periodLabel(selectedPeriod)}`); return; }
        allocations.push({ group: view, period: selectedPeriod, function: row.function, project, fte, source: row.source, order });
      }
    }
    for (const functionName of group.functions) {
      for (const selectedPeriod of periods) {
        const value = draft.archivedTotals[functionName]?.[selectedPeriod]?.trim();
        if (!value) continue;
        const fte = Number(value);
        if (!Number.isFinite(fte) || fte < 0) { setError(`Invalid archived FTE: ${functionName}, ${periodLabel(selectedPeriod)}`); return; }
        allocations.push({ group: view, period: selectedPeriod, function: functionName, project: RESOURCE_ARCHIVED_PROJECT, fte });
      }
    }
    const originalArchived = new Set(data.archivedProjects.filter((item) => item.group === view).map((item) => archiveKey(item.function, item.project)));
    const nextArchived = new Set(draft.archived);
    const archiveChanges = [...new Set([...originalArchived, ...nextArchived])]
      .filter((key) => originalArchived.has(key) !== nextArchived.has(key))
      .map((key) => { const [functionName, project] = key.split("\u0000"); return { function: functionName, project, archived: nextArchived.has(key) }; });
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/resource", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group: view, year, capacities, allocations, projectRows, archiveChanges, otherProjects }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to save Resource");
      setData((previous) => previous ? {
        ...previous,
        capacities: [...previous.capacities.filter((item) => !(item.group === view && item.period.startsWith(`${year}-`))), ...capacities],
        allocations: [...previous.allocations.filter((item) => !(item.group === view && item.period.startsWith(`${year}-`))), ...allocations],
        projectRows: [...previous.projectRows.filter((item) => !(item.group === view && item.period.startsWith(`${year}-`))), ...projectRows],
        archivedProjects: [...previous.archivedProjects.filter((item) => item.group !== view), ...draft.archived.map((key) => { const [functionName, project] = key.split("\u0000"); return { group: view, function: functionName, project }; })],
      } : previous);
      setEditing(false);
      setDraftChanged(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save Resource"); }
    finally { setSaving(false); }
  };

  const demandFor = (functionName: string, selectedPeriod: string) => draft.rows.filter((row) => row.function === functionName).reduce((sum, row) => sum + (Number(row.values[selectedPeriod]) || 0), Number(draft.archivedTotals[functionName]?.[selectedPeriod]) || 0);

  return (
    <div className="flex h-[calc(100vh-72px)] flex-col overflow-hidden bg-[#fafafa] px-5 pb-4 pt-4 text-[#0B1220] sm:px-8 lg:px-10">
      <section className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_48px_-20px_rgba(15,23,42,0.10)]">
        <header className="relative z-20 flex shrink-0 flex-wrap items-center gap-1 border-b border-black/[0.06] px-4 pt-3 sm:px-6 lg:px-8">
          {RESOURCE_GROUPS.filter((item) => !data || data.permissions[item.id]).map((item) => <button key={item.id} type="button" disabled={editing} onClick={() => chooseView(item.id)} className={`relative min-w-[110px] px-4 pb-4 pt-2 text-left text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#0066FF]/30 active:scale-[0.98] disabled:cursor-default ${view === item.id ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`} aria-current={view === item.id ? "page" : undefined}>{item.label}{view === item.id && <motion.span layoutId="resource-page-active" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 430, damping: 38 }} />}</button>)}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 lg:px-8">
          {error && <div role="alert" className="mb-5 rounded-xl border border-[#F1C7CA] bg-[#FFF4F4] px-4 py-3 text-[12px] text-[#A3323B]">{error}</div>}
          {loading && !data ? <div className="grid h-80 place-items-center text-[13px] text-[#8492A7]">Loading Resource…</div> : !data ? <button type="button" onClick={() => { setLoading(true); void fetchResource().then((result) => { const selected = RESOURCE_GROUPS.find((item) => result.permissions[item.id]); if (selected) { setView(selected.id); setPeriod(currentResourcePeriod(selected.cadence)); } setData(result); setError(""); }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load Resource")).finally(() => setLoading(false)); }} className="text-[13px] font-semibold text-[#0066FF]">Retry loading</button> : editing ? <>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#0066FF]">Resource planning</p>
                <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.03em] text-[#182338]">{group.label} · {year} allocation matrix</h1>
                <p className="mt-1 text-[12px] text-[#8492A7]">Enter current headcount and project FTE directly in each month. Roadmap projects added under TPM appear in every function; Other projects belong to their own function. Gap is calculated automatically.</p>
              </div>
              <fieldset disabled={draftChanged} className="w-[112px] disabled:opacity-50" title={draftChanged ? "Save or cancel changes before switching years" : undefined}>
                <AppleSelect value={String(year)} onChange={(value) => chooseYear(Number(value))} ariaLabel="Allocation year" className="h-9" options={[year - 1, year, year + 1].map((value) => ({ value: String(value), label: String(value) }))} />
              </fieldset>
            </div>
            <div className="mt-5 max-h-[calc(100vh-280px)] min-h-[340px] overflow-auto rounded-[18px] border border-[#DDE4EE] bg-white shadow-[0_14px_36px_-28px_rgba(11,18,32,0.45)]">
              <table className="w-max min-w-full border-separate border-spacing-0 text-[11px] tabular-nums">
                <thead className="sticky top-0 z-30">
                  <tr>
                    <th className="sticky left-0 z-40 min-w-[280px] border-b border-r border-[#DDE4EE] bg-[#F7F8FA] px-4 py-3 text-left font-semibold text-[#25344B]">Function · Project</th>
                    {periods.map((item) => <th key={item} className="min-w-[84px] border-b border-r border-[#E5EAF1] bg-[#F7F8FA] px-2 py-2 text-center font-semibold text-[#35445C]">
                      <span className="block">{periodLabel(item).split(" · ")[1]}</span>
                    </th>)}
                  </tr>
                </thead>
                <tbody>
                  {group.functions.map((functionName, functionIndex) => {
                    const allRows = draft.rows.filter((row) => row.function === functionName);
                    const activeRows = allRows.filter((row) => !draft.archived.includes(archiveKey(row.function, row.project.trim())));
                    const archivedRows = allRows.filter((row) => draft.archived.includes(archiveKey(row.function, row.project.trim())));
                    const expanded = expandedArchived.includes(functionName);
                    const rows = expanded ? [...activeRows, ...archivedRows] : activeRows;
                    const archiveLine = <tr key={`${functionName}-archived`}>
                      <th className="sticky left-0 z-20 border-b border-r border-[#E5EAF1] bg-[#F8F9FB] p-0 text-left">
                        {archivedRows.length ? <button type="button" aria-expanded={expanded} onClick={() => setExpandedArchived((previous) => expanded ? previous.filter((name) => name !== functionName) : [...previous, functionName])} className="flex w-full items-center gap-2 px-4 py-3 font-semibold text-[#65758E] hover:text-[#2563EB]"><Archive size={14} /> {RESOURCE_ARCHIVED_PROJECT} · {archivedRows.length} <span className="ml-auto">{expanded ? "−" : "+"}</span></button>
                          : <span className="flex items-center gap-2 px-4 py-3 font-semibold text-[#65758E]"><Archive size={14} /> {RESOURCE_ARCHIVED_PROJECT}</span>}
                      </th>
                      {periods.map((item) => <td key={item} className="border-b border-r border-[#E9EDF3] p-0"><input aria-label={`${functionName} unitemized archived FTE ${item}`} type="number" min="0" step="0.01" value={draft.archivedTotals[functionName]?.[item] ?? ""} onChange={(event) => setArchivedTotal(functionName, item, event.target.value)} className="h-10 w-full min-w-[84px] bg-[#F8F9FB] px-1 text-center text-[#3B4B63] outline-none focus:bg-[#F2F7FF] focus:ring-2 focus:ring-inset focus:ring-[#0066FF]/35" placeholder="—" /></td>)}
                    </tr>;
                    return <Fragment key={functionName}>
                      {functionIndex > 0 && <tr aria-hidden="true"><td colSpan={periods.length + 1} className="h-5 border-0 bg-white" /></tr>}
                      <tr>
                        <th className="sticky left-0 z-20 border-b border-r border-[#DDE4EE] bg-[#F5F6F8] px-3 py-2 text-left">
                          <span className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#25344B]">{functionName}</span>
                            <span className="flex items-center gap-1">
                              {functionName === "TPM" && <button type="button" onClick={() => addProjectRow(functionName, "roadmap")} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-[#1762C9]"><Plus size={11} /> Project</button>}
                              <button type="button" onClick={() => addProjectRow(functionName, "other")} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-[#1762C9]"><Plus size={11} /> Other</button>
                            </span>
                          </span>
                        </th>
                        {periods.map((item) => <td key={item} className="border-b border-r border-[#DDE4EE] bg-[#F5F6F8]" />)}
                      </tr>
                      <tr>
                        <th className="sticky left-0 z-20 border-b border-r border-[#E5EAF1] bg-white px-4 py-3 text-left font-semibold text-[#45536A]">Current headcount</th>
                        {periods.map((item) => <td key={item} className="border-b border-r border-[#E9EDF3] bg-white p-0">
                          <input aria-label={`${functionName} current headcount ${item}`} type="number" min="0" step="0.01" value={draft.headcounts[functionName]?.[item] ?? ""} onChange={(event) => setHeadcount(functionName, item, event.target.value)} className="h-10 w-full min-w-[84px] bg-transparent px-1 text-center font-medium text-[#3B4B63] outline-none focus:bg-[#F2F7FF] focus:ring-2 focus:ring-inset focus:ring-[#0066FF]/35" placeholder="—" />
                        </td>)}
                      </tr>
                      {rows.map((row, index) => {
                        const matches = row.source === "roadmap" && activeProjectRow === row.id && row.project.trim() ? data.projects.filter((project) => project.toLowerCase().includes(row.project.trim().toLowerCase())).slice(0, 8) : [];
                        const archived = draft.archived.includes(archiveKey(row.function, row.project.trim()));
                        const dropEdge = dropTarget?.id === row.id ? dropTarget.after ? "border-b-2 border-b-[#6FA0ED]" : "border-t-2 border-t-[#6FA0ED]" : "";
                        return <Fragment key={row.id}>{index === activeRows.length && archiveLine}<tr className={draggedRowId === row.id ? "opacity-55" : ""} onDragOver={(event) => {
                          const moving = draft.rows.find((item) => item.id === draggedRowId);
                          if (!moving || moving.id === row.id || moving.function !== row.function || draft.archived.includes(archiveKey(moving.function, moving.project.trim())) !== archived) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          const bounds = event.currentTarget.getBoundingClientRect();
                          const after = event.clientY > bounds.top + bounds.height / 2;
                          setDropTarget((current) => current?.id === row.id && current.after === after ? current : { id: row.id, after });
                        }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget((current) => current?.id === row.id ? null : current); }} onDrop={(event) => {
                          event.preventDefault();
                          if (draggedRowId) reorderRow(draggedRowId, row.id, dropTarget?.id === row.id ? dropTarget.after : false);
                          setDraggedRowId(null);
                          setDropTarget(null);
                        }}>
                          <th className={`sticky left-0 border-b border-r border-[#E5EAF1] p-0 text-left font-medium text-[#34435D] ${matches.length ? "z-50" : "z-20"} ${archived ? "bg-[#F8F9FB]" : "bg-white"} ${dropEdge}`}>
                            <div className="relative flex items-center">
                              <button type="button" draggable aria-label={`Reorder ${row.project || "project row"} in ${functionName}; drag or use arrow keys`} onDragStart={(event) => {
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/plain", row.project || "Project");
                                const projectCell = event.currentTarget.closest("th");
                                if (projectCell) event.dataTransfer.setDragImage(projectCell, 20, 20);
                                setDraggedRowId(row.id);
                              }} onDragEnd={() => { setDraggedRowId(null); setDropTarget(null); }} onKeyDown={(event) => {
                                if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                                event.preventDefault();
                                const visibleRows = archived ? archivedRows : activeRows;
                                const adjacent = visibleRows[visibleRows.findIndex((item) => item.id === row.id) + (event.key === "ArrowUp" ? -1 : 1)];
                                if (adjacent) reorderRow(row.id, adjacent.id, event.key === "ArrowDown");
                              }} className="ml-1 grid h-8 w-7 shrink-0 cursor-grab place-items-center rounded-lg text-[#8794AA] outline-none transition-colors hover:bg-[#F0F4FA] hover:text-[#40506B] active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-[#0066FF]/30"><DotsSixVertical size={16} weight="bold" /></button>
                              {row.source === "other" && <span className="ml-2 rounded-md bg-[#F0F2F5] px-1.5 py-1 text-[9px] font-semibold text-[#66758A]">Other</span>}
                              <input aria-label={`${functionName} ${row.source === "other" ? "other project name" : "project"}`} value={row.project} disabled={archived} onChange={(event) => { setProject(row.id, event.target.value); setActiveProjectRow(row.id); }} onFocus={() => setActiveProjectRow(row.id)} onBlur={() => { if (row.function === "TPM") commitProject(row.id, row.project); window.setTimeout(() => setActiveProjectRow(null), 150); }} autoComplete="off" placeholder={row.source === "other" ? "Enter project name" : "Search Roadmap project"} className="h-10 min-w-0 flex-1 bg-transparent px-3 outline-none focus:bg-[#F5F9FF] disabled:cursor-default" />
                              {row.source === "other" && <button type="button" disabled={!row.project.trim()} onClick={() => convertOther(row)} title="Convert to a matching Roadmap project" className="mr-2 shrink-0 rounded-full border border-[#D9E4F5] bg-white px-2 py-1 text-[10px] font-semibold text-[#1762C9] hover:bg-[#F2F7FF] disabled:opacity-35">Convert</button>}
                              <button type="button" disabled={!row.project.trim()} aria-label={`${archived ? "Restore" : "Archive"} ${row.project || "project"} in ${functionName}`} title={archived ? "Restore project row" : "Archive project row"} onClick={() => toggleArchived(row.function, row.project, row.source)} className="mr-2 text-[#8A98AB] hover:text-[#2563EB] disabled:opacity-35">{archived ? <ArrowCounterClockwise size={14} /> : <Archive size={14} />}</button>
                              <button type="button" aria-label={`Remove ${row.project || "project row"}`} onClick={() => { setDraft((previous) => ({ ...previous, rows: previous.rows.filter((item) => item.id !== row.id) })); setDraftChanged(true); }} className="mr-2 text-[#A2ADBB] hover:text-[#C34048]"><Trash size={14} /></button>
                              {matches.length > 0 && <div className="absolute left-1 top-full z-50 max-h-48 w-[260px] overflow-auto rounded-xl border border-[#E0E6EF] bg-white p-1 shadow-xl">{matches.map((project) => <button key={project} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { if (row.function === "TPM") commitProject(row.id, project); else setProject(row.id, project); setActiveProjectRow(null); }} className="block w-full rounded-lg px-2 py-1.5 text-left text-[11px] hover:bg-[#EDF4FF]">{project}</button>)}</div>}
                            </div>
                          </th>
                          {periods.map((item) => <td key={item} className={`border-b border-r border-[#E9EDF3] p-0 ${dropEdge}`}>
                            <input aria-label={`${row.project || "Project"} FTE ${item}`} type="number" min="0" step="0.01" value={row.values[item] ?? ""} onChange={(event) => setAllocation(row.id, item, event.target.value)} className={`h-10 w-full min-w-[84px] px-1 text-center text-[#3B4B63] outline-none focus:bg-[#F2F7FF] focus:ring-2 focus:ring-inset focus:ring-[#0066FF]/35 ${archived ? "bg-[#F8F9FB]" : "bg-white"}`} placeholder="—" />
                          </td>)}
                        </tr></Fragment>;
                      })}
                      {(!expanded || !archivedRows.length) && archiveLine}
                      {!allRows.length && <tr><td className="sticky left-0 border-b border-r border-[#E5EAF1] bg-white px-4 py-3 text-[#9AA5B5]">Add a project row to allocate FTE</td>{periods.map((item) => <td key={item} className="border-b border-r border-[#E9EDF3]" />)}</tr>}
                      <tr>
                        <th className="sticky left-0 z-20 border-r border-t border-[#DDE4EE] bg-[#F5F6F8] px-4 py-3 text-left font-semibold text-[#35445C]">Total demand</th>
                        {periods.map((item) => <td key={item} className="border-r border-t border-[#DDE4EE] bg-[#F5F6F8] px-2 text-center font-semibold text-[#41526B]">{formatFte(demandFor(functionName, item))}</td>)}
                      </tr>
                      <tr>
                        <th className="sticky left-0 z-20 border-r border-t border-[#DDE4EE] bg-[#F8F9FB] px-4 py-3 text-left font-semibold text-[#35445C]">Gap · people</th>
                        {periods.map((item) => { const headcount = draft.headcounts[functionName]?.[item]; const gap = headcount?.trim() ? Number(headcount) - demandFor(functionName, item) : null; return <td key={item} className={`border-r border-t border-[#DDE4EE] bg-[#F8F9FB] px-2 text-center font-semibold ${gap === null ? "text-[#A1ABBA]" : gap < 0 ? "text-[#B84952]" : gap > 0 ? "text-[#17835B]" : "text-[#41526B]"}`}>{gap === null ? "—" : formatFte(gap)}</td>; })}
                      </tr>
                    </Fragment>;
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[11px] text-[#8A96A8]">Archived (unitemized) is additional demand for historical projects not listed separately. Archived project rows also remain in totals; blank cells remain unfilled.</p>
          </> : data && <AnimatePresence mode="sync" initial={false}><motion.div key={view} initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -5 }} transition={reducedMotion ? { duration: 0.1 } : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Monthly requirement</p></div>
              <div role="group" aria-label="Card gap display" className="inline-flex rounded-xl border border-[#E0E6EE] bg-[#F3F6FA] p-1">
                {(["percent", "people"] as const).map((mode) => <button key={mode} type="button" aria-pressed={gapDisplay === mode} onClick={() => setGapDisplay(mode)} title={mode === "people" ? "Current headcount minus project FTE demand" : "Gap as a percentage of project FTE demand"} className={`relative min-w-[74px] rounded-lg px-3 py-1.5 text-[12px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#0066FF]/35 active:scale-[0.98] ${gapDisplay === mode ? "text-[#17243B]" : "text-[#8391A7] hover:text-[#41516C]"}`}>
                  {gapDisplay === mode && <motion.span layoutId={`resource-gap-display-${view}`} initial={false} transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 45 }} className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}
                  <span className="relative">{mode === "percent" ? "Percent" : "People"}</span>
                </button>)}
              </div>
            </div>
            <div className={`mt-5 grid gap-3 sm:grid-cols-2 ${view === "pdi-ii" ? "xl:grid-cols-5" : "xl:grid-cols-3 2xl:grid-cols-6"}`}>{cardFunctions.map((functionName) => {
              const currentPeriod = currentResourcePeriod(group.cadence);
              const nextMonth = offsetResourcePeriod(currentPeriod, group.cadence, 1);
              const nextQuarter = offsetResourcePeriod(currentPeriod, group.cadence, 3);
              return <button key={functionName} type="button" aria-pressed={selectedFunction === functionName} aria-label={selectedFunction === functionName ? `Show all departments in staffing gap` : `Show ${functionName} in staffing gap`} onClick={() => setSelectedFunction((current) => current === functionName ? null : functionName)} className={`rounded-[20px] border p-5 text-left shadow-[0_8px_24px_rgba(13,29,59,0.025)] outline-none transition-[border-color,background-color,box-shadow,transform] hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[#0066FF]/20 active:translate-y-0 ${selectedFunction === functionName ? "border-[#80AEF8] bg-[#F5F9FF] shadow-[0_8px_24px_rgba(0,102,255,0.10)]" : "border-[#E7EBF2] bg-white hover:border-[#B9D2F8]"}`}><h2 className="text-center text-[16px] font-semibold text-[#1D2C43]">{functionName}</h2><div className="mt-4 grid grid-cols-3 gap-1 border-t border-[#EDF0F4] pt-4 text-center">{[{ label: "Current", value: cardGap(data, view, currentPeriod, functionName, gapDisplay) }, { label: "1 M", value: cardGap(data, view, nextMonth, functionName, gapDisplay) }, { label: "1 Q", value: cardGap(data, view, nextQuarter, functionName, gapDisplay) }].map((item) => <div key={item.label}><p className="text-[10px] text-[#8C99AB]">{item.label}</p><p className={`mt-1 text-[15px] font-bold ${gapTone(item.value)}`}>{gapLabel(item.value, gapDisplay)}</p></div>)}</div></button>;
            })}</div>
            <div className="mt-5"><ResourceChart key={view} data={data} groupId={view} functionName={selectedFunction} /></div>
            <div className="mt-5 rounded-[22px] border border-[#E7EBF2] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9EDF2] px-5 py-4">
                <div><p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Resource allocation</p></div>
                <div className="ml-4 flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => setPeriod((current) => offsetResourcePeriod(current, group.cadence, -1))} aria-label={`Previous ${group.cadence}`} title={`Previous ${group.cadence}`} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E0E6EE] bg-white text-[#66758A] shadow-sm transition-colors hover:bg-[#F5F8FC] hover:text-[#25344B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/30"><CaretLeft size={16} weight="bold" /></button>
                  <div className="w-[132px]"><AppleSelect value={period} onChange={setPeriod} ariaLabel="Project demand period" className="h-9" options={demandPeriods.map((item) => ({ value: item, label: periodLabel(item) }))} /></div>
                  <button type="button" onClick={() => setPeriod((current) => offsetResourcePeriod(current, group.cadence, 1))} aria-label={`Next ${group.cadence}`} title={`Next ${group.cadence}`} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E0E6EE] bg-white text-[#66758A] shadow-sm transition-colors hover:bg-[#F5F8FC] hover:text-[#25344B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/30"><CaretRight size={16} weight="bold" /></button>
                </div>
              </div>
              <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="bg-[#F8FAFD] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#8A97AA]"><tr><th className="px-5 py-3">Project</th>{group.functions.map((name) => <th key={name} className="px-4 py-3 text-right">{name}</th>)}<th className="px-5 py-3 text-right normal-case">Total</th></tr></thead>
                <tbody>{[...new Set(data.allocations.filter((item) => item.group === view && item.period === period).map((item) => `${item.project}\u0000${allocationSource(item, data.projects)}`))].sort((a, b) => {
                  const rank = (key: string) => key.startsWith(`${RESOURCE_ARCHIVED_PROJECT}\u0000`) ? 1 : key.endsWith("\u0000other") ? 2 : 0;
                  return rank(a) - rank(b) || a.localeCompare(b);
                }).map((key) => {
                  const [project, source] = key.split("\u0000");
                  const rows = data.allocations.filter((item) => item.group === view && item.period === period && item.project === project && allocationSource(item, data.projects) === source);
                  return <tr key={key} className="border-t border-[#EEF1F5]"><td className="px-5 py-3 font-medium text-[#25344B]">{project}</td>{group.functions.map((name) => <td key={name} className="px-4 py-3 text-right text-[#60718A]">{formatFte(rows.filter((item) => item.function === name).reduce((sum, item) => sum + item.fte, 0))}</td>)}<td className="px-5 py-3 text-right font-semibold text-[#25344B]">{formatFte(rows.reduce((sum, item) => sum + item.fte, 0))}</td></tr>;
                })}</tbody>
              </table></div>
            </div>
          </motion.div></AnimatePresence>}
        </div>
      </section>
      {data?.permissions[view] === "edit" && <div className="workspace-floating-actions flex items-center gap-2">{editing && <button type="button" onClick={cancelEditing} className="flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13px] font-semibold text-[#586780] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-transform hover:-translate-y-0.5"><X size={15} /> Cancel</button>}<button type="button" onClick={() => editing ? void save() : startEditing()} disabled={saving} className={`flex h-12 items-center gap-2 rounded-full px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-transform hover:-translate-y-0.5 disabled:cursor-default disabled:opacity-60 ${editing ? "bg-[#0B1220]" : "bg-[#2563EB]"}`}>{editing ? <Check size={17} /> : <PencilSimple size={17} />}{saving ? "Saving…" : editing ? "Save" : "Edit"}</button></div>}
    </div>
  );
}
