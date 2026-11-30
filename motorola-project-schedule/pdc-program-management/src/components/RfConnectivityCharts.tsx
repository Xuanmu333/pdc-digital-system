"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, MagnifyingGlass } from "@phosphor-icons/react";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import AppleSelect from "@/components/AppleSelect";
import { RF_ITEM_GROUPS } from "@/lib/rf-data-items";

const UNCATEGORIZED = "__uncategorized__";
const ALL_BANDS = "__all_bands__";
const RF_ITEMS = new Set<string>(RF_ITEM_GROUPS.flatMap((group) => group.items));

type RfProject = { project: string; designTeam: string; productFamily: string; launchYear: string; launchDate: string };
type ChartPoint = { project: string; launchMonth: string; band: string; value: number };

function numericValue(value: string | undefined): number | null {
  const text = value?.trim().replaceAll(",", "").replace(/%$/, "") ?? "";
  if (!text) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function formatValue(value: number): string {
  return Number(value.toFixed(2)).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function ItemChart({ group, item, band, bands, points, onItemChange, onBandChange }: {
  group: (typeof RF_ITEM_GROUPS)[number];
  item: string;
  band: string;
  bands: string[];
  points: ChartPoint[];
  onItemChange: (item: string) => void;
  onBandChange: (band: string) => void;
}) {
  const reducedMotion = useReducedMotion();
  const allNegative = points.length > 0 && points.every(({ value }) => value <= 0);
  const plotted = points.map(({ value }) => allNegative ? Math.abs(value) : value);
  const max = Math.max(0, ...plotted);
  const min = Math.min(0, ...plotted);
  const range = max - min || 1;
  const yAt = (value: number) => 18 + ((max - value) / range) * 82;
  const zeroY = yAt(0);

  return <motion.section layout={!reducedMotion} transition={{ type: "spring", bounce: 0, duration: 0.32 }} className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/[0.055] pb-4">
      <div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">Item category</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{group.name}</h2><p className="mt-1 text-[11px] text-[#8995A8]">{band === ALL_BANDS ? "All bands" : band} · {new Set(points.map(({ project }) => project)).size} projects</p></div>
      <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto"><div className="min-w-0 flex-1 sm:w-[260px]"><AppleSelect value={item} onChange={onItemChange} ariaLabel={`Select ${group.name} item`} options={group.items.map((name) => ({ value: name, label: name }))} /></div><div className="min-w-0 flex-1 sm:w-[130px]"><AppleSelect value={band} onChange={onBandChange} ariaLabel={`Select ${group.name} band`} options={[{ value: ALL_BANDS, label: "Band · All" }, ...bands.map((name) => ({ value: name, label: `Band · ${name}` }))]} /></div></div>
    </div>
    {points.length === 0 ? <div className="grid h-[240px] place-items-center text-center text-[12px] text-[#9AA5B5]">No data for this item and band</div> : <div className="mt-5 flex gap-2" role="img" aria-label={`${group.name}: ${item} by project on ${band === ALL_BANDS ? "all bands" : band}`}>
      <div aria-hidden="true" className="relative h-[180px] w-11 shrink-0 text-right text-[10px] tabular-nums text-[#9AA5B5]"><span className="absolute right-0 top-[18%] -translate-y-1/2">{formatValue(allNegative ? -max : max)}</span>{min === 0 && <span className="absolute right-0 top-[59%] -translate-y-1/2">{formatValue(allNegative ? -max / 2 : max / 2)}</span>}<span className="absolute right-0 -translate-y-1/2" style={{ top: `${zeroY}%` }}>0</span>{min < 0 && <span className="absolute bottom-0 right-0 translate-y-1/2">{formatValue(min)}</span>}</div>
      <div className="min-w-0 flex-1 overflow-x-auto pb-1 [scrollbar-width:thin]">
        <div style={{ minWidth: `${points.length * 86}px` }}>
          <div className="relative h-[180px] border-b border-[#DDE4ED]"><div className="pointer-events-none absolute inset-x-0 top-[18%] border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 top-[59%] border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 border-t border-[#DDE4ED]" style={{ top: `${zeroY}%` }} />
            <div className="relative grid h-full" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map(({ project, launchMonth, band: pointBand, value }, index) => {
              const shown = plotted[index];
              const height = Math.max(2, Math.abs(shown / range) * 82);
              return <div key={`${project}:${pointBand}`} title={`${project} · ${pointBand} · ${launchMonth} · ${item}: ${formatValue(value)}`} className="relative h-full px-2"><motion.div initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${height}%` }} transition={{ type: "spring", bounce: 0, duration: 0.45 }} style={shown < 0 ? { top: `${zeroY}%` } : { bottom: `${100 - zeroY}%` }} className={`absolute left-2 right-2 rounded-t-[8px] bg-gradient-to-t from-[#2E70D4] to-[#65A7F3] ${shown < 0 ? "rounded-b-[8px] rounded-t-none" : ""}`}><span className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#30415D] ${shown < 0 ? "top-full mt-1" : "bottom-full mb-1"}`}>{formatValue(value)}</span></motion.div></div>;
            })}</div>
          </div>
          <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>{points.map(({ project, launchMonth, band: pointBand }) => <div key={`${project}:${pointBand}`} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{band === ALL_BANDS ? pointBand : launchMonth || "—"}</span><span className="mt-1 block break-words text-[10px] font-medium leading-3 text-[#40506B]">{project}</span></div>)}</div>
        </div>
      </div>
    </div>}
  </motion.section>;
}

export default function RfConnectivityCharts({ headers, rows, projects }: { headers: string[]; rows: string[][]; projects: RfProject[] }) {
  const [projectQuery, setProjectQuery] = useState("");
  const [designTeams, setDesignTeams] = useState<string[]>([]);
  const [productFamilies, setProductFamilies] = useState<string[]>([]);
  const [launchYears, setLaunchYears] = useState<string[]>([]);
  const [excludedProjects, setExcludedProjects] = useState<string[]>([]);
  const [selectedItems, setSelectedItems] = useState<Record<string, string>>({});
  const [selectedBands, setSelectedBands] = useState<Record<string, string>>({});

  const projectColumn = headers.findIndex((header) => header.trim().toLowerCase() === "project");
  const itemColumn = headers.findIndex((header) => header.trim().toLowerCase() === "items");
  const bands = headers.filter((header, index) => index !== projectColumn && index !== itemColumn && Boolean(header));
  const metadata = useMemo(() => new Map(projects.map((project) => [project.project, project])), [projects]);
  const valuesByItem = useMemo(() => {
    const values = new Map<string, Map<string, Map<string, number[]>>>();
    if (projectColumn < 0 || itemColumn < 0) return values;
    for (const row of rows) {
      const item = row[itemColumn]?.trim();
      const project = row[projectColumn]?.trim();
      if (!item || !RF_ITEMS.has(item) || !project) continue;
      const itemValues = values.get(item) ?? new Map<string, Map<string, number[]>>();
      for (const [column, band] of headers.entries()) {
        if (column === projectColumn || column === itemColumn || !band) continue;
        const value = numericValue(row[column]);
        if (value === null) continue;
        const bandValues = itemValues.get(band) ?? new Map<string, number[]>();
        bandValues.set(project, [...(bandValues.get(project) ?? []), value]);
        itemValues.set(band, bandValues);
      }
      values.set(item, itemValues);
    }
    return values;
  }, [headers, itemColumn, projectColumn, rows]);
  const options = (field: "designTeam" | "productFamily" | "launchYear") => [
    ...[...new Set(projects.map((project) => project[field]).filter(Boolean))].sort().map((value) => ({ value, label: value })),
    ...(projects.some((project) => !project[field]) ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : []),
  ];
  const candidates = useMemo(() => [...new Set([...valuesByItem.values()].flatMap((bands) => [...bands.values()].flatMap((values) => [...values.keys()])))].map((name) => metadata.get(name) ?? { project: name, designTeam: "", productFamily: "", launchYear: "", launchDate: "" }).filter((project) => {
    const search = projectQuery.trim().toLowerCase().replace(/[\s_-]+/g, "");
    if (search && !project.project.toLowerCase().replace(/[\s_-]+/g, "").includes(search)) return false;
    if (designTeams.length && !designTeams.includes(project.designTeam || UNCATEGORIZED)) return false;
    if (productFamilies.length && !productFamilies.includes(project.productFamily || UNCATEGORIZED)) return false;
    if (launchYears.length && !launchYears.includes(project.launchYear || UNCATEGORIZED)) return false;
    return true;
  }).sort((a, b) => (a.launchDate || "9999").localeCompare(b.launchDate || "9999") || a.project.localeCompare(b.project)), [designTeams, launchYears, metadata, productFamilies, projectQuery, valuesByItem]);
  const visible = candidates.filter(({ project }) => !excludedProjects.includes(project));

  function toggleFilteredProjects() {
    const names = new Set(candidates.map(({ project }) => project));
    setExcludedProjects(visible.length === candidates.length ? [...new Set([...excludedProjects, ...names])] : excludedProjects.filter((project) => !names.has(project)));
  }

  return <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5">
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE] lg:flex-row">
      <aside aria-label="Cellular/Connectivity filters" className="flex max-h-[45vh] min-h-0 w-full shrink-0 flex-col overflow-y-auto border-b border-black/[0.06] bg-white/72 p-3.5 lg:max-h-none lg:w-[250px] lg:border-b-0 lg:border-r">
        <label className="relative block shrink-0"><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" aria-label="Search projects" value={projectQuery} onChange={(event) => setProjectQuery(event.target.value)} placeholder="Search projects" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>
        <div className="mt-2 grid shrink-0 gap-1.5">
          <AppleMultiSelect classificationKind="team" values={designTeams} onChange={setDesignTeams} summaryPrefix="Design Team" ariaLabel="Filter by Design Team" options={options("designTeam")} />
          <AppleMultiSelect classificationKind="family" values={productFamilies} onChange={setProductFamilies} summaryPrefix="Product Family" ariaLabel="Filter by Product Family" options={options("productFamily")} />
          <AppleMultiSelect values={launchYears} onChange={setLaunchYears} summaryPrefix="Launch Year" ariaLabel="Filter by Launch Year" options={options("launchYear")} />
        </div>
        <button type="button" disabled={candidates.length === 0} onClick={toggleFilteredProjects} className="mt-4 h-10 shrink-0 cursor-pointer rounded-xl bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-45">{visible.length === candidates.length ? `Remove filtered (${candidates.length})` : `Select filtered (${candidates.length})`}</button>
        <div className="mt-3 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[#8A96AA]">Projects</span><span className="text-[9px] font-semibold text-[#4D6485]">{visible.length} selected</span></div>
        <div className="mt-1.5 space-y-1">{candidates.map(({ project, productFamily, launchYear }) => {
          const active = !excludedProjects.includes(project);
          return <button key={project} type="button" aria-pressed={active} onClick={() => setExcludedProjects(active ? [...excludedProjects, project] : excludedProjects.filter((name) => name !== project))} className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${active ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"}`}><span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${active ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>{active && <Check size={10} weight="bold" />}</span><span className="min-w-0"><span className="block truncate text-[10.5px] font-medium">{project}</span><span className={`mt-0.5 block truncate text-[8px] ${active ? "text-white/55" : "text-[#98A3B5]"}`}>{productFamily || "Uncategorized"}{launchYear ? ` · ${launchYear}` : ""}</span></span></button>;
        })}</div>
      </aside>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-5 [scrollbar-width:thin]">
        <div className="mb-4 flex items-baseline justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#0066FF]">RF comparison</p><h2 className="mt-1 text-[18px] font-semibold tracking-[-0.025em] text-[#25334D]">By Item</h2></div><span className="text-[11px] font-medium text-[#91A0B2]">{RF_ITEM_GROUPS.length} categories</span></div>
        <div className="grid gap-4">{RF_ITEM_GROUPS.map((group) => {
          const item = selectedItems[group.name] ?? group.items[0];
          const chosenBand = selectedBands[group.name] ?? bands[0] ?? ALL_BANDS;
          const band = chosenBand === ALL_BANDS || bands.includes(chosenBand) ? chosenBand : bands[0] ?? ALL_BANDS;
          const points = visible.flatMap(({ project, launchDate }) => (band === ALL_BANDS ? bands : [band]).flatMap((name) => {
            const values = valuesByItem.get(item)?.get(name)?.get(project) ?? [];
            return values.length ? [{ project, launchMonth: launchDate, band: name, value: values.reduce((total, value) => total + value, 0) / values.length }] : [];
          }));
          return <ItemChart key={group.name} group={group} item={item} band={band} bands={bands} points={points} onItemChange={(value) => setSelectedItems((current) => ({ ...current, [group.name]: value }))} onBandChange={(value) => setSelectedBands((current) => ({ ...current, [group.name]: value }))} />;
        })}</div>
      </div>
    </section>
  </div>;
}
