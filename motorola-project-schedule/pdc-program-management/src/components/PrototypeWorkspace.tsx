"use client";

import { useEffect, useMemo, useState } from "react";
import { CaretDown, Check, PencilSimple, SlidersHorizontal, X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  type PrototypeConfig,
  type PrototypeFilterKey,
  type PrototypeFilters,
  selectedPrototypeValue,
  yearlyPrototypeSummary,
  type PrototypeOverview,
  type PrototypeRecord,
} from "@/lib/prototype-model";

const BUSINESS_UNITS = ["BU only", "Non-BU"];
const REFRESH_OPTIONS = ["New", "Refresh"];
type PrototypePayload = PrototypeOverview & { permissions: { canEdit: boolean } };

function FilterGroup({ title, options, selected, onToggle, display }: {
  title: string;
  options: string[];
  selected: string[];
  onToggle: (value: string) => void;
  display?: (value: string) => string;
}) {
  return <fieldset className="border-0 p-0">
    <legend className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8995A8]">{title}</legend>
    <div className="space-y-1">{options.map((option) => {
      const checked = selected.includes(option);
      return <label key={option} className={`flex min-h-8 cursor-pointer items-center gap-2.5 rounded-[10px] px-2 text-[12px] font-medium transition-colors has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-[#0066FF]/20 ${checked ? "bg-[#0B1220] text-white" : "text-[#52617A] hover:bg-[#F5F7FA]"}`}>
        <input type="checkbox" checked={checked} onChange={() => onToggle(option)} className="sr-only" />
        <span aria-hidden="true" className={`grid size-[17px] shrink-0 place-items-center rounded-[5px] border transition-colors ${checked ? "border-white/30 bg-white text-[#0B1220]" : "border-[#CBD3DF] bg-white"}`}>{checked && <Check size={11} weight="bold" />}</span>
        <span className="truncate">{display ? display(option) : option === "GLOBAL" ? "Global" : option}</span>
      </label>;
    })}</div>
  </fieldset>;
}

function YearlyChart({ rows, years, businessUnits }: { rows: PrototypeRecord[]; years: number[]; businessUnits: string[] }) {
  const summary = yearlyPrototypeSummary(rows, years, businessUnits);
  const max = Math.max(1, ...summary.map((item) => item.average));
  const changes = summary.map((item) => item.yoy).filter((value): value is number => value !== null);
  const minChange = Math.min(0, ...changes);
  const maxChange = Math.max(0, ...changes);
  const changeY = (value: number) => 132 - ((value - minChange) / Math.max(1, maxChange - minChange)) * 92;
  const line = summary.reduce((state, item, index) => item.yoy === null
    ? { path: state.path, connected: false }
    : { path: `${state.path} ${state.connected ? "L" : "M"}${((index + 0.5) / summary.length) * 1000},${changeY(item.yoy)}`, connected: true },
  { path: "", connected: false }).path;
  const reducedMotion = useReducedMotion();
  return <section className="rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#0066FF]">Annual trend</p>
        <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.025em] text-[#172238]">Prototype YoY</h2>
        <p className="mt-1 text-[11px] text-[#8995A8]">Average prototypes by product year · YoY change</p>
      </div>
      <div className="flex items-center gap-3 text-[10px] font-medium text-[#61708A]"><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[#3477DA]" />Average</span><span className="flex items-center gap-1.5"><span className="h-0.5 w-3 rounded-full bg-[#D79B18]" />YoY %</span></div>
    </div>
    {summary.length === 0 ? <div className="grid h-52 place-items-center text-[12px] text-[#9AA5B5]">No data for these filters</div>
      : <div className="mt-7 overflow-x-auto pb-1">
        <div style={{ minWidth: `${summary.length * 80}px` }}>
          <div className="relative h-[166px]">
            <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${summary.length}, minmax(0, 1fr))` }}>
              {summary.map((item) => <div key={item.year} className="flex h-full items-end px-1.5">
                <motion.div initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${Math.max(22, (item.average / max) * 100)}%` }} transition={{ type: "spring", bounce: 0, duration: 0.48 }} className="flex w-full items-end justify-center rounded-t-[12px] bg-gradient-to-t from-[#276DD6] to-[#58A2F6] pb-2 text-[11px] font-semibold tabular-nums text-white shadow-[0_10px_24px_-16px_rgba(34,102,205,0.9)]">{Math.round(item.average).toLocaleString()}</motion.div>
              </div>)}
            </div>
            {changes.length > 0 && <><svg aria-hidden="true" viewBox="0 0 1000 166" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible"><path d={`M0,${changeY(0)} H1000`} fill="none" stroke="#D79B18" strokeDasharray="3 5" strokeOpacity="0.5" vectorEffect="non-scaling-stroke" /><path d={line} fill="none" stroke="#D79B18" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>{summary.map((item, index) => item.yoy === null ? null : <div key={item.year} className="pointer-events-none absolute z-20" style={{ left: `${((index + 0.5) / summary.length) * 100}%`, top: changeY(item.yoy) }}><span className="absolute left-1/2 top-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#D79B18] shadow-sm" /><span className="absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#9A6810] shadow-sm">{item.yoy > 0 ? "+" : ""}{item.yoy.toFixed(1)}%</span></div>)}</>}
          </div>
          <div className="mt-2 grid text-center" style={{ gridTemplateColumns: `repeat(${summary.length}, minmax(0, 1fr))` }}>{summary.map((item) => <span key={item.year} className="text-[11px] font-semibold text-[#34435D]">FY{String(item.year).slice(-2)}</span>)}</div>
        </div>
      </div>}
  </section>;
}

