"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ME_BORDER_FIELDS, meBorderColumns, meBorderGroups, meWatchBorderColumns, meWatchBorderGroups } from "@/lib/me-border-chart-data";

type Project = { project: string; productFamily: string; launchDate: string };
type BorderMode = "phone" | "cg";
type BorderGroup = ReturnType<typeof meBorderGroups>[number];

const colors = [
  "from-[#3274C7] to-[#77A9E2]",
  "from-[#38988E] to-[#82C9BC]",
  "from-[#7884B8] to-[#AEB8DD]",
];

function formatValue(value: number): string {
  return Number(value.toFixed(3)).toLocaleString(undefined, { maximumFractionDigits: 3 });
}

function BorderCard({ group, columns, watch }: { group: BorderGroup; columns: ReturnType<typeof meBorderColumns>; watch: boolean }) {
  const [mode, setMode] = useState<BorderMode>("phone");
  const reducedMotion = useReducedMotion();
  const fields = watch ? ["Side border (W) [mm]", "Side border (L) [mm]"] : ME_BORDER_FIELDS[mode];
  const missing = fields.filter((_, index) => columns[mode][index] < 0);
  const peak = Math.max(0, ...group.points.flatMap((point) => point[mode].map((value) => value ?? 0)));
  const step = 10 ** Math.floor(Math.log10(peak || 1)) / 2;
  const maximum = Math.max(step, Math.ceil(peak * 1.15 / step) * step);
  const chartWidth = Math.max(620, group.points.length * 145);

  return <section className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.055] pb-4">
      <div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">Product family</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{group.family}</h2><p className="mt-1 text-[11px] text-[#8995A8]">{group.points.length} {group.points.length === 1 ? "project" : "projects"} · Roadmap launch order</p></div>
      {!watch && <div role="group" aria-label={`${group.family} border type`} className="flex shrink-0 rounded-xl bg-[#ECEFF3] p-1">
        {(["phone", "cg"] as const).map((value) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold transition-colors active:scale-[0.98] ${mode === value ? "bg-white text-[#25334D] shadow-[0_1px_4px_rgba(35,53,81,0.12)]" : "text-[#7A879B] hover:text-[#40506B]"}`}>{value === "phone" ? "Phone Border" : "CG Border"}</button>)}
      </div>}
    </div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">{fields.map((field, index) => <span key={field} className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-[#64738A]"><span className={`h-2.5 w-2.5 rounded-[3px] bg-gradient-to-t ${colors[index]}`} />{field}</span>)}</div>
    {missing.length > 0 && <p role="status" className="mt-3 rounded-xl border border-[#EBDCB8] bg-[#FFF9ED] px-4 py-2 text-[11px] text-[#846224]">ME {watch ? "Watch" : "Phone"} sheet is missing: {missing.join(", ")}</p>}
    <div className="mt-5 flex min-w-0 gap-3" role="img" aria-label={`${group.family} ${watch ? "Watch side border" : mode === "phone" ? "Phone Border" : "CG Border"} by project: ${group.points.map((point) => `${point.project}, ${fields.map((field, index) => `${field} ${point[mode][index] === null ? "not available" : formatValue(point[mode][index]!)}`).join(", ")}`).join("; ")}`}>
      <div aria-hidden="true" className="relative h-[220px] w-12 shrink-0 text-right text-[10px] tabular-nums text-[#8995A8]"><span className="absolute right-0 top-[36px] -translate-y-1/2">{formatValue(maximum)}</span><span className="absolute right-0 top-[126px] -translate-y-1/2">{formatValue(maximum / 2)}</span><span className="absolute bottom-[4px] right-0 translate-y-1/2">0</span></div>
      <div className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:thin]">
        <div style={{ minWidth: chartWidth }}>
          <div className="relative h-[220px] border-b border-[#DDE4ED]">
            <div className="pointer-events-none absolute inset-x-0 top-[36px] border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 top-[126px] border-t border-dashed border-[#E8EDF4]" />
            <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${group.points.length}, minmax(0, 1fr))` }}>
              {group.points.map((point) => <div key={point.project} className="flex items-end justify-center gap-2 px-2 pb-[4px]">
                {point[mode].map((value, index) => <div key={fields[index]} className="relative h-[180px] w-[30px] shrink-0">
                  {value !== null && <motion.div initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${value === 0 ? 0 : Math.max(1, Math.min(value / maximum, 1) * 100)}%` }} transition={{ type: "spring", bounce: 0, duration: 0.38 }} className={`absolute bottom-0 left-0 right-0 rounded-t-[7px] bg-gradient-to-t ${colors[index]}`}><span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#40506B]">{formatValue(value)}</span></motion.div>}
                </div>)}
              </div>)}
            </div>
          </div>
          <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${group.points.length}, minmax(0, 1fr))` }}>{group.points.map((point) => <div key={point.project} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{point.launchDate || "—"}</span><span className="mt-1 block break-words text-[10.5px] font-medium leading-4 text-[#40506B]">{point.project}</span></div>)}</div>
        </div>
      </div>
    </div>
  </section>;
}

export default function MeBorderCharts({ headers, rows, projects, watch = false }: { headers: string[]; rows: string[][]; projects: Project[]; watch?: boolean }) {
  const watchColumns = watch ? meWatchBorderColumns(headers) : null;
  const columns = watchColumns ? { project: watchColumns.project, phone: [watchColumns.width, watchColumns.length], cg: [] } : meBorderColumns(headers);
  const groups = watch ? meWatchBorderGroups(headers, rows, projects).map(({ family, points }) => ({ family, points: points.map(({ project, launchDate, width, length }) => ({ project, launchDate, phone: [width, length], cg: [] })) })) : meBorderGroups(headers, rows, projects);
  return <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
    {columns.project < 0 && <p role="status" className="mb-4 rounded-xl border border-[#EBDCB8] bg-[#FFF9ED] px-4 py-3 text-[12px] text-[#846224]">ME {watch ? "Watch" : "Phone"} sheet is missing: {watch ? "Product Name" : "Project"}</p>}
    {groups.length === 0 ? <div className="grid min-h-[350px] place-items-center rounded-[22px] border border-black/[0.06] bg-white px-6 text-center text-[13px] text-[#8A96AA]">No Border size values for the selected projects.</div> : <div className="grid gap-4">{groups.map((group) => <BorderCard key={group.family} group={group} columns={columns} watch={watch} />)}</div>}
  </div>;
}
