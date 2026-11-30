"use client";

import { useMemo, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, MagnifyingGlass } from "@phosphor-icons/react";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import { audioScatterX, compareAudioProjects, EARBUDS_PCC_AXES, parseAudioChartNumber, parseAudioChartPercent, pccProjectSeries } from "@/lib/audio-chart-data";

type Project = { project: string; designTeam: string; productFamily: string; productCategory?:string|null; launchYear: string; launchDate: string };
type Point = { project: string; family: string; x: number; y: number };
const UNCATEGORIZED = "__uncategorized__";
const COLORS = ["#4B83C3", "#58A795", "#A18BC4", "#D9A067", "#CD8296", "#7188A8", "#9DAF79"];

function numberAt(row: string[], column: number): number | null {
  return column < 0 ? null : parseAudioChartNumber(row[column]);
}

function format(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function ChartCard({ title, subtitle, section = "Music", category = "Phone", children }: { title: string; subtitle: string; section?: string; category?: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
    <div className="border-b border-black/[0.055] pb-4"><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">{category} · {section}</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{title}</h2><p className="mt-1 text-[11px] text-[#8995A8]">{subtitle}</p></div>
    {children}
  </section>;
}

function ScatterChart({ title, xLabel, yLabel, points, colors, section = "Music", category = "Phone", reverseX = false, xDomain, yDomain, ySuffix = "" }: { title: string; xLabel: string; yLabel: string; points: Point[]; colors: Map<string, string>; section?: string; category?: string; reverseX?: boolean; xDomain?: readonly [number, number]; yDomain?: readonly [number, number]; ySuffix?: string }) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState<number | null>(null);
  const families = [...new Set(points.map((point) => point.family))].sort();
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const domain = (values: number[]) => {
    const low = Math.min(...values);
    const high = Math.max(...values);
    const pad = Math.max((high - low) * 0.1, Math.abs(high) * 0.05, 1);
    return [low - pad, high + pad] as const;
  };
  const [minX, maxX] = xDomain ?? (points.length ? domain(xs) : [0, 1]);
  const [minY, maxY] = yDomain ?? (points.length ? domain(ys) : [0, 1]);
  const xAt = (value: number) => 62 + audioScatterX(value, minX, maxX, reverseX) * 598;
  const yAt = (value: number) => 252 - (value - minY) / (maxY - minY) * 210;
  const active = hovered === null ? null : points[hovered];
  return <ChartCard title={title} section={section} category={category} subtitle={`${points.length} points · colored by Product Family${reverseX ? " · horizontal axis: high to low" : ""}`}>
    {points.length === 0 ? <div className="grid h-[280px] place-items-center text-[12px] text-[#9AA5B5]">No paired {title} values for selected projects</div> : <>
      <div className="mt-5 w-full overflow-x-auto">
        <div className="relative min-w-[560px]">
          <svg viewBox="0 0 710 310" className="w-full" role="img" aria-label={`${title}: ${xLabel} horizontally${reverseX ? ", high to low" : ""}, ${yLabel} vertically; ${points.length} points`}>
            {[0, 0.25, 0.5, 0.75, 1].map((step) => <g key={step}><line x1="62" x2="660" y1={252 - step * 210} y2={252 - step * 210} stroke="#E9EDF3" strokeDasharray={step ? "3 5" : undefined} /><text x="52" y={256 - step * 210} textAnchor="end" fill="#718098" fontSize="8" fontWeight="500">{format(minY + step * (maxY - minY))}{ySuffix}</text><text x={62 + step * 598} y="273" textAnchor="middle" fill="#718098" fontSize="8" fontWeight="500">{format(reverseX ? maxX - step * (maxX - minX) : minX + step * (maxX - minX))}</text></g>)}
            <line x1="62" x2="62" y1="42" y2="252" stroke="#DDE4ED" /><text x="361" y="303" textAnchor="middle" fill="#536580" fontSize="9" fontWeight="600">{xLabel}</text><text x="13" y="148" textAnchor="middle" transform="rotate(-90 13 148)" fill="#536580" fontSize="9" fontWeight="600">{yLabel}</text>
            {points.map((point, index) => <motion.circle key={`${point.project}:${index}`} cx={xAt(point.x)} cy={yAt(point.y)} r="6" fill={colors.get(point.family)} stroke="white" strokeWidth="2" style={{ filter: "drop-shadow(0 2px 3px rgba(37,51,77,0.16))" }} tabIndex={0} aria-label={`${point.project}, ${point.family}: ${xLabel} ${format(point.x)}, ${yLabel} ${format(point.y)}${ySuffix}`} onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)} initial={reducedMotion ? false : { opacity: 0, r: 0 }} animate={{ opacity: 1, r: 6 }} transition={{ type: "spring", bounce: 0, duration: 0.38, delay: Math.min(index * 0.012, 0.25) }} />)}
          </svg>
          {active && <div role="tooltip" className="pointer-events-none absolute z-10 min-w-[170px] max-w-[190px] rounded-2xl border border-[#E7ECF3] bg-white/95 px-3 py-2 text-[11px] text-[#596A84] shadow-[0_12px_32px_-14px_rgba(31,51,81,0.32)] backdrop-blur-xl" style={{ left: `${Math.min(xAt(active.x) + 12, 525) / 710 * 100}%`, top: `${Math.max(8, yAt(active.y) - 58) / 310 * 100}%` }}><span className="block font-semibold text-[#26344E]">{active.project}</span><span className="block">{active.family} · {format(active.x)}, {format(active.y)}{ySuffix}</span></div>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{families.map((family) => <span key={family} className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#64738A]"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.get(family) }} />{family}</span>)}</div>
    </>}
  </ChartCard>;
}

function BarChart({ title, header, column, projectColumn, rows, projects, section = "Music", category = "Phone" }: { title: string; header: string; column: number; projectColumn: number; rows: string[][]; projects: Project[]; section?: string; category?: string }) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState<number | null>(null);
  const metadata = new Map(projects.map((project) => [project.project, project]));
  const totals = new Map<string, { sum: number; count: number }>();
  for (const row of rows) {
    const project = row[projectColumn]?.trim();
    const value = numberAt(row, column);
    if (!project || value === null) continue;
    const current = totals.get(project) ?? { sum: 0, count: 0 };
    totals.set(project, { sum: current.sum + value, count: current.count + 1 });
  }
  const points = [...totals].map(([project, { sum, count }]) => ({ project, value: sum / count, date: metadata.get(project)?.launchDate ?? "" }))
    .sort((a, b) => compareAudioProjects({ project: a.project, launchDate: a.date }, { project: b.project, launchDate: b.date }));
  const values = points.map(({ value }) => value);
  const high = Math.max(0, ...values);
  const low = Math.min(0, ...values);
  const range = high - low || 1;
  const zero = high / range * 190;
  return <ChartCard title={title} section={section} category={category} subtitle={`${points.length} projects · Roadmap date order${points.some((point) => !point.date) ? " · undated last" : ""}`}>
    {points.length === 0 ? <div className="grid h-[260px] place-items-center text-[12px] text-[#9AA5B5]">No {header} values for selected projects</div> : <div className="mt-5 flex gap-2" role="img" aria-label={`${title} by project, sorted by Roadmap date and then alphabetically`}>
      <div aria-hidden="true" className="relative mt-10 h-[190px] w-10 shrink-0 text-right text-[11px] font-medium tabular-nums text-[#718098]"><span className="absolute right-0 top-0 -translate-y-1/2">{format(high)}</span><span className="absolute right-0 -translate-y-1/2" style={{ top: zero }}>0</span>{low < 0 && <span className="absolute bottom-0 right-0 translate-y-1/2">{format(low)}</span>}</div>
      <div className="min-w-0 flex-1 overflow-x-auto pb-2 [scrollbar-width:thin]"><div className="pt-10" style={{ minWidth: `${Math.max(points.length * 74, 390)}px` }}>
        <div className="relative h-[190px]"><div className="absolute inset-x-0 top-0 border-t border-dashed border-[#E9EDF3]" /><div className="absolute inset-x-0 border-t border-[#DDE4ED]" style={{ top: zero }} />
          <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map(({ project, value, date }, index) => <div key={project} tabIndex={0} aria-label={`${project} · ${date || "No Roadmap date"} · ${title}: ${format(value)}`} onMouseEnter={() => setHovered(index)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)} className="relative h-full cursor-default px-2 outline-none focus-visible:ring-2 focus-visible:ring-[#4B83C3]/40"><motion.div className="absolute left-2 right-2 rounded-t-[7px] bg-gradient-to-t from-[#2E70D4] to-[#65A7F3]" style={value >= 0 ? { bottom: `${100 - zero / 190 * 100}%` } : { top: `${zero / 190 * 100}%`, borderRadius: "0 0 7px 7px" }} initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${Math.max(2, Math.abs(value) / range * 190)}px` }} transition={{ type: "spring", bounce: 0, duration: 0.42 }}><span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-semibold tabular-nums text-[#30415D] ${value >= 0 ? "bottom-full mb-1" : "top-full mt-1"}`}>{format(value)}</span></motion.div></div>)}</div>
          {hovered !== null && points[hovered] && <div role="tooltip" className="pointer-events-none absolute top-3 z-10 min-w-[152px] max-w-[190px] rounded-2xl border border-[#E7ECF3] bg-white/95 px-3 py-2 text-[11px] text-[#596A84] shadow-[0_12px_32px_-14px_rgba(31,51,81,0.32)] backdrop-blur-xl" style={{ left: `${Math.min((hovered + 0.5) / points.length * 100, 76)}%` }}><span className="block font-semibold text-[#26344E]">{points[hovered].project}</span><span className="block">{title}: {format(points[hovered].value)}</span></div>}
        </div>
        <div className="mt-6 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map(({ project, date }) => <div key={project} className="px-1 text-center"><span className="block text-[10px] text-[#8B9AAF]">{date || "—"}</span><span className="mt-1 block break-words text-[11px] font-medium leading-[1.25] text-[#40506B]">{project}</span></div>)}</div>
      </div></div>
    </div>}
  </ChartCard>;
}