function FamilyChart({ family, rows, businessUnits }: { family: string; rows: PrototypeRecord[]; businessUnits: string[] }) {
  const reducedMotion = useReducedMotion();
  const projects = new Map<string, { project: string; launchMonth: string; value: number }>();
  for (const record of rows) {
    const previous = projects.get(record.product);
    projects.set(record.product, { project: record.product, launchMonth: record.launchMonth, value: (previous?.value ?? 0) + (selectedPrototypeValue(record, businessUnits) ?? 0) });
  }
  const values = [...projects.values()].sort((a, b) => a.launchMonth.localeCompare(b.launchMonth) || a.project.localeCompare(b.project));
  const max = Math.max(1, ...values.map((item) => item.value));
  return <motion.section layout={!reducedMotion} transition={{ type: "spring", bounce: 0, duration: 0.32 }} className="min-w-0 rounded-[22px] border border-black/[0.065] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] sm:p-6">
    <div className="flex items-start justify-between gap-3 border-b border-black/[0.055] pb-4">
      <div><p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[#8A96AA]">Product family</p><h2 className="mt-1 text-[17px] font-semibold tracking-[-0.02em] text-[#25334D]">{family}</h2></div>
      <span className="rounded-full bg-[#F2F5FA] px-2.5 py-1 text-[10px] font-semibold tabular-nums text-[#718099]">{values.length} {values.length === 1 ? "project" : "projects"}</span>
    </div>
    <div className="mt-5 flex gap-2">
      <div aria-hidden="true" className="flex h-[180px] w-11 shrink-0 flex-col justify-between text-right text-[10px] tabular-nums text-[#9AA5B5]"><span>{Math.round(max).toLocaleString()}</span><span>{Math.round(max / 2).toLocaleString()}</span><span>0</span></div>
      <div className="min-w-0 flex-1 overflow-x-auto pb-1 [scrollbar-width:thin]">
        <div style={{ minWidth: `${values.length * 86}px` }}>
          <div className="relative h-[180px] border-b border-[#DDE4ED]">
            <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[#E8EDF4]" /><div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-[#E8EDF4]" />
            <div className="relative grid h-full items-end" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>{values.map(({ project, launchMonth, value }) => <div key={project} title={`${project} · ${launchMonth} · ${value.toLocaleString()}`} className="flex h-full items-end justify-center px-2"><motion.div initial={reducedMotion ? false : { height: 0 }} animate={{ height: `${Math.max(2, (value / max) * 82)}%` }} transition={{ type: "spring", bounce: 0, duration: 0.45 }} className="relative w-full max-w-14 rounded-t-[8px] bg-gradient-to-t from-[#2E70D4] to-[#65A7F3]"><span className="absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold tabular-nums text-[#30415D]">{Math.round(value).toLocaleString()}</span></motion.div></div>)}</div>
          </div>
          <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}>{values.map(({ project, launchMonth }) => <div key={project} className="min-w-0 px-1 text-center"><span className="block text-[9px] font-medium text-[#9AA5B5]">{launchMonth}</span><span className="mt-1 block break-words text-[10px] font-medium leading-3 text-[#40506B]">{project}</span></div>)}</div>
        </div>
      </div>
    </div>
  </motion.section>;
}

export default function PrototypeWorkspace() {
  const [data, setData] = useState<PrototypePayload | null>(null);
  const [filters, setFilters] = useState<PrototypeFilters | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<PrototypeConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/prototype", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Unable to load Prototype data");
        return result as PrototypePayload;
      })
      .then((result) => { setData(result); setFilters(result.config.defaultFilters); setError(""); })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load Prototype data"); });
    return () => controller.abort();
  }, [retry]);

  const filtered = useMemo(() => data && filters ? data.records.filter((record) =>
    filters.designs.includes(record.design)
    && filters.scopes.includes(record.scope)
    && filters.refresh.includes(record.refresh)
    && filters.families.includes(record.family)
    && filters.years.includes(String(record.year))
    && selectedPrototypeValue(record, filters.businessUnits) !== null
  ) : [], [data, filters]);

  function toggle(key: PrototypeFilterKey, value: string) {
    setFilters((current) => current ? { ...current, [key]: current[key].includes(value)
      ? current[key].filter((item) => item !== value)
      : [...current[key], value] } : current);
  }

  const familyCards = data && filters ? data.families.filter((family) => filters.families.includes(family))
    .map((family) => ({ family, rows: filtered.filter((record) => record.family === family) }))
    .filter((item) => item.rows.length > 0) : [];
  const orderedCards = data ? data.config.familyOrder.map((family) => familyCards.find((item) => item.family === family)).filter((item): item is (typeof familyCards)[number] => Boolean(item)) : [];

  function toggleDefault(key: PrototypeFilterKey, value: string) {
    setDraft((current) => current ? { ...current, defaultFilters: { ...current.defaultFilters, [key]: current.defaultFilters[key].includes(value)
      ? current.defaultFilters[key].filter((item) => item !== value)
      : [...current.defaultFilters[key], value] } } : current);
  }

  function reorderFamily(family: string, direction: -1 | 1) {
    setDraft((current) => {
      if (!current) return current;
      const list = [...current.familyOrder];
      const index = list.indexOf(family);
      const next = index + direction;
      if (next < 0 || next >= list.length) return current;
      [list[index], list[next]] = [list[next], list[index]];
      return { ...current, familyOrder: list };
    });
  }

  async function saveDefaults() {
    if (!draft) return;
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch("/api/prototype", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config: draft }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to save Prototype settings");
      setData((current) => current ? { ...current, config: body.config } : current);
      setFilters(body.config.defaultFilters);
      setSettingsOpen(false);
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "Unable to save Prototype settings");
    } finally {
      setSaving(false);
    }
  }

  return <div className="workspace-page-frame">
    <section className="workspace-content-surface overflow-hidden">
      <div className="workspace-scroll-region px-5 py-6 lg:px-8">
        {error ? <div role="alert" className="rounded-xl border border-[#F1C7CA] bg-[#FFF4F4] px-4 py-3 text-[13px] text-[#A3323B]">{error}<button onClick={() => setRetry((value) => value + 1)} className="ml-3 font-semibold underline">Retry</button></div>
          : !data || !filters ? <div className="grid h-80 place-items-center text-[13px] text-[#8492A7]">Loading Prototype…</div>
            : <div className="grid items-start gap-5 lg:grid-cols-[218px_minmax(0,1fr)] lg:gap-6">
              <aside aria-label="Prototype filters" className="rounded-[22px] border border-black/[0.065] bg-white p-4 shadow-[0_12px_34px_-28px_rgba(11,18,32,0.24)] lg:sticky lg:top-0">
                <div className="flex items-center justify-between gap-2 border-b border-black/[0.055] pb-3">
                  <span className="flex items-center gap-2 text-[12px] font-semibold text-[#25334D]"><SlidersHorizontal size={15} />Filters</span>
                  <div className="flex items-center gap-1"><button type="button" onClick={() => setFilters(data.config.defaultFilters)} className="rounded-lg px-2 py-1 text-[10px] font-semibold text-[#2874DC] transition-colors hover:bg-[#EEF5FF] active:scale-[0.97]">Reset</button><button type="button" aria-label="Toggle filters" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)} className="grid size-7 place-items-center rounded-lg text-[#60708A] hover:bg-[#F2F5FA] lg:hidden"><CaretDown size={14} className={filtersOpen ? "rotate-180" : ""} /></button></div>
                </div>
                <div className={`${filtersOpen ? "mt-4" : "hidden"} space-y-5 lg:mt-4 lg:block`}>
                  <FilterGroup title="Project Mode" options={data.designs} selected={filters.designs} onToggle={(value) => toggle("designs", value)} />
                  <FilterGroup title="Scope" options={data.scopes} selected={filters.scopes} onToggle={(value) => toggle("scopes", value)} />
                  <FilterGroup title="BU" options={BUSINESS_UNITS} selected={filters.businessUnits} onToggle={(value) => toggle("businessUnits", value)} />
                  <FilterGroup title="New or Refresh" options={REFRESH_OPTIONS} selected={filters.refresh} onToggle={(value) => toggle("refresh", value)} />
                  <FilterGroup title="Product Family" options={data.families} selected={filters.families} onToggle={(value) => toggle("families", value)} />
                  <FilterGroup title="FY" options={data.years.map(String)} selected={filters.years} onToggle={(value) => toggle("years", value)} display={(value) => `FY${value.slice(-2)}`} />
                </div>
              </aside>
              <div className="min-w-0">
                <YearlyChart rows={filtered} years={data.years.filter((year) => filters.years.includes(String(year)))} businessUnits={filters.businessUnits} />
                <div className="mt-7 mb-3 flex items-baseline justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#0066FF]">Portfolio detail</p><h2 className="mt-1 text-[18px] font-semibold tracking-[-0.025em] text-[#25334D]">By product family</h2></div><span className="text-[11px] font-medium text-[#91A0B2]">{familyCards.length} families</span></div>
                {familyCards.length ? <div className="grid gap-4">{orderedCards.map(({ family, rows }) => <FamilyChart key={family} family={family} rows={rows} businessUnits={filters.businessUnits} />)}</div>
                  : <div className="grid min-h-44 place-items-center rounded-[22px] border border-dashed border-black/[0.1] text-[12px] text-[#9AA5B5]">No projects match these filters</div>}
              </div>
            </div>}
      </div>
    </section>
    {data?.permissions.canEdit && <button type="button" onClick={() => { setDraft(structuredClone(data.config)); setSaveError(""); setSettingsOpen(true); }} className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-transform hover:-translate-y-0.5 active:scale-[0.97]"><PencilSimple size={16} />Edit</button>}
    <AnimatePresence>{settingsOpen && data && draft && <motion.div className="fixed inset-0 z-50 flex justify-end bg-[#0B1220]/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" aria-label="Close Prototype settings" onClick={() => setSettingsOpen(false)} className="absolute inset-0 cursor-default" />
      <motion.aside role="dialog" aria-modal="true" aria-label="Prototype settings" initial={reducedMotion ? false : { x: 36, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={reducedMotion ? { opacity: 0 } : { x: 36, opacity: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.34 }} className="relative flex h-full w-full max-w-[520px] flex-col bg-[#FBFCFE] shadow-[-24px_0_70px_-30px_rgba(11,18,32,0.28)]">
        <header className="flex items-start justify-between border-b border-black/[0.06] bg-white px-6 py-5"><div><p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-[#0066FF]">Database · Prototype</p><h2 className="mt-1 text-[21px] font-semibold tracking-[-0.03em] text-[#0B1220]">Overview settings</h2><p className="mt-1 text-[11px] text-[#8794AA]">Saved defaults apply to everyone when this page opens.</p></div><button type="button" aria-label="Close settings" onClick={() => setSettingsOpen(false)} className="grid size-9 place-items-center rounded-full text-[#718099] hover:bg-[#F2F5FA]"><X size={18} /></button></header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 [scrollbar-width:thin]">
          <h3 className="text-[13px] font-semibold text-[#26344E]">Default filters</h3><p className="mt-1 text-[11px] leading-5 text-[#8794AA]">Visitors can change these temporarily; the saved selection returns on their next visit.</p>
          <div className="mt-4 grid gap-5 rounded-[20px] border border-black/[0.06] bg-white p-4 sm:grid-cols-2">
            <FilterGroup title="Project Mode" options={data.designs} selected={draft.defaultFilters.designs} onToggle={(value) => toggleDefault("designs", value)} />
            <FilterGroup title="Scope" options={data.scopes} selected={draft.defaultFilters.scopes} onToggle={(value) => toggleDefault("scopes", value)} />
            <FilterGroup title="BU" options={BUSINESS_UNITS} selected={draft.defaultFilters.businessUnits} onToggle={(value) => toggleDefault("businessUnits", value)} />
            <FilterGroup title="New or Refresh" options={REFRESH_OPTIONS} selected={draft.defaultFilters.refresh} onToggle={(value) => toggleDefault("refresh", value)} />
            <FilterGroup title="Product Family" options={data.families} selected={draft.defaultFilters.families} onToggle={(value) => toggleDefault("families", value)} />
            <FilterGroup title="FY" options={data.years.map(String)} selected={draft.defaultFilters.years} onToggle={(value) => toggleDefault("years", value)} display={(value) => `FY${value.slice(-2)}`} />
          </div>
          <h3 className="mt-7 text-[13px] font-semibold text-[#26344E]">Family chart order</h3><p className="mt-1 text-[11px] leading-5 text-[#8794AA]">Each family has one full-width chart. Use the arrows to set their top-to-bottom order; unchecked families remain hidden by the default filter.</p>
          <div className="mt-4 space-y-2 rounded-[18px] border border-black/[0.06] bg-white p-3">{draft.familyOrder.map((family, index, list) => <div key={family} className={`flex items-center gap-1 rounded-xl border border-black/[0.06] px-3 py-2 ${draft.defaultFilters.families.includes(family) ? "bg-[#F8FAFD]" : "bg-white opacity-55"}`}><span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[#34425B]">{family}</span><button type="button" aria-label={`Move ${family} up`} disabled={index === 0} onClick={() => reorderFamily(family, -1)} className="rounded-md px-2 py-1 text-[#60708A] hover:bg-[#E9EEF5] disabled:opacity-25">↑</button><button type="button" aria-label={`Move ${family} down`} disabled={index === list.length - 1} onClick={() => reorderFamily(family, 1)} className="rounded-md px-2 py-1 text-[#60708A] hover:bg-[#E9EEF5] disabled:opacity-25">↓</button></div>)}</div>
          {saveError && <p role="alert" className="mt-4 rounded-xl bg-[#FFF4F4] px-3 py-2 text-[11px] text-[#B4232A]">{saveError}</p>}
        </div>
        <footer className="flex justify-end gap-3 border-t border-black/[0.06] bg-white px-6 py-4"><button type="button" onClick={() => setSettingsOpen(false)} className="h-11 rounded-full px-5 text-[13px] font-semibold text-[#52617A] hover:bg-[#F2F5FA]">Cancel</button><button type="button" disabled={saving} onClick={() => void saveDefaults()} className="h-11 rounded-full bg-[#0B1220] px-6 text-[13px] font-semibold text-white shadow-[0_8px_24px_-12px_rgba(11,18,32,0.5)] hover:bg-[#202A3B] disabled:opacity-50">{saving ? "Saving…" : "Save"}</button></footer>
      </motion.aside>
    </motion.div>}</AnimatePresence>
  </div>;
}
