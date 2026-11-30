"use client";

import { useState } from "react";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "framer-motion";
import { scheduleGap, signedGap } from "@/lib/schedule-generator-model";
import ScheduleTimeline from "@/components/ScheduleTimeline";
import ProjectStatusSchedule from "@/components/ProjectStatusSchedule";
import type { MainSchedule } from "@/lib/schedule-dashboard";

function displayDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[2]} / ${match[3]} / ${match[1]}` : value;
}

export default function ScheduleAllWorkspace({ schedule, mainSchedules, configurations, failed }: {
  schedule: Record<string, Record<string, string>>;
  mainSchedules: Record<string, MainSchedule>;
  configurations: Record<string, { id: string; label: string; columns: MainSchedule["columns"]; record: Record<string,string> }[]>;
  failed: boolean;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"development" | "schedules">("development");
  const search = query.trim().toLowerCase();
  const projects = Object.entries(schedule).filter(([project]) => project.toLowerCase().includes(search));

  const timelineProjects = Object.fromEntries(Object.entries(schedule).flatMap(([project, record]) => configurations[project]?.map(row => [`${project} · ${row.label}`, row.record]) ?? [[project, record]]));
  return <section className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_48px_-20px_rgba(15,23,42,0.10)]">
    <nav aria-label="Schedule sections" className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 border-b border-black/[0.06] px-4 pt-3 sm:px-6 lg:px-8">
      <div className="flex gap-1" role="tablist">
        {([["development", "Ongoing projects"], ["schedules", "All project schedules"]] as const).map(([tab, label]) => {
          const active = activeTab === tab;
          return <button key={tab} type="button" role="tab" aria-selected={active} aria-controls={`schedule-${tab}-panel`} onClick={() => setActiveTab(tab)} className={`relative shrink-0 px-4 pb-4 pt-2 text-left outline-none transition-colors active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-[#0066FF]/20 ${active ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`}>
            <span className="block whitespace-nowrap text-[13px] font-semibold">{label}</span>
            {active && <motion.span layoutId="schedule-page-active" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" transition={{ type: "spring", stiffness: 430, damping: 38 }} />}
          </button>;
        })}
      </div>
      {activeTab === "schedules" && <div className="mb-3 flex h-10 w-full items-center gap-2.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 text-[#8B98AA] transition-[background-color,border-color,box-shadow] focus-within:border-[#A8C4EA] focus-within:bg-white focus-within:shadow-[0_0_0_4px_rgba(0,102,255,0.07)] sm:w-[260px]">
        <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
        <input aria-label="Search projects" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" className="min-w-0 flex-1 bg-transparent text-[13px] text-[#172033] outline-none placeholder:text-[#99A5B6]" />
        {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="grid size-6 shrink-0 place-items-center rounded-full text-[#8A96A8] hover:bg-[#E9EEF5] hover:text-[#34435A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0066FF]/30"><X size={12} weight="bold" /></button>}
      </div>}
    </nav>
    <div className={`min-h-0 flex-1 space-y-6 overscroll-contain px-6 py-6 lg:px-8 ${activeTab === "development" ? "overflow-hidden" : "overflow-y-auto"}`}>
      {failed && <p role="alert" className="rounded-xl border border-[#F1C7CA] bg-[#FFF4F4] px-4 py-3 text-[13px] text-[#A3323B]">Unable to load HW Schedule from Google Sheets.</p>}
      {!failed && Object.keys(schedule).length === 0 && <p className="py-16 text-center text-[13px] text-[#8492A7]">No projects in HW Schedule.</p>}
      {!failed && Object.keys(schedule).length > 0 && <AnimatePresence mode="sync" initial={false}>
        {activeTab === "development" ? <motion.div key="development" id="schedule-development-panel" role="tabpanel" className="h-full min-h-0" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
          <ScheduleTimeline projects={timelineProjects} searchQuery="" />
        </motion.div> : <motion.div key="schedules" id="schedule-schedules-panel" role="tabpanel" className="space-y-6" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
          {projects.length === 0 && <p className="py-16 text-center text-[13px] text-[#8492A7]">No matching projects.</p>}
          {projects.map(([project, record]) => (
            <section key={project} className="overflow-hidden rounded-[18px] border border-black/[0.07] bg-white shadow-[0_12px_34px_-28px_rgba(11,18,32,0.35)]">
              <div className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4"><h2 className="text-[15px] font-semibold text-[#172033]">{project}</h2><button type="button" aria-expanded={expanded === project} onClick={() => setExpanded(expanded === project ? null : project)} className="rounded-lg bg-[#F1F4F8] px-3 py-2 text-[11px] text-[#536174]">SW / Camera schedules</button></div>
              {(configurations[project] ?? [{ id: "main", label: "", columns: mainSchedules[project]?.columns ?? [], record }]).map(({id,label,columns,record: dates}) => <div key={id} className="overflow-x-auto">
                {label && <h3 className="bg-[#FBFCFE] px-5 py-2 text-xs font-semibold text-[#354158]">{label}</h3>}
                <table className="min-w-max border-separate border-spacing-0 text-center align-middle">
                  <caption className="sr-only">{project} hardware schedule</caption>
                  <thead><tr>
                    <th scope="col" className="sticky left-0 z-10 w-[78px] min-w-[78px] border-b border-r border-black/[0.07] bg-white px-3 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">Plan</th>
                    {columns.map((column) => <th key={column.id} scope="col" className="h-12 w-[142px] min-w-[142px] border-b border-r border-black/[0.06] bg-white px-3 py-3 text-[11px] font-semibold text-[#4A5A74] last:border-r-0">{column.name}</th>)}
                  </tr></thead>
                  <tbody>
                    {(["POR", "CWV", "Gap"] as const).map((row) => <tr key={row}>
                      <th scope="row" className="sticky left-0 z-10 h-14 border-b border-r border-black/[0.07] bg-[#FBFCFE] px-3 py-3 text-[11px] font-semibold text-[#354158]">{row}</th>
                      {columns.map((column) => {
                        const por = dates[column.porField] ?? "";
                        const cwv = dates[column.cwvField] ?? "";
                        const gap = scheduleGap(por, cwv);
                        return <td key={column.id} className="h-14 border-b border-r border-black/[0.06] bg-white px-2 py-2 text-[11px] font-medium tabular-nums text-[#26344E] last:border-r-0">
                          {row === "Gap" ? gap === null ? null : <span className={`inline-flex min-w-10 justify-center rounded-md px-2 py-1 font-semibold ${gap > 0 ? "bg-[#FFE9E7] text-[#D93F3F]" : "bg-[#EAF8F0] text-[#208B59]"}`}>{signedGap(gap)}</span> : displayDate(row === "POR" ? por : cwv)}
                        </td>;
                      })}
                    </tr>)}
                  </tbody>
                </table>
              </div>)}
              {expanded === project && <div className="space-y-4 p-4"><ProjectStatusSchedule project={project} domain="SW" editing={false} onDirty={() => {}} /><ProjectStatusSchedule project={project} domain="Camera" editing={false} onDirty={() => {}} /></div>}
            </section>
          ))}
        </motion.div>}
      </AnimatePresence>}
    </div>
  </section>;
}
