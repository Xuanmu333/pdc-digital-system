"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, GearSix, MagnifyingGlass, PencilSimple, Plus, Trash, X } from "@phosphor-icons/react";
import ProjectFilterSidebar from "./ProjectFilterSidebar";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import AppleSelect from "@/components/AppleSelect";
import ApplePopover from "@/components/ApplePopover";
import {
  COMPONENT_OVERVIEW_SHEETS,
  isStandardOrSpecialHeader,
  type ComponentOverviewConfig,
  type ComponentOverviewData,
  type ComponentOverviewKpiRule,
  type ComponentOverviewSheetTitle,
} from "@/lib/component-standard";

const UNCATEGORIZED = "__uncategorized__";

type OverviewProject = { project: string; designTeam: string; productFamily: string; launchYear: string; launchDate: string };
type OverviewPayload = ComponentOverviewData & { projects: OverviewProject[]; permissions: { canEdit: boolean } };
type OverviewCard = { values: string[]; projects: string[]; rowCount: number; title: string; titleValues: string[] };
type OverviewCardSlot = { key: string; cards: Map<string, OverviewCard>; displayTitle?: string };
type OverviewFilters = { designTeams: string[]; productFamilies: string[]; launchYears: string[] };

const EMPTY_OVERVIEW_FILTERS: OverviewFilters = { designTeams: [], productFamilies: [], launchYears: [] };
const DEFAULT_VALUE_COLORS = { backgroundColor: "#F0F3F8", color: "#40506B" };

function StandardValue({ value, colors }: { value: string; colors?: { backgroundColor: string; color: string } }) {
  return <span className="inline-block w-fit max-w-full rounded-md px-2 py-0.5 align-middle leading-4 [overflow-wrap:anywhere]" style={colors ?? DEFAULT_VALUE_COLORS}>{value}</span>;
}

