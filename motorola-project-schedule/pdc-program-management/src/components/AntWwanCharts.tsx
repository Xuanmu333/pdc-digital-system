"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ANT_WWAN_GROUPS, antPerformancePoints, antWwanScale } from "@/lib/ant-wwan-chart-data";

type Project = { project: string; launchDate: string };
type Props = { headers: string[]; rows: string[][]; projects: Project[] };
const PLOT = 220, PADDING = 28, HEIGHT = PLOT + PADDING * 2;
const formatValue = (value: number) => Number(value.toFixed(3)).toString();

export function MetricChart({ title, headers, rows, projects }: Props & { title: string }) {
  const reducedMotion = useReducedMotion();
  const points = antPerformancePoints(headers, rows, projects, title);
  const { min, max, ticks } = antWwanScale(points.map(point => point.value));
  const y = (value: number) => PADDING + (max - value) / (max - min) * PLOT;
  const spring = reducedMotion ? { duration: 0 } : { type: "spring" as const, bounce: 0, duration: 0.42 };
  return <section aria-label={title} className="min-w-0 py-5 first:pt-0 last:pb-0">
    <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#34425B]">{title}</h3>
    <p className="mt-1 text-[11px] text-[#8995A8]">{points.length} {points.length === 1 ? "project" : "projects"} · Roadmap launch order</p>
    {!points.length ? <div className="grid min-h-[240px] place-items-center text-center text-[12px] text-[#8A96AA]">No {title} values for the selected projects.</div> : <div className="mt-3 flex min-w-0 gap-3" role="img" aria-label={`${title} by project: ${points.map(point => `${point.project} ${formatValue(point.value)}`).join("; ")}`}>
      <div aria-hidden="true" className="relative w-12 shrink-0 text-right text-[10px] tabular-nums text-[#8995A8]" style={{ height: HEIGHT }}>{ticks.map(tick => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: y(tick) }}>{formatValue(tick)}</span>)}</div>
      <div className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:thin]">
        <div style={{ minWidth: Math.max(560, points.length * 90) }}>
          <div className="relative" style={{ height: HEIGHT }}>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">{ticks.map(tick => <div key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? "border-[#CDD7E4]" : "border-dashed border-[#E8EDF4]"}`} style={{ top: y(tick) }} />)}</div>
            <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
              {points.map((point, index) => <div key={`${point.project}:${index}`} className="relative mx-auto h-full w-[42px]">
                <motion.div initial={reducedMotion ? false : { y: y(0), scaleY: 0 }} animate={{ y: y(0), scaleY: point.value === 0 ? -1 / PLOT : -point.value / (max - min) }} transition={spring} style={{ height: PLOT, transformOrigin: "50% 0%" }} className="absolute inset-x-0 top-0 rounded-b-[7px] bg-gradient-to-b from-[#77A9E2] to-[#3274C7]" />
                <motion.div initial={reducedMotion ? false : { y: y(0), opacity: 0 }} animate={{ y: y(point.value), opacity: 1 }} transition={spring} className="absolute left-1/2 top-0"><span style={{ top: point.value < 0 ? 7 : -7, transform: `translate(-50%, ${point.value < 0 ? "0" : "-100%"})` }} className="absolute whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#40506B]">{formatValue(point.value)}</span></motion.div>
              </div>)}
            </div>
          </div>
          <div className="mt-1 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map((point, index) => <div key={`${point.project}:${index}`} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{point.launchDate || "—"}</span><span className="mt-1 block break-words text-[10.5px] font-medium leading-4 text-[#40506B]">{point.project}</span></div>)}</div>
        </div>
      </div>
    </div>}
  </section>;
}

export default function AntWwanCharts(props: Props) {
  return <AntPerformanceCharts {...props} groups={ANT_WWAN_GROUPS} section="WWAN Performance" label="ANT Phone WWAN charts" />;
}

export function AntPerformanceCharts({ groups, section, label, ...props }: Props & { groups: readonly { title: string; metrics: readonly { key: string; title: string }[] }[]; section: string; label: string }) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const missing = ["Project", ...groups.flatMap(group => group.metrics.map(metric => metric.title))].filter(title => !props.headers.some(header => normalize(header) === normalize(title)));
  return <div aria-label={label} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
    {!!missing.length && <p role="status" className="mb-4 rounded-xl border border-[#EBDCB8] bg-[#FFF9ED] px-4 py-3 text-[12px] text-[#846224]">ANT Phone sheet is missing: {missing.join(", ")}</p>}
    <div className="grid gap-4">{groups.map(group => <section key={group.title} aria-label={group.title} className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
      <header className="mb-5 border-b border-black/[0.055] pb-4"><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">{section}</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{group.title}</h2></header>
      <div className="divide-y divide-black/[0.055]">{group.metrics.map(metric => <MetricChart key={metric.key} {...props} title={metric.title} />)}</div>
    </section>)}</div>
  </div>;
}
