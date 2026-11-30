"use client";

import { motion, useReducedMotion } from "framer-motion";
import { meScreenRatioColumns, meScreenRatioGroups } from "@/lib/me-screen-chart-data";

type Project = { project: string; productFamily: string; launchDate: string };

const metrics = [
  { key: "housing", label: "AA to Housing Ratio %", color: "from-[#3274C7] to-[#77A9E2]" },
  { key: "lens", label: "AA to lens Ratio %", color: "from-[#38988E] to-[#82C9BC]" },
] as const;

function formatRatio(value: number): string {
  return `${Number(value.toFixed(1))}%`;
}

export default function MeScreenToBodyCharts({ headers, rows, projects, watch = false }: { headers: string[]; rows: string[][]; projects: Project[]; watch?: boolean }) {
  const reducedMotion = useReducedMotion();
  const columns = meScreenRatioColumns(headers);
  const groups = meScreenRatioGroups(headers, rows, projects);
  const missing = [columns.project < 0 ? watch ? "Product Name" : "Project" : "", columns.housing < 0 ? metrics[0].label : "", columns.lens < 0 ? metrics[1].label : ""].filter(Boolean);

  return <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
    {missing.length > 0 && <p role="status" className="mb-4 rounded-xl border border-[#EBDCB8] bg-[#FFF9ED] px-4 py-3 text-[12px] text-[#846224]">ME {watch ? "Watch" : "Phone"} sheet is missing: {missing.join(", ")}</p>}
    {groups.length === 0 ? <div className="grid min-h-[350px] place-items-center rounded-[22px] border border-black/[0.06] bg-white px-6 text-center text-[13px] text-[#8A96AA]">No Screen-to-body ratio values for the selected projects.</div> : <div className="grid gap-4">
      {groups.map(({ family, points }) => {
        const maximum = Math.max(100, Math.ceil(Math.max(...points.flatMap((point) => [point.housing, point.lens].filter((value): value is number => value !== null))) * 1.1 / 10) * 10);
        const chartWidth = Math.max(560, points.length * 124);
        return <section key={family} className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.055] pb-4">
            <div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">Product family</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{family}</h2><p className="mt-1 text-[11px] text-[#8995A8]">{points.length} {points.length === 1 ? "project" : "projects"} · Roadmap launch order</p></div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">{metrics.map((metric) => <span key={metric.key} className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-[#64738A]"><span className={`h-2.5 w-2.5 rounded-[3px] bg-gradient-to-t ${metric.color}`} />{metric.label}</span>)}</div>
          </div>
          <div className="mt-5 flex min-w-0 gap-3" role="img" aria-label={`${family} Screen-to-body ratio by project: ${points.map((point) => `${point.project}, Housing ${point.housing === null ? "not available" : formatRatio(point.housing)}, lens ${point.lens === null ? "not available" : formatRatio(point.lens)}`).join("; ")}`}>
            <div aria-hidden="true" className="relative h-[220px] w-10 shrink-0 text-right text-[10px] tabular-nums text-[#8995A8]"><span className="absolute right-0 top-[36px] -translate-y-1/2">{maximum}%</span><span className="absolute right-0 top-[126px] -translate-y-1/2">{maximum / 2}%</span><span className="absolute bottom-[4px] right-0 translate-y-1/2">0%</span></div>
            <div className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:thin]">
              <div style={{ minWidth: chartWidth }}>
                <div className="relative h-[220px] border-b border-[#DDE4ED]">
                  <div className="pointer-events-none absolute inset-x-0 top-[36px] border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 top-[126px] border-t border-dashed border-[#E8EDF4]" />
                  <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
                    {points.map((point) => <div key={point.project} className="flex items-end justify-center gap-2 px-2 pb-[4px]">
                      {metrics.map((metric) => {
                        const value = point[metric.key];
                        return <div key={metric.key} className="relative h-[180px] w-[36px] shrink-0">
                          {value !== null && <motion.div initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${Math.max(1, Math.min(value / maximum, 1) * 100)}%` }} transition={{ type: "spring", bounce: 0, duration: 0.38 }} className={`absolute bottom-0 left-0 right-0 rounded-t-[7px] bg-gradient-to-t ${metric.color}`}><span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#40506B]">{formatRatio(value)}</span></motion.div>}
                        </div>;
                      })}
                    </div>)}
                  </div>
                </div>
                <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map((point) => <div key={point.project} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{point.launchDate || "—"}</span><span className="mt-1 block break-words text-[10.5px] font-medium leading-4 text-[#40506B]">{point.project}</span></div>)}</div>
              </div>
            </div>
          </div>
        </section>;
      })}
    </div>}
  </div>;
}