function ValueColorControl({ label, value, background, onChange }: { label: string; value: string; background: boolean; onChange: (value: string) => void }) {
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value);
  const palette = background ? ["#F0F3F8", "#FFFFFF", "#E1EFFF", "#E4F4EA", "#FFF0DF", "#FCE5E7", "#EEE8F8", "#DDE5ED"] : ["#40506B", "#0B1220", "#225A94", "#286443", "#965719", "#9C3642", "#62438B", "#FFFFFF"];
  return <>
    <button ref={anchor} type="button" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => { setHex(value); setOpen(!open); }} className="flex items-center gap-1.5 rounded-lg px-1 py-1 text-[10px] text-[#64738A] hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0066FF]/10">
      <span className="h-6 w-7 rounded-md border border-black/[0.08] shadow-sm" style={{ backgroundColor: value }} />{background ? "Background" : "Text"}
    </button>
    <ApplePopover open={open} anchorRef={anchor} onClose={() => setOpen(false)} ariaLabel={label} width={240} estimatedHeight={190} className="p-3">
      <p className="mb-2 text-[11px] font-semibold text-[#34425B]">{background ? "Background color" : "Text color"}</p>
      <div className="grid grid-cols-4 gap-2">{palette.map((color) => <button key={color} type="button" aria-label={`Use ${color}`} aria-pressed={value.toLowerCase() === color.toLowerCase()} className="h-8 rounded-lg border border-black/[0.08] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0066FF]/15" style={{ backgroundColor: color }} onClick={() => { onChange(color); setHex(color); }}><span className="text-[10px]" style={{ color: background || color === "#FFFFFF" ? "#26344E" : "#FFFFFF" }}>{value.toLowerCase() === color.toLowerCase() ? "✓" : ""}</span></button>)}</div>
      <label className="mt-3 flex items-center gap-2 text-[10px] text-[#64738A]">HEX<input aria-label={`${label} hex`} value={hex} maxLength={7} spellCheck={false} onChange={(event) => { const next = event.target.value; setHex(next); if (/^#[0-9a-f]{6}$/i.test(next)) onChange(next); }} onBlur={() => setHex(value)} className="h-8 min-w-0 flex-1 rounded-lg border border-black/[0.08] px-2 text-[11px] outline-none focus:border-[#0066FF]/30 focus:ring-4 focus:ring-[#0066FF]/10" /></label>
    </ApplePopover>
  </>;
}

function projectMatches(project: string, query: string) {
  const needle = query.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return !needle || project.toLowerCase().replace(/[\s_-]+/g, "").includes(needle);
}

const PROJECT_HEADERS = new Set(["project", "product", "product name", "项目名称"]);

function isProjectHeader(header: string) {
  return PROJECT_HEADERS.has(header.trim().toLowerCase());
}

function projectColumn(headers: string[]) {
  return headers.findIndex(isProjectHeader);
}

function selectedOptions(values: string[]) {
  return [...new Set(values)].map((value) => ({ value, label: value }));
}

function ToggleField({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <button type="button" aria-pressed={checked} onClick={onChange} className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-[11px] font-medium transition-[background-color,color,transform] active:scale-[0.99] ${checked ? "bg-[#EAF3FF] text-[#125FC2]" : "bg-[#F7F9FC] text-[#53617A] hover:bg-[#F0F3F8]"}`}>
      <span className="min-w-0 truncate">{label}</span>
      <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${checked ? "border-[#1671E8] bg-[#1671E8] text-white" : "border-black/[0.13] bg-white"}`}>{checked && <Check size={10} weight="bold" />}</span>
    </button>
  );
}

function OverviewEditor({
  data,
  config,
  onChange,
  onClose,
}: {
  data: OverviewPayload;
  config: ComponentOverviewConfig;
  onChange: (config: ComponentOverviewConfig) => void;
  onClose: () => void;
}) {
  const [defaultQuery, setDefaultQuery] = useState("");
  const defaultDesignTeams = config.defaultFilters.designTeams;
  const defaultProductFamilies = config.defaultFilters.productFamilies;
  const defaultLaunchYears = config.defaultFilters.launchYears;
  const tables = new Map(data.tables.map((table) => [table.sheet, table]));
  const allProjectNames = data.projects.map(({ project }) => project);
  const selectedDefaultProjects = config.defaultProjects.length > 0 ? config.defaultProjects : allProjectNames;
  const defaultFilterOptions = {
    designs: [...new Set(data.projects.map((project) => project.designTeam).filter(Boolean))].sort(),
    families: [...new Set(data.projects.map((project) => project.productFamily).filter(Boolean))].sort(),
    years: [...new Set(data.projects.map((project) => project.launchYear).filter(Boolean))].sort(),
    missingDesign: data.projects.some((project) => !project.designTeam),
    missingFamily: data.projects.some((project) => !project.productFamily),
    missingYear: data.projects.some((project) => !project.launchYear),
  };
  const defaultCandidates = data.projects.filter((project) => {
    if (!projectMatches(project.project, defaultQuery)) return false;
    if (defaultDesignTeams.length > 0 && !defaultDesignTeams.includes(project.designTeam || UNCATEGORIZED)) return false;
    if (defaultProductFamilies.length > 0 && !defaultProductFamilies.includes(project.productFamily || UNCATEGORIZED)) return false;
    if (defaultLaunchYears.length > 0 && !defaultLaunchYears.includes(project.launchYear || UNCATEGORIZED)) return false;
    return true;
  });
  const allDefaultCandidatesSelected = defaultCandidates.length > 0 && defaultCandidates.every(({ project }) => selectedDefaultProjects.includes(project));
  const selectedDefaultCandidateCount = defaultCandidates.filter(({ project }) => selectedDefaultProjects.includes(project)).length;

  function updateDefaultFilters(patch: Partial<OverviewFilters>) {
    onChange({ ...config, defaultFilters: { ...config.defaultFilters, ...patch } });
  }

  function updateDefaultProjects(projects: string[]) {
    const uniqueProjects = [...new Set(projects)].filter((project) => allProjectNames.includes(project));
    onChange({ ...config, defaultProjects: uniqueProjects.length === allProjectNames.length ? [] : uniqueProjects });
  }

  function toggleDefaultFiltered() {
    const names = defaultCandidates.map(({ project }) => project);
    if (allDefaultCandidatesSelected) {
      const filtered = new Set(names);
      updateDefaultProjects(selectedDefaultProjects.filter((project) => !filtered.has(project)));
    } else {
      updateDefaultProjects([...selectedDefaultProjects, ...names]);
    }
  }

  function updateRule(index: number, patch: Partial<ComponentOverviewKpiRule>) {
    onChange({ ...config, kpiRules: config.kpiRules.map((rule, ruleIndex) => ruleIndex === index ? { ...rule, ...patch } : rule) });
  }

  return (
      <motion.aside
        initial={{ opacity: 0, x: 24, scale: 0.985 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={{ opacity: 0, x: 24, scale: 0.985 }}
        transition={{ type: "spring", bounce: 0, duration: 0.34 }}
        className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(600px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl"
      >
        <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
          <div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Component standard</p><h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Overview settings</h2></div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <div className="mb-3"><h3 className="text-[13px] font-semibold text-[#26344E]">Default projects</h3><p className="mt-1 text-[10.5px] leading-4 text-[#8794AA]">Choose which projects are selected when Component Standard Overview opens.</p></div>
            <label className="relative block"><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" value={defaultQuery} onChange={(event) => setDefaultQuery(event.target.value)} placeholder="Search projects" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>
            <div className="mt-2 grid gap-1.5">
              <AppleMultiSelect classificationKind="team" values={defaultDesignTeams} onChange={(values) => updateDefaultFilters({ designTeams: values })} summaryPrefix="Design Team" ariaLabel="Filter default projects by Design Team" options={[...selectedOptions(defaultFilterOptions.designs), ...(defaultFilterOptions.missingDesign ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : [])]} />
              <AppleMultiSelect classificationKind="family" values={defaultProductFamilies} onChange={(values) => updateDefaultFilters({ productFamilies: values })} summaryPrefix="Product Family" ariaLabel="Filter default projects by Product Family" options={[...selectedOptions(defaultFilterOptions.families), ...(defaultFilterOptions.missingFamily ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : [])]} />
              <AppleMultiSelect values={defaultLaunchYears} onChange={(values) => updateDefaultFilters({ launchYears: values })} summaryPrefix="Launch Year" ariaLabel="Filter default projects by Launch Year" options={[...selectedOptions(defaultFilterOptions.years), ...(defaultFilterOptions.missingYear ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : [])]} />
            </div>
            <button type="button" disabled={defaultCandidates.length === 0} onClick={toggleDefaultFiltered} className="mt-2.5 h-10 w-full cursor-pointer rounded-xl bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-45">{allDefaultCandidatesSelected ? `Remove filtered (${defaultCandidates.length})` : `Select filtered (${defaultCandidates.length})`}</button>
            <div className="mt-3 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[#8A96AA]">Projects</span><span className="text-[9px] font-semibold text-[#4D6485]">{selectedDefaultCandidateCount} selected</span></div>
            <div className="mt-1.5 max-h-56 space-y-1 overflow-y-auto rounded-2xl border border-black/[0.055] bg-[#F8FAFD] p-1.5 pr-1 [scrollbar-width:thin]">
              {defaultCandidates.map(({ project, productFamily, launchYear }) => {
                const active = selectedDefaultProjects.includes(project);
                return <button key={project} type="button" aria-pressed={active} onClick={() => updateDefaultProjects(active ? selectedDefaultProjects.filter((item) => item !== project) : [...selectedDefaultProjects, project])} className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${active ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"}`}><span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${active ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>{active && <Check size={10} weight="bold" />}</span><span className="min-w-0"><span className="block truncate text-[10.5px] font-medium">{project}</span><span className={`mt-0.5 block truncate text-[8px] ${active ? "text-white/55" : "text-[#98A3B5]"}`}>{productFamily || "Uncategorized"}{launchYear ? ` · ${launchYear}` : ""}</span></span></button>;
              })}
            </div>
          </section>

          <section className="border-t border-black/[0.06] pt-5">
            <div className="mb-3"><h3 className="text-[13px] font-semibold text-[#26344E]">Aggregate cards by</h3><p className="mt-1 text-[10.5px] leading-4 text-[#8794AA]">Rows with the same values in the selected columns become one card. Select Project when projects must remain separate.</p></div>
            <div className="space-y-2.5">
              {COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
                const fields = [...new Set(tables.get(title)?.headers.filter(Boolean) ?? [])];
                const selected = fields.filter((field) => config.cardFields[title]?.includes(field));
                const standardColumn = tables.get(title)?.headers.findIndex(isStandardOrSpecialHeader) ?? -1;
                const standardValues = standardColumn < 0 ? [] : [...new Set(tables.get(title)?.rows.map((row) => row[standardColumn]?.trim()).filter(Boolean) ?? [])].sort();
                return <details key={title} className="group rounded-2xl border border-black/[0.065] bg-white p-3 shadow-[0_8px_24px_-24px_rgba(11,18,32,0.5)]">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[12px] font-semibold text-[#34425B]"><span>{title}</span><span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 text-[9px] text-[#1967CB]">{selected.length} selected</span></summary>
                  <div className="mt-3"><p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.11em] text-[#8A96AA]">Card title</p><AppleSelect value={config.cardTitleFields[title] ?? ""} onChange={(value) => onChange({ ...config, cardTitleFields: { ...config.cardTitleFields, [title]: value } })} ariaLabel={`${title} card title`} options={[{ value: "", label: `Default · ${title} Spec 1` }, ...selectedOptions(fields)]} /></div>
                  <div className="mt-3 grid gap-1.5 sm:grid-cols-2">{fields.map((field) => <ToggleField key={field} label={field} checked={selected.includes(field)} onChange={() => onChange({ ...config, cardFields: { ...config.cardFields, [title]: selected.includes(field) ? selected.filter((item) => item !== field) : [...selected, field] } })} />)}</div>
                  {standardColumn >= 0 && <section className="mt-4 border-t border-black/[0.06] pt-3" aria-label={`${title} Standard or Special colors`}>
                    <h4 className="text-[11px] font-semibold text-[#34425B]">Standard or Special · Value colors</h4>
                    <p className="mt-1 text-[10px] leading-4 text-[#8794AA]">Set the label background and text color for each value.</p>
                    <div className="mt-2 space-y-2">{standardValues.map((value) => {
                      const colors = config.standardValueColors?.[title]?.[value] ?? DEFAULT_VALUE_COLORS;
                      return <div key={value} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F8FAFD] p-2.5">
                        <span className="min-w-0 max-w-full text-[11px] font-semibold"><StandardValue value={value} colors={colors} /></span>
                        <div className="flex gap-3">{([["backgroundColor", "Background"], ["color", "Text"]] as const).map(([property, label]) => <ValueColorControl key={property} label={`${title} ${value} ${label.toLowerCase()} color`} value={colors[property]} background={property === "backgroundColor"} onChange={(color) => onChange({ ...config, standardValueColors: { ...config.standardValueColors, [title]: { ...config.standardValueColors?.[title], [value]: { ...colors, [property]: color } } } })} />)}</div>
                      </div>;
                    })}</div>
                    {standardValues.length === 0 && <p className="mt-2 text-[10px] text-[#8794AA]">No values in this column yet.</p>}
                  </section>}
                </details>;
              })}
            </div>
          </section>

          <section className="border-t border-black/[0.06] pt-5">
            <div className="mb-3 flex items-start justify-between gap-4">
              <div><h3 className="text-[13px] font-semibold text-[#26344E]">Standard KPI rules</h3><p className="mt-1 text-[10.5px] leading-4 text-[#8794AA]">Matching records across all rules ÷ all records evaluated by those rules.</p></div>
              <button type="button" onClick={() => onChange({ ...config, kpiRules: [...config.kpiRules, { sheet: "Display", column: "", value: "" }] })} className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.97]"><Plus size={12} weight="bold" />Rule</button>
            </div>
            <div className="space-y-2.5">
              {config.kpiRules.map((rule, index) => {
                const table = tables.get(rule.sheet);
                const columns = [...new Set(table?.headers.filter((header) => header && !isProjectHeader(header)) ?? [])];
                const columnIndex = table?.headers.indexOf(rule.column) ?? -1;
                const values = columnIndex < 0 ? [] : [...new Set(table?.rows.map((row) => row[columnIndex]?.trim()).filter(Boolean) ?? [])].sort();
                return <div key={`${index}:${rule.sheet}:${rule.column}`} className="rounded-2xl border border-black/[0.065] bg-[#F8FAFD] p-3">
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
                    <AppleSelect value={rule.sheet} onChange={(value) => updateRule(index, { sheet: value as ComponentOverviewSheetTitle, column: "", value: "" })} ariaLabel={`KPI rule ${index + 1} component`} options={COMPONENT_OVERVIEW_SHEETS.map(({ title }) => ({ value: title, label: title }))} />
                    <AppleSelect value={rule.column} onChange={(value) => updateRule(index, { column: value, value: "" })} ariaLabel={`KPI rule ${index + 1} column`} options={[{ value: "", label: "Select column" }, ...selectedOptions(columns)]} wrapOptions />
                    <AppleSelect value={rule.value} onChange={(value) => updateRule(index, { value })} ariaLabel={`KPI rule ${index + 1} target value`} options={[{ value: "", label: "Select value" }, ...selectedOptions(values)]} />
                  </div>
                  <button type="button" onClick={() => onChange({ ...config, kpiRules: config.kpiRules.filter((_, ruleIndex) => ruleIndex !== index) })} className="mt-2 flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-[9.5px] font-semibold text-[#A3464C] transition-colors hover:bg-[#FFF0F1]"><Trash size={11} />Remove rule</button>
                </div>;
              })}
              {config.kpiRules.length === 0 && <div className="rounded-2xl border border-dashed border-black/[0.1] px-4 py-8 text-center text-[11px] text-[#8A96AA]">No KPI rules configured</div>}
            </div>
          </section>
        </div>
      </motion.aside>
  );
}

export default function ComponentStandardOverview() {
  const [payload, setPayload] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [designTeams, setDesignTeams] = useState<string[]>([]);
  const [productFamilies, setProductFamilies] = useState<string[]>([]);
  const [launchYears, setLaunchYears] = useState<string[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [configDraft, setConfigDraft] = useState<ComponentOverviewConfig>({ cardFields: {}, cardTitleFields: {}, defaultFilters: EMPTY_OVERVIEW_FILTERS, defaultProjects: [], kpiRules: [] });
  const initializedSelection = useRef(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/component-overview", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to load Component Overview");
      setPayload(body);
      setConfigDraft(body.config);
      if (!initializedSelection.current) {
        const defaultFilters = body.config.defaultFilters ?? EMPTY_OVERVIEW_FILTERS;
        setDesignTeams(defaultFilters.designTeams);
        setProductFamilies(defaultFilters.productFamilies);
        setLaunchYears(defaultFilters.launchYears);
        const configuredProjects = new Set<string>(body.config.defaultProjects ?? []);
        setSelectedProjects(configuredProjects.size > 0 ? body.projects.filter((project: OverviewProject) => configuredProjects.has(project.project)).map((project: OverviewProject) => project.project) : body.projects.map((project: OverviewProject) => project.project));
        initializedSelection.current = true;
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load Component Overview");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const projectMap = useMemo(() => new Map(payload?.projects.map((project) => [project.project, project]) ?? []), [payload]);
  const filterOptions = useMemo(() => {
    const projects = payload?.projects ?? [];
    return {
      designs: [...new Set(projects.map((project) => project.designTeam).filter(Boolean))].sort(),
      families: [...new Set(projects.map((project) => project.productFamily).filter(Boolean))].sort(),
      years: [...new Set(projects.map((project) => project.launchYear).filter(Boolean))].sort(),
      missingDesign: projects.some((project) => !project.designTeam),
      missingFamily: projects.some((project) => !project.productFamily),
      missingYear: projects.some((project) => !project.launchYear),
    };
  }, [payload]);
  const candidates = useMemo(() => (payload?.projects ?? []).filter((project) => {
    if (!projectMatches(project.project, query)) return false;
    if (designTeams.length > 0 && !designTeams.includes(project.designTeam || UNCATEGORIZED)) return false;
    if (productFamilies.length > 0 && !productFamilies.includes(project.productFamily || UNCATEGORIZED)) return false;
    if (launchYears.length > 0 && !launchYears.includes(project.launchYear || UNCATEGORIZED)) return false;
    return true;
  }), [designTeams, launchYears, payload, productFamilies, query]);
  const allVisibleSelected = candidates.length > 0 && candidates.every(({ project }) => selectedProjects.includes(project));
  const visibleProjects = useMemo(() => {
    const selected = new Set(selectedProjects);
    const candidatesSet = new Set(candidates.map(({ project }) => project));
    return (payload?.projects ?? []).filter(({ project }) => selected.has(project) && candidatesSet.has(project)).map(({ project }) => project);
  }, [candidates, payload, selectedProjects]);
  const tables = useMemo(() => new Map(payload?.tables.map((table) => [table.sheet, table]) ?? []), [payload]);
  const records = useMemo(() => new Map(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
    const table = tables.get(title);
    const index = projectColumn(table?.headers ?? []);
    const byProject = new Map<string, string[][]>();
    if (table && index >= 0) for (const row of table.rows) {
      const project = row[index]?.trim();
      if (!project) continue;
      byProject.set(project, [...(byProject.get(project) ?? []), row]);
    }
    return [title, byProject];
  })), [tables]);
  const activeConfig = useMemo<ComponentOverviewConfig>(() => editing ? configDraft : payload?.config ?? { cardFields: {}, cardTitleFields: {}, defaultFilters: EMPTY_OVERVIEW_FILTERS, defaultProjects: [], kpiRules: [] }, [configDraft, editing, payload]);
  const groupedCards = useMemo(() => {
    const selected = new Set(visibleProjects);
    return new Map(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
      const table = tables.get(title);
      const fields = activeConfig.cardFields[title] ?? [];
      const fieldIndexes = fields.map((field) => table?.headers.indexOf(field) ?? -1);
      const titleField = activeConfig.cardTitleFields[title] ?? "";
      const titleIndex = titleField ? table?.headers.indexOf(titleField) ?? -1 : -1;
      const projectIndex = projectColumn(table?.headers ?? []);
      const cardsByProject = new Map<string, OverviewCard[]>();
      if (!table || projectIndex < 0 || fields.length === 0 || fieldIndexes.some((index) => index < 0)) return [title, cardsByProject] as const;
      const groups = new Map<string, { values: string[]; projects: Set<string>; rowsByProject: Map<string, number>; titlesByProject: Map<string, Set<string>> }>();
      for (const row of table.rows) {
        const project = row[projectIndex]?.trim();
        if (!project || !selected.has(project)) continue;
        const values = fieldIndexes.map((index) => row[index]?.trim() || "Unspecified");
        const key = JSON.stringify(values);
        const group = groups.get(key) ?? { values, projects: new Set<string>(), rowsByProject: new Map<string, number>(), titlesByProject: new Map<string, Set<string>>() };
        group.projects.add(project);
        group.rowsByProject.set(project, (group.rowsByProject.get(project) ?? 0) + 1);
        const titleValue = titleIndex >= 0 ? row[titleIndex]?.trim() : "";
        if (titleValue) {
          const titles = group.titlesByProject.get(project) ?? new Set<string>();
          titles.add(titleValue);
          group.titlesByProject.set(project, titles);
        }
        groups.set(key, group);
      }
      for (const group of groups.values()) {
        const projects = [...group.projects].sort();
        for (const project of projects) {
          cardsByProject.set(project, [...(cardsByProject.get(project) ?? []), {
            values: group.values,
            projects,
            rowCount: group.rowsByProject.get(project) ?? 0,
            title: [...(group.titlesByProject.get(project) ?? [])].join(" · "),
            titleValues: [...(group.titlesByProject.get(project) ?? [])],
          }]);
        }
      }
      return [title, cardsByProject] as const;
    }));
  }, [activeConfig, tables, visibleProjects]);
  const alignedCardSlots = useMemo(() => new Map(COMPONENT_OVERVIEW_SHEETS.map(({ title }) => {
    const cardsByProject = groupedCards.get(title) ?? new Map<string, OverviewCard[]>();
    const useSelectedTitle = Boolean(activeConfig.cardTitleFields[title]);
    const slots: OverviewCardSlot[] = [];
    if (!useSelectedTitle) {
      const count = Math.max(0, ...visibleProjects.map((project) => cardsByProject.get(project)?.length ?? 0));
      for (let index = 0; index < count; index += 1) {
        const cards = new Map<string, OverviewCard>();
        for (const project of visibleProjects) {
          const card = cardsByProject.get(project)?.[index];
          if (card) cards.set(project, card);
        }
        slots.push({ key: `default:${index}`, cards });
      }
      return [title, slots] as const;
    }

    const slotByKey = new Map<string, OverviewCardSlot>();
    for (const project of visibleProjects) {
      const occurrences = new Map<string, number>();
      for (const [index, card] of (cardsByProject.get(project) ?? []).entries()) {
        const displayTitle = card.title || `${title} Spec ${index + 1}`;
        const occurrence = occurrences.get(displayTitle) ?? 0;
        occurrences.set(displayTitle, occurrence + 1);
        const key = `${displayTitle}:${occurrence}`;
        const slot = slotByKey.get(key) ?? { key, cards: new Map<string, OverviewCard>(), displayTitle };
        slot.cards.set(project, card);
        if (!slotByKey.has(key)) {
          slotByKey.set(key, slot);
          slots.push(slot);
        }
      }
    }
    const titleCounts = new Map<string, number>();
    for (const slot of slots) {
      const baseTitle = slot.displayTitle ?? "";
      titleCounts.set(baseTitle, (titleCounts.get(baseTitle) ?? 0) + 1);
    }
    const titleOccurrences = new Map<string, number>();
    for (const slot of slots) {
      const baseTitle = slot.displayTitle ?? "";
      if ((titleCounts.get(baseTitle) ?? 0) < 2) continue;
      const occurrence = (titleOccurrences.get(baseTitle) ?? 0) + 1;
      titleOccurrences.set(baseTitle, occurrence);
      slot.displayTitle = `${baseTitle} Spec ${occurrence}`;
    }
    return [title, slots] as const;
  })), [activeConfig.cardTitleFields, groupedCards, visibleProjects]);

  function toggleFiltered() {
    const names = candidates.map(({ project }) => project);
    if (allVisibleSelected) {
      const visible = new Set(names);
      setSelectedProjects((current) => current.filter((project) => !visible.has(project)));
    } else {
      setSelectedProjects((current) => [...new Set([...current, ...names])]);
    }
  }

  function kpi(project: string) {
    const rules = activeConfig.kpiRules.filter((rule) => rule.column && rule.value);
    if (rules.length === 0) return null;
    let matchedRecords = 0;
    let totalRecords = 0;
    for (const rule of rules) {
      const table = tables.get(rule.sheet);
      const column = table?.headers.indexOf(rule.column) ?? -1;
      if (column < 0) continue;
      const projectRecords = records.get(rule.sheet)?.get(project) ?? [];
      const target = rule.value.trim().toLowerCase();
      totalRecords += projectRecords.length;
      matchedRecords += projectRecords.filter((row) => row[column]?.trim().toLowerCase() === target).length;
    }
    return totalRecords === 0 ? null : Math.round((matchedRecords / totalRecords) * 100);
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/component-overview", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config: configDraft, revision: payload?.revision }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Save failed");
      const configuredProjects = new Set(configDraft.defaultProjects);
      const currentProjects = payload?.projects ?? [];
      setPayload((current) => current ? { ...current, config: configDraft, revision: body.revision ?? current.revision } : current);
      setDesignTeams(configDraft.defaultFilters.designTeams);
      setProductFamilies(configDraft.defaultFilters.productFamilies);
      setLaunchYears(configDraft.defaultFilters.launchYears);
      setSelectedProjects(configuredProjects.size > 0 ? currentProjects.filter(({ project }) => configuredProjects.has(project)).map(({ project }) => project) : currentProjects.map(({ project }) => project));
      setEditing(false);
      setSettingsOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="grid h-full min-h-[420px] place-items-center text-[13px] text-[#929CAF]">Loading Component Overview…</div>;
  if (!payload) return <div className="grid h-full min-h-[420px] place-items-center px-8 text-center text-[13px] text-[#B4232A]">{error || "Component Overview is unavailable"}</div>;

  return (
    <section aria-label="Component Standard Overview" className="flex h-full min-h-[520px] flex-col sm:flex-row overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE]">
      <ProjectFilterSidebar query={query} setQuery={setQuery} candidates={candidates.map(p=>({...p,id:p.project}))} count={visibleProjects.length}
        allVisibleSelected={allVisibleSelected} toggleFiltered={toggleFiltered} isSelected={id=>selectedProjects.includes(id)}
        toggle={id=>setSelectedProjects(current=>current.includes(id)?current.filter(p=>p!==id):[...current,id])}
        facets={[
          {label:"Design Team",values:designTeams,change:setDesignTeams,options:[...selectedOptions(filterOptions.designs),...(filterOptions.missingDesign?[{value:UNCATEGORIZED,label:"Uncategorized"}]:[])]},
          {label:"Product Family",values:productFamilies,change:setProductFamilies,options:[...selectedOptions(filterOptions.families),...(filterOptions.missingFamily?[{value:UNCATEGORIZED,label:"Uncategorized"}]:[])]},
          {label:"Launch Year",values:launchYears,change:setLaunchYears,options:[...selectedOptions(filterOptions.years),...(filterOptions.missingYear?[{value:UNCATEGORIZED,label:"Uncategorized"}]:[])]},
        ]}/>

      <div className="relative min-w-0 flex-1 overflow-auto overscroll-contain [scrollbar-color:#AAB4C3_transparent] [scrollbar-width:thin]">
        {error && <div className="sticky left-0 top-0 z-50 border-b border-[#E5484D]/15 bg-[#FFF4F4] px-4 py-2 text-[11px] text-[#B4232A]">{error}</div>}
        {visibleProjects.length === 0 ? <div className="grid h-full min-h-[420px] place-items-center px-8 text-center"><div><p className="text-[13px] font-semibold text-[#34425B]">No projects selected</p><p className="mt-1 text-[10.5px] text-[#8794AA]">Select projects from the panel to build the standards matrix.</p></div></div> : <table className="min-w-max border-separate border-spacing-0 text-left align-top">
          <thead className="sticky top-0 z-30"><tr><th className="sticky left-0 z-40 h-14 w-[150px] min-w-[150px] border-b border-r border-black/[0.065] bg-[#F6F8FC]/95 px-4 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7A88A0] backdrop-blur-xl">Standard</th>{visibleProjects.map((project) => <th key={project} className="h-14 w-[230px] min-w-[230px] border-b border-r border-black/[0.055] bg-white/94 px-3 text-center backdrop-blur-xl"><span className="block truncate text-[11px] font-semibold text-[#26344E]">{project}</span><span className="mt-0.5 block truncate text-[8.5px] font-medium text-[#8A96AA]">{projectMap.get(project)?.designTeam || "Uncategorized"} · {projectMap.get(project)?.launchYear || "—"}</span></th>)}</tr></thead>
          <tbody>
            <tr><th className="sticky left-0 z-20 h-[116px] border-b border-r border-black/[0.055] bg-[#F8FAFD]/96 px-4 text-[11px] font-semibold text-[#26344E] backdrop-blur-xl">Standard KPI</th>{visibleProjects.map((project) => { const value = kpi(project); return <td key={project} className="h-[116px] border-b border-r border-black/[0.045] bg-[#FBFCFE] p-3"><div className="flex h-full items-center justify-center rounded-2xl border border-[#0066FF]/10 bg-white shadow-[0_10px_26px_-24px_rgba(0,102,255,0.65)]"><p className="text-[25px] font-semibold tracking-[-0.035em] text-[#1262C7]">{value === null ? "—" : `${value}%`}</p></div></td>; })}</tr>
            {COMPONENT_OVERVIEW_SHEETS.flatMap(({ title }) => {
              const fields = activeConfig.cardFields[title] ?? [];
              const projectSelected = fields.some(isProjectHeader);
              const slots = alignedCardSlots.get(title) ?? [];
              const rows = fields.length === 0 || slots.length === 0 ? [{ key: "empty", cards: new Map<string, OverviewCard>() }] : slots;
              return rows.map((slot, slotIndex) => <tr key={`${title}:${slot.key}`}>
                {slotIndex === 0 && <th rowSpan={rows.length} className="sticky left-0 z-20 min-h-[132px] border-b border-r border-black/[0.055] bg-[#F8FAFD]/96 px-4 py-4 align-top text-[11px] font-semibold text-[#26344E] backdrop-blur-xl">{title}</th>}
                {visibleProjects.map((project) => {
                  const card = slot.cards.get(project);
                  const projectHasCards = (groupedCards.get(title)?.get(project)?.length ?? 0) > 0;
                  const cardTitle = slot.displayTitle || card?.title || `${title} Spec ${slotIndex + 1}`;
                  return <td key={project} className="w-[230px] max-w-[230px] border-b border-r border-black/[0.045] bg-[#FBFCFE] p-2.5 align-top">
                    {fields.length === 0 ? <div className="grid min-h-[88px] place-items-center rounded-xl border border-dashed border-black/[0.08] px-3 text-center text-[9.5px] text-[#9AA5B6]">Configure card fields</div> : card ? <motion.article layout transition={{ type: "spring", bounce: 0, duration: 0.32 }} className="rounded-xl border border-black/[0.065] bg-white px-3 py-2.5 shadow-[0_10px_24px_-24px_rgba(11,18,32,0.55)]"><div className="flex min-h-4 items-center gap-2"><div className="min-w-0 flex-1 text-[9.5px] font-semibold leading-4 text-[#26344E]">{isStandardOrSpecialHeader(activeConfig.cardTitleFields[title] ?? "") ? <span className="flex flex-wrap gap-1">{(card.titleValues.length ? card.titleValues : [cardTitle]).map((value) => <StandardValue key={value} value={value} colors={activeConfig.standardValueColors?.[title]?.[value]} />)}</span> : <p className="truncate whitespace-nowrap">{cardTitle}</p>}</div>{card.rowCount > 1 && <span className="shrink-0 text-[7.5px] font-medium tabular-nums text-[#9AA5B6]">{card.rowCount} rows</span>}</div><dl className="mt-2 space-y-1.5">{fields.map((field, fieldIndex) => <div key={`${field}:${fieldIndex}`} className="flex items-start justify-between gap-2"><dt className="shrink-0 text-[8px] font-medium text-[#98A3B5]">{field}</dt><dd className="min-w-0 break-words text-right text-[8.5px] font-semibold text-[#40506B]">{isStandardOrSpecialHeader(field) ? <StandardValue value={card.values[fieldIndex]} colors={activeConfig.standardValueColors?.[title]?.[card.values[fieldIndex]]} /> : card.values[fieldIndex]}</dd></div>)}</dl>{!projectSelected && <div className="mt-2.5 border-t border-black/[0.055] pt-2"><p className="text-[7.5px] font-semibold uppercase tracking-[0.09em] text-[#98A3B5]">Same configuration · {card.projects.length}</p><p className="mt-1 break-words text-[8px] leading-3.5 text-[#53617A]">{card.projects.join(" · ")}</p></div>}</motion.article> : !projectHasCards && slotIndex === 0 ? <div className="grid min-h-[88px] place-items-center rounded-xl border border-dashed border-black/[0.08] text-[10px] text-[#A0A9B8]">No data</div> : null}
                  </td>;
                })}
              </tr>);
            })}
          </tbody>
        </table>}
      </div>

      {payload.permissions.canEdit && <div className="workspace-floating-actions flex items-center gap-2">
        {editing && <>
          <motion.button type="button" onClick={() => setSettingsOpen(true)} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><GearSix size={16} />Settings</motion.button>
          <motion.button type="button" disabled={saving} onClick={() => { setConfigDraft(payload.config); setEditing(false); setSettingsOpen(false); }} className="h-12 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-50">Cancel</motion.button>
        </>}
        <motion.button type="button" disabled={saving} onClick={() => { if (editing) void save(); else { setConfigDraft(payload.config); setEditing(true); setSettingsOpen(true); } }} className={`flex h-12 items-center gap-2 rounded-full px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-60 ${editing ? "bg-[#0B1220] hover:bg-[#1F2937]" : "bg-[#2563EB] hover:bg-[#1d4ed8]"}`}>
          {editing ? <Check size={15} weight="bold" /> : <PencilSimple size={15} weight="bold" />}
          {saving ? "Saving…" : editing ? "Save" : "Edit"}
        </motion.button>
      </div>}
      <AnimatePresence>{editing && settingsOpen && <OverviewEditor data={payload} config={configDraft} onChange={setConfigDraft} onClose={() => setSettingsOpen(false)} />}</AnimatePresence>
    </section>
  );
}