function PccRadarChart({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState<{ project: string; axis: string; value: number; x: number; y: number } | null>(null);
  const series = pccProjectSeries(headers, rows);
  const colors = new Map(series.map(({ project }, index) => [project, COLORS[index % COLORS.length]]));
  const centerX = 350;
  const centerY = 170;
  const position = (index: number, radius: number) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / EARBUDS_PCC_AXES.length;
    return [centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius] as const;
  };
  const polygon = (radius: number) => EARBUDS_PCC_AXES.map((_, index) => position(index, radius).join(",")).join(" ");
  return <ChartCard title="PCC" section="Frequency profile" category="Earbuds" subtitle={`${series.length} selected projects · PCC scale −1 to 1`}>
    {series.length === 0 ? <div className="grid h-[300px] place-items-center text-[12px] text-[#9AA5B5]">No selected projects</div> : <>
      <div className="mt-4 w-full overflow-x-auto"><div className="relative min-w-[560px]">
        <svg viewBox="0 0 700 355" className="w-full" role="img" aria-label={`PCC radar chart comparing ${series.length} selected projects across five frequency dimensions`}>
          {[27, 54, 81, 108].map((radius) => <polygon key={radius} points={polygon(radius)} fill={radius === 108 ? "#F8FBFF" : "none"} stroke="#E4EAF2" strokeWidth="1" />)}
          {EARBUDS_PCC_AXES.map((name, index) => {
            const [endX, endY] = position(index, 108);
            const [labelX, labelY] = position(index, 133);
            return <g key={name}><line x1={centerX} y1={centerY} x2={endX} y2={endY} stroke="#E4EAF2" /><text x={labelX} y={labelY + 4} textAnchor={labelX > centerX + 20 ? "start" : labelX < centerX - 20 ? "end" : "middle"} fill="#60718B" fontSize="11" fontWeight="600">{name}</text></g>;
          })}
          <text x="359" y="173" fill="#8190A5" fontSize="11">−1</text><text x="359" y="119" fill="#8190A5" fontSize="11">0</text><text x="359" y="65" fill="#8190A5" fontSize="11">1</text>
          {series.map(({ project, values }) => {
            const color = colors.get(project);
            const coordinates = values.map((value, index) => value === null ? null : position(index, (value + 1) / 2 * 108));
            const complete = coordinates.every((point) => point !== null);
            return <g key={project}>
              {complete && <motion.polygon points={coordinates.map((point) => point?.join(",")).join(" ")} fill={color} fillOpacity="0.07" stroke={color} strokeWidth="2" strokeLinejoin="round" initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }} />}
              {!complete && coordinates.map((point, index) => point && coordinates[(index + 1) % coordinates.length] ? <line key={index} x1={point[0]} y1={point[1]} x2={coordinates[(index + 1) % coordinates.length]![0]} y2={coordinates[(index + 1) % coordinates.length]![1]} stroke={color} strokeWidth="2" /> : null)}
              {coordinates.map((point, index) => {
                const value = values[index];
                return point && value !== null ? <circle key={index} cx={point[0]} cy={point[1]} r="4.5" fill={color} stroke="white" strokeWidth="1.5" tabIndex={0} aria-label={`${project}, ${EARBUDS_PCC_AXES[index]}: ${format(value)}`} onMouseEnter={() => setHovered({ project, axis: EARBUDS_PCC_AXES[index], value, x: point[0], y: point[1] })} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered({ project, axis: EARBUDS_PCC_AXES[index], value, x: point[0], y: point[1] })} onBlur={() => setHovered(null)} /> : null;
              })}
            </g>;
          })}
        </svg>
        {hovered && <div role="tooltip" className="pointer-events-none absolute z-10 min-w-[180px] rounded-2xl border border-[#E7ECF3] bg-white/95 px-3 py-2 text-[11px] text-[#596A84] shadow-[0_12px_32px_-14px_rgba(31,51,81,0.32)] backdrop-blur-xl" style={{ left: `${Math.min(hovered.x + 12, 510) / 700 * 100}%`, top: `${Math.max(8, hovered.y - 58) / 355 * 100}%` }}><span className="block font-semibold text-[#26344E]">{hovered.project}</span><span className="block">{hovered.axis}: {format(hovered.value)}</span></div>}
      </div></div>
      <div className="mt-2 flex flex-wrap gap-2">{series.map(({ project, values }) => <span key={project} className="inline-flex items-center gap-2 rounded-full bg-[#F4F7FB] px-2.5 py-1 text-[11px] font-medium text-[#536580]"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: colors.get(project) }} />{project}{values.every((value) => value === null) ? " · No PCC data" : ""}</span>)}</div>
    </>}
  </ChartCard>;
}

