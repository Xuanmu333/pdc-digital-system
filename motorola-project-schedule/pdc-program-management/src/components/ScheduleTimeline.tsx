"use client";

import { useEffect, useMemo, useRef } from "react";

const MILESTONES = ["PCL", "TR", "EVB", "CF", "OK2Ship"] as const;
const SEGMENT_CLASSES = [
  "bg-[#557FB2] text-white",
  "bg-[#75A5DC] text-white",
  "bg-[#B7D2F0] text-[#263F61]",
  "bg-[#E0EBF8] text-[#263F61]",
] as const;
const WEEK_WIDTH = 88;
const DAY_MS = 86_400_000;

type ScheduleProjects = Record<string, Record<string, string>>;
type Marker = { name: string; date: string; time: number };

function dateTime(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) ? time : null;
}

function monday(time: number): number {
  const day = new Date(time).getUTCDay();
  return time - ((day + 6) % 7) * DAY_MS;
}

function weekLabel(time: number): string {
  const thursday = new Date(time + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const firstThursday = Date.UTC(year, 0, 4);
  const week = 1 + Math.round((time - monday(firstThursday)) / (7 * DAY_MS));
  return `W${String(week).padStart(2, "0")} · ${String(year).slice(2)}`;
}

export default function ScheduleTimeline({ projects, searchQuery }: {
  projects: ScheduleProjects;
  searchQuery: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { rows, weeks, start } = useMemo(() => {
    const items = Object.entries(projects)
      .filter(([, record]) => record.Phase?.trim())
      .map(([project, record]) => ({
        project,
        phase: record.Phase,
        markers: MILESTONES.flatMap((name): Marker[] => {
          const date = record[name] ?? "";
          const time = dateTime(date);
          return time === null ? [] : [{ name, date, time }];
        }).sort((a, b) => a.time - b.time),
      }));
    const dates = items.flatMap((item) => item.markers.map((marker) => marker.time));
    if (dates.length === 0) return { rows: items, start: 0, weeks: [] };
    const first = monday(Math.min(...dates)) - 7 * DAY_MS;
    const last = monday(Math.max(...dates)) + 7 * DAY_MS;
    const count = Math.round((last - first) / (7 * DAY_MS)) + 1;
    return { rows: items, start: first, weeks: Array.from({ length: count }, (_, index) => first + index * 7 * DAY_MS) };
  }, [projects]);
  const visible = rows.filter((item) => item.project.toLowerCase().includes(searchQuery));
  const timelineWidth = weeks.length * WEEK_WIDTH;

  useEffect(() => {
    const firstMarker = rows.find((item) => item.project.toLowerCase().includes(searchQuery) && item.markers.length)?.markers[0];
    if (firstMarker && scrollRef.current) {
      scrollRef.current.scrollLeft = Math.max(0, ((firstMarker.time - start) / (7 * DAY_MS) - 2) * WEEK_WIDTH);
    }
  }, [rows, start, searchQuery]);

  return <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-[#E9EDF3] bg-white shadow-[0_14px_40px_-32px_rgba(15,23,42,0.35)]">
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
      <div style={{ width: 190 + timelineWidth }}>
        <div className="sticky top-0 z-30 flex border-b border-[#E9EDF3] bg-[#F8FAFC]">
          <div className="sticky left-0 z-40 flex w-[190px] shrink-0 items-center border-r border-[#E9EDF3] bg-[#F8FAFC] px-4 text-[11px] font-semibold text-[#52627C]">Project</div>
          <div style={{ width: timelineWidth }} className="flex shrink-0">
            {weeks.map((time) => {
              const date = new Date(time);
              return <div key={time} style={{ width: WEEK_WIDTH }} className="shrink-0 border-r border-[#EDF0F4] text-center tabular-nums">
                <div className="border-b border-[#EDF0F4] py-2.5 text-[11px] font-semibold text-[#33445F]">{date.getUTCMonth() + 1}/{String(date.getUTCDate()).padStart(2, "0")}</div>
                <div className="py-1.5 text-[10px] font-medium text-[#96A2B3]">{weekLabel(time)}</div>
              </div>;
            })}
          </div>
        </div>
        {visible.map(({ project, phase, markers }) => {
          const positions = markers.map((marker) => ((marker.time - start) / (7 * DAY_MS)) * WEEK_WIDTH);
          return <div key={project} className="group flex h-[72px] border-b border-[#F0F2F6] last:border-b-0 hover:bg-[#F9FBFE]">
            <div className="sticky left-0 z-20 flex w-[190px] shrink-0 items-center gap-2 border-r border-[#E9EDF3] bg-white px-4 shadow-[7px_0_16px_-14px_rgba(15,23,42,0.28)] group-hover:bg-[#F9FBFE]">
              <div className="min-w-0"><div className="truncate text-[12px] font-semibold tracking-[-0.01em] text-[#27354C]" title={project}>{project}</div><div className="mt-1 text-[10px] font-medium text-[#96A2B3]">{phase}</div></div>
            </div>
            <div className="relative shrink-0" style={{ width: timelineWidth, backgroundImage: "linear-gradient(to right, rgba(15,23,42,0.035) 1px, transparent 1px)", backgroundSize: `${WEEK_WIDTH}px 100%` }}>
              {markers.slice(0, -1).map((marker, index) => {
                const next = markers[index + 1];
                const width = positions[index + 1] - positions[index];
                if (width <= 6) return null;
                return <div key={`${marker.name}-${next.name}`} className={`absolute top-[40px] flex h-[24px] items-center justify-center overflow-hidden rounded-[7px] px-2 text-[10px] font-semibold shadow-[0_3px_9px_rgba(42,88,145,0.1)] ${SEGMENT_CLASSES[Math.min(index, SEGMENT_CLASSES.length - 1)]}`} style={{ left: positions[index] + 3, width: width - 6 }} title={`${marker.name} → ${next.name} · ${marker.date} – ${next.date}`}>
                  {width >= 76 && <span className="truncate">{marker.name} → {next.name}</span>}
                </div>;
              })}
              {markers.map((marker, index) => <div key={marker.name} className="absolute top-[4px] z-10 -translate-x-1/2 whitespace-nowrap text-center" style={{ left: positions[index] }} title={`${project} · ${marker.name} · ${marker.date}`}>
                <div className="text-[10px] font-semibold leading-[13px] text-[#263F61]">{marker.name}</div>
                <div className="text-[9px] leading-[12px] text-[#8392A7]">{new Date(marker.time).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}</div>
                <div className="mx-auto mt-[6px] size-[7px] rounded-full border border-white bg-[#4D86C9] shadow-[0_0_0_1px_rgba(77,134,201,0.3)]" />
              </div>)}
            </div>
          </div>;
        })}
      </div>
    </div>
    {visible.length === 0 && <p className="px-5 py-10 text-center text-[12px] text-[#8A96A9]">{searchQuery ? "No matching projects in the timeline." : "No projects to display."}</p>}
  </section>;
}
