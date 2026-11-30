"use client";

import { motion, useReducedMotion } from "framer-motion";
import { antBasicColumns, antBasicPoints } from "@/lib/ant-basic-chart-data";

type Project = { project: string; launchDate: string };

const metrics = [
  { key: "top", title: "Top keepout" },
  { key: "bottom", title: "Bottom Keepout" },
] as const;

function formatValue(value: number) {
  return Number(value.toFixed(2)).toString();
}

export default function AntBasicCharts({ headers, rows, projects }: { headers: string[]; rows: string[][]; projects: Project[] }) {
  const reducedMotion = useReducedMotion();
  const columns = antBasicColumns(headers);
  const missing = [columns.project < 0 ? "Project" : "", columns.top < 0 ? "Top keepout" : "", columns.bottom < 0 ? "Bottom keepout" : ""].filter(Boolean);

  return <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
    {missing.length > 0 && <p role="status" className="mb-4 rounded-xl border border-[#EBDCB8] bg-[#FFF9ED] px-4 py-3 text-[12px] text-[#846224]">ANT Phone sheet is missing: {missing.join(", ")}</p>}
    <div className="grid gap-4">
      {metrics.map(({ key, title }) => {
        const points = antBasicPoints(headers, rows, projects, key);
        const maximum = Math.max(2, Math.ceil(Math.max(0, ...points.map(({ value }) => value)) * 1.15 / 2) * 2);
        return <section key={key} className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
          <div className="border-b border-black/[0.055] pb-4">
            <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">ANT Basic Information</p>
            <h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{title}</h2>
            <p className="mt-1 text-[11px] text-[#8995A8]">{points.length} {points.length === 1 ? "project" : "projects"} · Roadmap launch order</p>
          </div>
          {points.length === 0 ? <div className="grid min-h-[240px] place-items-center text-center text-[12px] text-[#8A96AA]">No {title} values for the selected projects.</div> : <div className="mt-5 flex min-w-0 gap-3" role="img" aria-label={`${title} by project: ${points.map(({ project, value }) => `${project} ${formatValue(value)}`).join("; ")}`}>
            <div aria-hidden="true" className="relative h-[218px] w-9 shrink-0 text-right text-[10px] tabular-nums text-[#8995A8]"><span className="absolute right-0 top-[34px] -translate-y-1/2">{maximum}</span><span className="absolute right-0 top-[126px] -translate-y-1/2">{maximum / 2}</span><span className="absolute bottom-[4px] right-0 translate-y-1/2">0</span></div>
            <div className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:thin]">
              <div style={{ minWidth: Math.max(560, points.length * 86) }}>
                <div className="relative h-[218px] border-b border-[#DDE4ED]">
                  <div className="pointer-events-none absolute inset-x-0 top-[34px] border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 top-[126px] border-t border-dashed border-[#E8EDF4]" />
                  <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
                    {points.map(({ project, value }) => {
                      const height = Math.max(1, value / maximum * 100);
                      return <div key={project} className="flex items-end justify-center px-2 pb-[4px]">
                        <div className="relative h-[180px] w-[42px] shrink-0">
                          <motion.div initial={reducedMotion ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ type: "spring", bounce: 0, duration: 0.42 }} style={{ height: `${height}%`, transformOrigin: "bottom" }} className="absolute bottom-0 inset-x-0 rounded-t-[8px] bg-gradient-to-t from-[#3274C7] to-[#77A9E2]" />
                          <motion.span initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18, delay: reducedMotion ? 0 : 0.22 }} style={{ bottom: `calc(${height}% + 5px)` }} className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#40506B]">{formatValue(value)}</motion.span>
                        </div>
                      </div>;
                    })}
                  </div>
                </div>
                <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map(({ project, launchDate }) => <div key={project} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{launchDate || "—"}</span><span className="mt-1 block break-words text-[10.5px] font-medium leading-4 text-[#40506B]">{project}</span></div>)}</div>
              </div>
            </div>
          </div>}
        </section>;
      })}
    </div>
  </div>;
}