export default function AudioCharts({ headers, rows, projects, phoneSection, isEarbuds = false, watchMusic = false, watchSpeech = false, watchHaptic = false, isTag = false, fallback }: { headers: string[]; rows: string[][]; projects: Project[]; phoneSection: "music" | "speech" | "haptic" | null; isEarbuds?: boolean; watchMusic?: boolean; watchSpeech?: boolean; watchHaptic?: boolean; isTag?: boolean; fallback: (rows: string[][]) => ReactNode }) {
  const [query, setQuery] = useState("");
  const [designTeams, setDesignTeams] = useState<string[]>([]);
  const [families, setFamilies] = useState<string[]>([]);
  const [years, setYears] = useState<string[]>([]);
  const [indiaFilters, setIndiaFilters] = useState<string[]>([]);
  const [obsFilters, setObsFilters] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const projectColumn = headers.findIndex((header) => header.trim().toLowerCase() === "project");
  const indiaColumn = headers.findIndex((header) => header.trim().toLowerCase() === "india/non-india");
  const obsColumn = headers.findIndex((header) => header.trim().toLowerCase() === "obs/tws");
  const metadata = useMemo(() => new Map(projects.map((project) => [project.project, project])), [projects]);
  const available = useMemo(() => [...new Set(rows.map((row) => row[projectColumn]?.trim()).filter(Boolean))].map((name) => metadata.get(name) ?? { project: name, designTeam: "", productFamily: "", launchYear: "", launchDate: "" }), [metadata, projectColumn, rows]);
  const attributeOptions = (column: number) => column < 0 ? [] : [...new Set(rows.map((row) => row[column]?.trim()).filter((value): value is string => Boolean(value)))].sort().map((value) => ({ value, label: value }));
  const attributeRows = isEarbuds ? rows.filter((row) => (!indiaFilters.length || indiaFilters.includes(row[indiaColumn]?.trim() ?? "")) && (!obsFilters.length || obsFilters.includes(row[obsColumn]?.trim() ?? ""))) : rows;
  const attributeProjects = new Set(attributeRows.map((row) => row[projectColumn]?.trim()));
  const familyColors = new Map([...new Set(available.map((project) => project.productFamily || "Uncategorized"))].sort().map((family, index) => [family, COLORS[index % COLORS.length]]));
  const options = (field: "designTeam" | "productFamily" | "launchYear") => field === "productFamily" && phoneSection
    ? [...new Set(available.filter(p=>p.productCategory==="Phone").map(p=>p.productFamily))].sort().map(value=>({value,label:value}))
    : [...new Set(available.map((project) => project[field]).filter(Boolean))].sort().map((value) => ({ value, label: value })).concat(available.some((project) => !project[field]) ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : []);
  const candidates = available.filter((project) => {
    const search = query.trim().toLowerCase().replace(/[\s_-]+/g, "");
    return (!isEarbuds || attributeProjects.has(project.project))
      && (!search || project.project.toLowerCase().replace(/[\s_-]+/g, "").includes(search))
      && (watchMusic || watchSpeech || watchHaptic || isTag || !designTeams.length || designTeams.includes(project.designTeam || UNCATEGORIZED))
      && (watchMusic || watchSpeech || watchHaptic || isTag || !families.length || families.includes(project.productFamily || UNCATEGORIZED))
      && (!years.length || years.includes(project.launchYear || UNCATEGORIZED));
  }).sort(compareAudioProjects);
  const visible = candidates.filter(({ project }) => !excluded.includes(project));
  const selected = new Set(visible.map(({ project }) => project));
  const selectedRows = attributeRows.filter((row) => selected.has(row[projectColumn]?.trim() ?? ""));
  const xColumn = headers.findIndex((header) => header.trim() === "Deep Bass(MaxVol)");
  const watchBassColumn = headers.findIndex((header) => header.trim() === "Bass(MaxVol)");
  const yColumn = headers.findIndex((header) => header.trim() === "Deep Bass(@Vol Step=65 dBSPL)");
  const midColumn = headers.findIndex((header) => header.trim() === "Mid-Band Level");
  const pressureColumn = headers.findIndex((header) => header.trim() === "Soud Pressure");
  const pairedPoints = (xIndex: number, yIndex: number, yParser = parseAudioChartNumber) => selectedRows.flatMap((row) => {
    const x = numberAt(row, xIndex);
    const y = yIndex < 0 ? null : yParser(row[yIndex]);
    if (x === null || y === null) return [];
    const project = row[projectColumn]?.trim() ?? "";
    return [{ project, family: metadata.get(project)?.productFamily || "Uncategorized", x, y }];
  });
  const smosColumn = headers.findIndex((header) => header.trim() === "Handsfree SMOS");
  const nmosColumn = headers.findIndex((header) => header.trim() === "Handsfree NMOS");
  const loudnessColumn = headers.findIndex((header) => header.trim() === "Rx Loudness");
  const eccColumn = headers.findIndex((header) => header.trim() === "ECC");
  const gForceColumn = headers.findIndex((header) => header.trim() === "G-force(norm)_RefMdu55");
  const vibrationColumn = headers.findIndex((header) => header.trim() === "Max Vibration Gpp(Android Key)");
  const attackColumn = headers.findIndex((header) => header.trim() === "Attack time(ms)");
  const breakColumn = headers.findIndex((header) => header.trim() === "Break time(ms)");
  const pccColumn = headers.findIndex((header) => header.trim() === "PCC");
  const rmseColumn = headers.findIndex((header) => header.trim() === "RMSE");
  const onrColumn = headers.findIndex((header) => header.trim() === "ONR");
  const pncColumn = headers.findIndex((header) => header.trim() === "PNC");
  const tagAverageColumn = headers.findIndex((header) => header.trim() === "Loudness_avg");
  const tagMaximumColumn = headers.findIndex((header) => header.trim() === "Max_Loudness");
  function toggleFiltered() {
    const names = new Set(candidates.map(({ project }) => project));
    setExcluded(visible.length === candidates.length ? [...new Set([...excluded, ...names])] : excluded.filter((name) => !names.has(name)));
  }
  return <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5"><section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE] lg:flex-row">
    <aside aria-label="Audio filters" className="flex max-h-[45vh] min-h-0 w-full shrink-0 flex-col overflow-y-auto border-b border-black/[0.06] bg-white/72 p-3.5 lg:max-h-none lg:w-[250px] lg:border-b-0 lg:border-r">
      <label className="relative block shrink-0"><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" aria-label="Search projects" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search projects" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>
      <div className="mt-2 grid shrink-0 gap-1.5">{isEarbuds ? <><AppleMultiSelect values={indiaFilters} onChange={setIndiaFilters} summaryPrefix="India/non-India" ariaLabel="Filter by India/non-India" options={attributeOptions(indiaColumn)} /><AppleMultiSelect values={obsFilters} onChange={setObsFilters} summaryPrefix="OBS/TWS" ariaLabel="Filter by OBS/TWS" options={attributeOptions(obsColumn)} /></> : !watchMusic && !watchSpeech && !watchHaptic && !isTag ? <><AppleMultiSelect classificationKind="team" values={designTeams} onChange={setDesignTeams} summaryPrefix="Design Team" ariaLabel="Filter by Design Team" options={options("designTeam")} /><AppleMultiSelect classificationKind="family" values={families} onChange={setFamilies} summaryPrefix="Product Family" ariaLabel="Filter by Product Family" options={options("productFamily")} /></> : null}<AppleMultiSelect values={years} onChange={setYears} summaryPrefix="Launch Year" ariaLabel="Filter by Launch Year" options={options("launchYear")} /></div>
      <button type="button" disabled={!candidates.length} onClick={toggleFiltered} className="mt-4 h-10 shrink-0 cursor-pointer rounded-xl bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-45">{visible.length === candidates.length ? `Remove filtered (${candidates.length})` : `Select filtered (${candidates.length})`}</button>
      <div className="mt-3 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[#8A96AA]">Projects</span><span className="text-[9px] font-semibold text-[#4D6485]">{visible.length} selected</span></div>
      <div className="mt-1.5 space-y-1">{candidates.map(({ project, productFamily, launchYear }) => {
        const active = !excluded.includes(project);
        return <button key={project} type="button" aria-pressed={active} onClick={() => setExcluded(active ? [...excluded, project] : excluded.filter((name) => name !== project))} className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${active ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"}`}><span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${active ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>{active && <Check size={10} weight="bold" />}</span><span className="min-w-0"><span className="block truncate text-[10.5px] font-medium">{project}</span><span className={`mt-0.5 block truncate text-[8px] ${active ? "text-white/55" : "text-[#98A3B5]"}`}>{productFamily || "Uncategorized"}{launchYear ? ` · ${launchYear}` : ""}</span></span></button>;
      })}</div>
    </aside>
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
      {isEarbuds ? <div className="grid gap-4">
        <ScatterChart title="PCC and RMSE" section="Correlation" category="Earbuds" xLabel="PCC" yLabel="RMSE" xDomain={[-1, 1]} points={pairedPoints(pccColumn, rmseColumn).filter(({ x }) => x >= -1 && x <= 1)} colors={familyColors} />
        <PccRadarChart headers={headers} rows={selectedRows} />
        <BarChart title="ONR" section="Noise reduction" category="Earbuds" header="ONR" column={onrColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} />
        <BarChart title="PNC" section="Noise reduction" category="Earbuds" header="PNC" column={pncColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} />
      </div> : isTag ? <div className="grid gap-4"><BarChart title="Loundness_avg" header="Loudness_avg" column={tagAverageColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} category="Tag" section="Loudness" /><BarChart title="Loundness_max" header="Max_Loudness" column={tagMaximumColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} category="Tag" section="Loudness" /></div> : watchMusic ? <div className="grid gap-4"><BarChart title="Bass" header="Bass(MaxVol)" column={watchBassColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Music" category="Watch" /><BarChart title="Mid-Band Level" header="Mid-Band Level" column={midColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Music" category="Watch" /><BarChart title="Sound Pressure" header="Soud Pressure" column={pressureColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Music" category="Watch" /></div> : watchSpeech ? <div className="grid gap-4"><ScatterChart title="SMOS/NMOS" section="Speech" category="Watch" xLabel="Handsfree SMOS" yLabel="Handsfree NMOS" xDomain={[1, 5]} yDomain={[1, 5]} points={pairedPoints(smosColumn, nmosColumn).filter(({ x, y }) => x >= 1 && x <= 5 && y >= 1 && y <= 5)} colors={familyColors} /><ScatterChart title="Rx Loudness/ECC" section="Speech" category="Watch" xLabel="Rx Loudness" yLabel="ECC" reverseX ySuffix="%" points={pairedPoints(loudnessColumn, eccColumn, parseAudioChartPercent)} colors={familyColors} /></div> : watchHaptic ? <div className="grid gap-4"><BarChart title="G-force" header="G-force(norm)_RefMdu55" column={gForceColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Haptic" category="Watch" /><BarChart title="Max Vib Gpp" header="Max Vibration Gpp(Android Key)" column={vibrationColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Haptic" category="Watch" /><ScatterChart title="Attack/Break" section="Haptic" category="Watch" xLabel="Attack time(ms)" yLabel="Break time(ms)" points={pairedPoints(attackColumn, breakColumn)} colors={familyColors} /></div> : phoneSection === "music" ? <div className="grid gap-4"><ScatterChart title="Deep Bass" xLabel="Deep Bass(MaxVol)" yLabel="Deep Bass(@Vol Step=65 dBSPL)" xDomain={[30, 60]} yDomain={[20, 50]} points={pairedPoints(xColumn, yColumn).filter(({ x, y }) => x >= 30 && x <= 60 && y >= 20 && y <= 50)} colors={familyColors} /><BarChart title="Mid-Band Level" header="Mid-Band Level" column={midColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} /><BarChart title="Sound Pressure" header="Soud Pressure" column={pressureColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} /></div> : phoneSection === "speech" ? <div className="grid gap-4"><ScatterChart title="SMOS/NMOS" section="Speech" xLabel="Handsfree SMOS" yLabel="Handsfree NMOS" xDomain={[1, 5]} yDomain={[1, 5]} points={pairedPoints(smosColumn, nmosColumn).filter(({ x, y }) => x >= 1 && x <= 5 && y >= 1 && y <= 5)} colors={familyColors} /><ScatterChart title="Rx Loudness/ECC" section="Speech" xLabel="Rx Loudness" yLabel="ECC" reverseX ySuffix="%" points={pairedPoints(loudnessColumn, eccColumn, parseAudioChartPercent)} colors={familyColors} /></div> : phoneSection === "haptic" ? <div className="grid gap-4"><BarChart title="G-force" header="G-force(norm)_RefMdu55" column={gForceColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Haptic" /><BarChart title="Max Vib Gpp" header="Max Vibration Gpp(Android Key)" column={vibrationColumn} projectColumn={projectColumn} rows={selectedRows} projects={projects} section="Haptic" /><ScatterChart title="Attack/Break" section="Haptic" xLabel="Attack time(ms)" yLabel="Break time(ms)" points={pairedPoints(attackColumn, breakColumn)} colors={familyColors} /></div> : fallback(selectedRows)}
    </div>
  </section></div>;
}
