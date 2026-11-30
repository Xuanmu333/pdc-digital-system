"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, ChartLineUp, Check, DotsSixVertical, GearSix, MagnifyingGlass, PencilSimple, Plus, Table as TableIcon, Trash, X } from "@phosphor-icons/react";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import AntBasicCharts from "@/components/AntBasicCharts";
import AntWwanCharts from "@/components/AntWwanCharts";
import AntWirelessCharts from "@/components/AntWirelessCharts";
import AntPremiumCharts from "@/components/AntPremiumCharts";
import ChargingOverview from "./ChargingOverview";
import ThermalMdu30Overview from "./ThermalMdu30Overview";
import ThermalMdu30Editor from "./ThermalMdu30Editor";
import { editableThermalField, type ThermalScenario } from "@/lib/thermal-mdu30";
import AntNfcInput, { AntNfcRules } from "@/components/AntNfcInput";
import AudioCharts from "@/components/AudioCharts";
import MeBorderCharts from "@/components/MeBorderCharts";
import MeEnergyToVolumeCharts from "@/components/MeEnergyToVolumeCharts";
import MeScreenToBodyCharts from "@/components/MeScreenToBodyCharts";
import RfConnectivityCharts from "@/components/RfConnectivityCharts";
import RfDataAddPanel from "@/components/RfDataAddPanel";
import { ANT_FUNCTION_SECTIONS, FUNCTION_DATA_DEFAULT_HEADERS, functionProjectColumn, isBbCharging, isAudioNumericColumn, type FunctionDataSource } from "@/lib/function-data";
import { RF_ITEM_SUGGESTIONS, isRfNumericColumn, isRfNumericDraft, isRfNumericValue } from "@/lib/rf-data-items";
import { changeNfcCell, nfcChangesError, nfcColumns, nfcFields, nfcNumericField, nfcRowError } from "@/lib/ant-nfc";

export interface FunctionCategory {
  id: string;
  label: string;
  sheetTitle?: string;
  sourceUnavailable?: boolean;
}

interface FunctionDataWorkspaceProps {
  moduleLabel: string;
  categories: FunctionCategory[];
  dataSource?: FunctionDataSource;
}

type WorkspaceView = "charts" | "details";
type AudioSubtab = "music" | "speech" | "haptic";
type MeSubtab = "screen" | "energy" | "border";
type ColumnDraft = { id: string; source: number | null; header: string };
type FunctionPayload = {
  sheet: string;
  headers: string[];
  rows: string[][];
  hasHeaderRow?: boolean;
  projects?: RffeProject[];
  templates?: ThermalScenario[];
  thermalProjects?: string[];
  permissions: { canEdit: boolean };
};
type RffeProject = { project: string; designTeam: string; productFamily: string; launchYear: string; launchDate: string };

const UNCATEGORIZED = "__uncategorized__";

const STRUCTURED_SOURCES = new Set<FunctionDataSource>(["me", "rf", "bb", "audio"]);
const AUDIO_SUBTABS: { id: AudioSubtab; label: string }[] = [
  { id: "music", label: "Music" },
  { id: "speech", label: "Speech" },
  { id: "haptic", label: "Haptic" },
];
const ME_SUBTABS: { id: MeSubtab; label: string; header: string }[] = [
  { id: "screen", label: "Screen-to-body ratio", header: "screentobody" },
  { id: "energy", label: "Energy-to-vlolume ratio", header: "energytovolume" },
  { id: "border", label: "Border size", header: "bordersize" },
];
const EMPTY_ROWS: string[][] = [];

function columnDrafts(headers: string[]): ColumnDraft[] {
  return headers.map((header, source) => ({ id: `source-${source}`, source, header }));
}

function fuzzyProjectMatch(project: string, query: string): boolean {
  const normalizedProject = project.toLowerCase();
  const normalizedQuery = query.trim().toLowerCase();
  if (!normalizedQuery || normalizedProject.includes(normalizedQuery)) return true;
  let queryIndex = 0;
  for (const character of normalizedProject) {
    if (character === normalizedQuery[queryIndex]) queryIndex += 1;
    if (queryIndex === normalizedQuery.length) return true;
  }
  return false;
}

function emptyPayload(sheet: string): FunctionPayload {
  return { sheet, headers: [...FUNCTION_DATA_DEFAULT_HEADERS], rows: [], permissions: { canEdit: true } };
}

function parseNumber(value: string): number | null {
  const cleaned = value.trim().replaceAll(",", "").replace(/%$/, "");
  if (!cleaned || !/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function AddDataPanel({ category, source, categoryId, headers, onAdd, onClose }: {
  category: string;
  source?: FunctionDataSource;
  categoryId: string;
  headers: string[];
  onAdd: (row: string[]) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => headers.map(() => ""));
  const [projects, setProjects] = useState<string[] | null>(null);
  const [projectError, setProjectError] = useState("");
  const [numericError, setNumericError] = useState("");
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const projectColumn = headers.findIndex((header) => header.trim().toLowerCase() === "project");
  const itemColumn = source === "rf" && categoryId === "data" ? headers.findIndex((header) => ["item", "items"].includes(header.trim().toLowerCase())) : -1;
  const projectQuery = projectColumn >= 0 ? values[projectColumn] ?? "" : "";
  const itemQuery = itemColumn >= 0 ? values[itemColumn] ?? "" : "";
  const filteredProjects = useMemo(() => projects?.filter((project) => fuzzyProjectMatch(project, projectQuery)).slice(0, 80) ?? [], [projectQuery, projects]);
  const suggestedItems = RF_ITEM_SUGGESTIONS.filter((item) => item.toLowerCase().includes(itemQuery.trim().toLowerCase()));
  const projectIsValid = projectColumn < 0 || Boolean(projects?.includes(projectQuery));
  const numericIsValid = headers.every((header, column) => source !== "audio" || !isAudioNumericColumn(categoryId, header) || isRfNumericValue(values[column] ?? ""));
  const nfc = source === "ant" ? nfcColumns(headers) : { size: -1, shape: -1 };
  const nfcError = source === "ant" ? nfcRowError(headers, values) : null;

  useEffect(() => {
    if (!source || projectColumn < 0) return;
    let active = true;
    fetch(`/api/projects?context=function&source=${encodeURIComponent(source)}&category=${encodeURIComponent(categoryId)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load Roadmap projects");
        if (active) setProjects(Array.isArray(body.projects) ? body.projects.map(String) : []);
      })
      .catch((reason) => { if (active) setProjectError(reason instanceof Error ? reason.message : "Unable to load Roadmap projects"); });
    return () => { active = false; };
  }, [categoryId, projectColumn, source]);

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24, scale: 0.985 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.985 }}
      transition={{ type: "spring", bounce: 0, duration: 0.34 }}
      className="fixed bottom-5 right-5 top-[92px] z-[70] flex w-[min(440px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">{category}</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Add data</h2>
        </div>
        <button type="button" aria-label="Close data entry" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]">
          <X size={16} weight="bold" />
        </button>
      </header>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); if (projectIsValid && numericIsValid && !nfcError) onAdd(values); }}>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {headers.map((header, column) => {
            const isProject = column === projectColumn;
            const isItem = column === itemColumn;
            const isNumeric = source === "audio" && isAudioNumericColumn(categoryId, header);
            const nfcField = source === "ant" ? nfcNumericField(header) : undefined;
            if (nfcField && !nfcFields(values[nfc.shape] ?? "").includes(nfcField)) return null;
            if (nfcField || column === nfc.shape) return <div key={`${header}:${column}`}>
              <span className="mb-1.5 block text-[11px] font-semibold text-[#53617A]">{header}</span>
              <AntNfcInput field={nfcField ?? "shape"} value={values[column] ?? ""} shape={values[nfc.shape] ?? ""} ariaLabel={`New NFC ${nfcField ?? "shape"}`} onChange={value => setValues(current => changeNfcCell(headers, current, column, value))} />
            </div>;
            return <label key={`${header}:${column}`} className="relative block">
              <span className="mb-1.5 block text-[11px] font-semibold text-[#53617A]">{header}</span>
              <input
                type={isProject ? "search" : "text"}
                inputMode={isNumeric ? "decimal" : undefined}
                autoComplete="off"
                value={values[column] ?? ""}
                onFocus={() => { if (isProject) setProjectPickerOpen(Boolean(projectQuery.trim())); if (isItem) setItemPickerOpen(Boolean(itemQuery.trim())); }}
                onBlur={() => { if (isItem) setItemPickerOpen(false); }}
                onChange={(event) => {
                  if (isNumeric && !isRfNumericDraft(event.target.value)) { setNumericError("Audio values must be numbers, percentages, or left blank."); return; }
                  setNumericError("");
                  setValues((current) => current.map((value, index) => index === column ? event.target.value : value));
                  if (isProject) setProjectPickerOpen(Boolean(event.target.value.trim()));
                  if (isItem) setItemPickerOpen(Boolean(event.target.value.trim()));
                }}
                onKeyDown={(event) => {
                  if (isItem) {
                    if (event.key === "Escape") setItemPickerOpen(false);
                    if (event.key === "Enter" && itemPickerOpen && suggestedItems[0]) {
                      event.preventDefault();
                      setValues((current) => current.map((value, index) => index === column ? suggestedItems[0] : value));
                      setItemPickerOpen(false);
                    }
                    return;
                  }
                  if (!isProject) return;
                  if (event.key === "Escape") setProjectPickerOpen(false);
                  if (event.key === "Enter" && filteredProjects[0]) {
                    event.preventDefault();
                    setValues((current) => current.map((value, index) => index === column ? filteredProjects[0] : value));
                    setProjectPickerOpen(false);
                  }
                }}
                placeholder={isProject ? (projects ? "Search Roadmap projects" : "Loading Roadmap projects…") : isItem ? "Type to see item suggestions" : `Enter ${header.toLowerCase()}`}
                className="h-11 w-full rounded-xl border border-black/[0.08] bg-[#F8FAFD] px-3.5 text-[12px] text-[#26344E] outline-none transition focus:border-[#0066FF]/35 focus:bg-white focus:ring-4 focus:ring-[#0066FF]/[0.07]"
              />
              {isProject && projectPickerOpen && Boolean(projectQuery.trim()) && <div className="absolute left-0 right-0 top-[68px] z-20 max-h-[240px] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.34)]">
                {filteredProjects.length ? filteredProjects.map((project) => <button key={project} type="button" onClick={() => { setValues((current) => current.map((value, index) => index === column ? project : value)); setProjectPickerOpen(false); }} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] text-[#40506B] hover:bg-[#F2F6FC]">{project}</button>) : <p className="px-3 py-4 text-center text-[11px] text-[#929CAF]">No matching Roadmap project</p>}
              </div>}
              {isProject && projectError && <span className="mt-1.5 block text-[10px] text-[#B4232A]">{projectError}</span>}
              {isItem && itemPickerOpen && Boolean(itemQuery.trim()) && suggestedItems.length > 0 && <div className="absolute left-0 right-0 top-[68px] z-20 max-h-[240px] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.34)]">
                {suggestedItems.map((item) => <button key={item} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { setValues((current) => current.map((value, index) => index === column ? item : value)); setItemPickerOpen(false); }} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] text-[#40506B] hover:bg-[#F2F6FC]">{item}</button>)}
              </div>}
            </label>
          })}
          {numericError && <p role="alert" className="text-[11px] text-[#B4232A]">{numericError}</p>}
          {nfcError && <p role="status" className="text-[11px] text-[#B4232A]">{nfcError}</p>}
        </div>
        <footer className="border-t border-black/[0.06] bg-white/80 px-5 py-4 backdrop-blur-xl">
          <button type="submit" disabled={!projectIsValid || !numericIsValid || Boolean(nfcError)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1220] text-[13px] font-semibold text-white transition-transform active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-40">
            <Plus size={15} weight="bold" />Add row
          </button>
        </footer>
      </form>
    </motion.aside>
  );
}

function DraggableColumnRow({ column, index, count, onMove, onRemove }: {
  column: ColumnDraft;
  index: number;
  count: number;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item value={column} dragListener={false} dragControls={dragControls} whileDrag={{ scale: 1.018, boxShadow: "0 18px 42px -20px rgba(11,18,32,0.42)" }} transition={{ type: "spring", bounce: 0, duration: 0.34 }} className="flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.06] bg-[#F7F9FC] px-2.5">
      <button type="button" aria-label={`Drag ${column.header} to reorder`} onPointerDown={(event) => dragControls.start(event)} className="grid h-8 w-7 shrink-0 touch-none cursor-grab place-items-center rounded-lg text-[#8794AA] transition-colors hover:bg-white hover:text-[#40506B] active:cursor-grabbing"><DotsSixVertical size={17} weight="bold" /></button>
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#40506B]">{column.header}</span>
      <button type="button" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label={`Move ${column.header} earlier`} className="grid h-7 w-7 place-items-center rounded-full text-[#718098] hover:bg-white disabled:opacity-25"><ArrowUp size={14} weight="bold" /></button>
      <button type="button" disabled={index === count - 1} onClick={() => onMove(index, 1)} aria-label={`Move ${column.header} later`} className="grid h-7 w-7 place-items-center rounded-full text-[#718098] hover:bg-white disabled:opacity-25"><ArrowDown size={14} weight="bold" /></button>
      <button type="button" disabled={count === 1} onClick={() => onRemove(index)} aria-label={`Delete ${column.header}`} className="grid h-7 w-7 place-items-center rounded-full text-[#B4232A] hover:bg-[#FFF0F0] disabled:cursor-default disabled:opacity-25"><Trash size={14} /></button>
    </Reorder.Item>
  );
}

function ColumnsPanel({ columns, onAdd, onMove, onRemove, onReorder, onClose, allowAdd = true }: {
  columns: ColumnDraft[];
  onAdd: (header: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onReorder: (columns: ColumnDraft[]) => void;
  onClose: () => void;
  allowAdd?: boolean;
}) {
  const [columnName, setColumnName] = useState("");
  function addColumn() {
    const value = columnName.trim();
    if (!value) return;
    onAdd(value);
    setColumnName("");
  }
  return (
    <motion.aside initial={{ opacity: 0, x: 24, scale: 0.985 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 24, scale: 0.985 }} transition={{ type: "spring", bounce: 0, duration: 0.34 }} className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(420px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl">
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Structure</p><h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Columns</h2></div><button type="button" aria-label="Close column settings" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button></header>
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {allowAdd && <section><h3 className="text-[12px] font-semibold text-[#34425B]">Add column</h3><div className="mt-2 flex gap-2"><input value={columnName} onChange={(event) => setColumnName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addColumn(); } }} placeholder="New column name" className="h-11 min-w-0 flex-1 rounded-xl border border-black/[0.08] bg-white px-3 text-[13px] outline-none transition-shadow focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.07]" /><button type="button" onClick={addColumn} disabled={!columnName.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#0B1220] text-white transition-transform active:scale-[0.95] disabled:cursor-default disabled:opacity-30" aria-label="Add column"><Plus size={17} weight="bold" /></button></div><p className="mt-2 text-[11px] leading-5 text-[#8A96AA]">Add multiple columns, then save the page once.</p></section>}
        <section className={allowAdd ? "mt-7 border-t border-black/[0.06] pt-6" : ""}><h3 className="text-[12px] font-semibold text-[#34425B]">Column order</h3><p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Drag a handle to reorder columns. Their data moves with them.</p><Reorder.Group axis="y" values={columns} onReorder={onReorder} className="mt-3 space-y-2">{columns.map((column, index) => <DraggableColumnRow key={column.id} column={column} index={index} count={columns.length} onMove={onMove} onRemove={onRemove} />)}</Reorder.Group></section>
      </div>
    </motion.aside>
  );
}

function ChartsView({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const numericColumns = useMemo(() => headers.map((header, column) => {
    const values = rows.map((row) => parseNumber(row[column] ?? "")).filter((value): value is number => value !== null);
    return { header, column, values, average: values.length ? values.reduce((total, value) => total + value, 0) / values.length : null };
  }).filter((column) => column.values.length > 0), [headers, rows]);
  const numericCount = numericColumns.reduce((total, column) => total + column.values.length, 0);
  const average = numericCount
    ? numericColumns.reduce((total, column) => total + column.values.reduce((sum, value) => sum + value, 0), 0) / numericCount
    : null;
  const maximum = Math.max(1, ...numericColumns.map((column) => Math.abs(column.average ?? 0)));

  return (
    <div className="grid min-h-full grid-cols-1 gap-4 p-5 lg:grid-cols-12">
      <div className="grid gap-4 sm:grid-cols-3 lg:col-span-12">
        {[
          ["Records", String(rows.length)],
          ["Numeric values", String(numericCount)],
          ["Average", average === null ? "—" : average.toLocaleString(undefined, { maximumFractionDigits: 2 })],
        ].map(([label, value]) => (
          <article key={label} className="rounded-[20px] border border-black/[0.055] bg-white px-5 py-4 shadow-[0_14px_44px_-34px_rgba(11,18,32,0.34)]">
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#8B97AA]">{label}</p>
            <p className="mt-2 text-[26px] font-semibold tracking-[-0.03em] text-[#0B1220]">{value}</p>
          </article>
        ))}
      </div>
      <article className="flex min-h-[350px] flex-col rounded-[22px] border border-black/[0.055] bg-white p-5 shadow-[0_18px_56px_-38px_rgba(11,18,32,0.28)] lg:col-span-8">
        <div><p className="text-[13px] font-semibold text-[#26344E]">Value distribution</p><p className="mt-1 text-[11px] text-[#929CAF]">Average by numeric column</p></div>
        {numericColumns.length ? (
          <div className="mt-6 flex flex-1 items-end gap-3 overflow-x-auto border-b border-[#E7EBF1] px-2 pb-2">
            {numericColumns.slice(0, 18).map((column) => (
              <div key={`${column.header}:${column.column}`} className="flex h-full min-w-[68px] flex-1 flex-col justify-end gap-2" title={`${column.header}: ${column.average}`}>
                <span className="text-center text-[10px] font-semibold text-[#64738A]">{column.average?.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                <motion.div initial={false} animate={{ height: `${Math.max(5, Math.abs(column.average ?? 0) / maximum * 88)}%` }} transition={{ type: "spring", bounce: 0, duration: 0.38 }} className="rounded-t-xl bg-gradient-to-t from-[#0066FF] to-[#67A5FF]" />
                <span className="truncate text-center text-[9px] text-[#8B97AA]">{column.header}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid flex-1 place-items-center text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#EEF4FF] text-[#1769E8]"><ChartLineUp size={22} /></div><p className="mt-4 text-[14px] font-medium text-[#40506B]">No chart data yet</p><p className="mt-1 text-[11px] text-[#929CAF]">Add records with numeric values to populate this view.</p></div></div>
        )}
      </article>
      <article className="min-h-[350px] rounded-[22px] border border-black/[0.055] bg-white p-5 shadow-[0_18px_56px_-38px_rgba(11,18,32,0.28)] lg:col-span-4">
        <p className="text-[13px] font-semibold text-[#26344E]">Recent records</p><p className="mt-1 text-[11px] text-[#929CAF]">Latest rows in this category</p>
        <div className="mt-5 space-y-2">
          {rows.length ? rows.slice(-6).reverse().map((row, index) => {
            const numericValue = row.map(parseNumber).find((value) => value !== null);
            return <div key={`${rows.length - index}:${row.join(":")}`} className="flex items-center justify-between gap-4 rounded-xl bg-[#F7F9FC] px-3.5 py-3"><div className="min-w-0"><p className="truncate text-[12px] font-medium text-[#34425B]">{row[0] || "Untitled record"}</p><p className="mt-0.5 truncate text-[10px] text-[#929CAF]">{row[1] || "No description"}</p></div><p className="shrink-0 text-[12px] font-semibold text-[#0B1220]">{numericValue ?? "—"}</p></div>;
          }) : <p className="rounded-xl border border-dashed border-black/[0.09] px-4 py-8 text-center text-[11px] text-[#9AA4B5]">No records</p>}
        </div>
      </article>
    </div>
  );
}

function MeMetricView({ headers, rows, tab }: { headers: string[]; rows: string[][]; tab: MeSubtab }) {
  const metric = ME_SUBTABS.find((item) => item.id === tab) ?? ME_SUBTABS[0];
  const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "").replace("vlolume", "volume");
  const metricColumns = headers.flatMap((header, column) => normalized(header).includes(metric.header) ? [column] : []);
  if (!metricColumns.length) return <div className="grid min-h-full place-items-center px-6 text-center"><div><p className="text-[14px] font-medium text-[#40506B]">No {metric.label} column found</p><p className="mt-1 text-[11px] text-[#929CAF]">Check the ME sheet header for this metric.</p></div></div>;
  const projectColumn = headers.findIndex((header) => normalized(header) === "project");
  const columns = projectColumn >= 0 ? [projectColumn, ...metricColumns] : metricColumns;
  return <ChartsView headers={columns.map((column) => headers[column])} rows={rows.map((row) => columns.map((column) => row[column] ?? ""))} />;
}

function ProjectDetailsFilters({ mode, projects, candidates, tableQuery, projectQuery, designTeams, productFamilies, launchYears, excludedProjects, onTableQueryChange, onProjectQueryChange, onDesignTeamsChange, onProductFamiliesChange, onLaunchYearsChange, onExcludedProjectsChange }: {
  mode: "rffe" | "me-phone" | "me-watch" | "ant-phone" | "bb-projects";
  projects: RffeProject[];
  candidates: RffeProject[];
  tableQuery: string;
  projectQuery: string;
  designTeams: string[];
  productFamilies: string[];
  launchYears: string[];
  excludedProjects: string[];
  onTableQueryChange: (value: string) => void;
  onProjectQueryChange: (value: string) => void;
  onDesignTeamsChange: (values: string[]) => void;
  onProductFamiliesChange: (values: string[]) => void;
  onLaunchYearsChange: (values: string[]) => void;
  onExcludedProjectsChange: (values: string[]) => void;
}) {
  const options = (field: "designTeam" | "productFamily" | "launchYear") => [
    ...[...new Set(projects.map((project) => project[field]).filter(Boolean))].sort().map((value) => ({ value, label: value })),
    ...(projects.some((project) => !project[field]) ? [{ value: UNCATEGORIZED, label: "Uncategorized" }] : []),
  ];
  const selectedCount = candidates.filter(({ project }) => !excludedProjects.includes(project)).length;
  const allCandidatesSelected = candidates.length > 0 && selectedCount === candidates.length;

  const filterLabel = mode === "rffe" ? "RFFE" : mode === "bb-projects" ? "BB" : mode === "ant-phone" ? "ANT" : "ME";
  return <aside aria-label={`${filterLabel} filters`} className={`flex min-h-0 w-full shrink-0 flex-col border-b border-black/[0.06] bg-white/72 p-3.5 lg:w-[250px] lg:border-b-0 lg:border-r ${mode === "rffe" ? "h-[320px] lg:h-auto" : "h-[45vh] lg:h-auto"}`}>
    {mode === "rffe" && <label className="relative block"><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" aria-label="Search RFFE table" value={tableQuery} onChange={(event) => onTableQueryChange(event.target.value)} placeholder="Search table" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>}
    <label className={`relative block ${mode === "rffe" ? "mt-2" : ""}`}><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" aria-label={`Search ${filterLabel} projects`} value={projectQuery} onChange={(event) => onProjectQueryChange(event.target.value)} placeholder="Search projects" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>
    <div className="mt-2 grid gap-1.5">
      <AppleMultiSelect classificationKind="team" values={designTeams} onChange={onDesignTeamsChange} summaryPrefix="Design Team" ariaLabel={`Filter ${filterLabel} by Design Team`} options={options("designTeam")} />
      <AppleMultiSelect classificationKind="family" values={productFamilies} onChange={onProductFamiliesChange} summaryPrefix="Product Family" ariaLabel={`Filter ${filterLabel} by Product Family`} options={options("productFamily")} />
      <AppleMultiSelect values={launchYears} onChange={onLaunchYearsChange} summaryPrefix="Launch Year" ariaLabel={`Filter ${filterLabel} by Launch Year`} options={options("launchYear")} />
    </div>
    <button type="button" disabled={candidates.length === 0} onClick={() => {
      const names = new Set(candidates.map(({ project }) => project));
      onExcludedProjectsChange(allCandidatesSelected ? [...new Set([...excludedProjects, ...names])] : excludedProjects.filter((project) => !names.has(project)));
    }} className="mt-2.5 h-10 shrink-0 cursor-pointer rounded-xl bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-45">{allCandidatesSelected ? `Remove filtered (${candidates.length})` : `Select filtered (${candidates.length})`}</button>
    <div className="mt-3 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[#8A96AA]">Projects</span><span className="text-[9px] font-semibold text-[#4D6485]">{selectedCount} selected</span></div>
    <div className="mt-1.5 min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin]">
      {candidates.map(({ project, productFamily, launchYear }) => {
        const active = !excludedProjects.includes(project);
        return <button key={project} type="button" aria-pressed={active} onClick={() => onExcludedProjectsChange(active ? [...excludedProjects, project] : excludedProjects.filter((item) => item !== project))} className={`flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${active ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"}`}><span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${active ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>{active && <Check size={10} weight="bold" />}</span><span className="min-w-0"><span className="block truncate text-[10.5px] font-medium">{project}</span><span className={`mt-0.5 block truncate text-[8px] ${active ? "text-white/55" : "text-[#98A3B5]"}`}>{productFamily || "Uncategorized"}{launchYear ? ` · ${launchYear}` : ""}</span></span></button>;
      })}
    </div>
  </aside>;
}

function DetailsView({ headers, rows, editing, columnFilters, filteringColumn, canEditHeaders, numericColumn, nfcEnabled = false, showColumnFilters = true, hasActiveFilter = false, readOnly = false, canEditCell = () => true, onChange, onHeaderChange, onColumnFiltersChange, onFilteringColumnChange }: {
  headers: string[];
  rows: string[][];
  editing: boolean;
  columnFilters: Record<number, string>;
  filteringColumn: number | null;
  canEditHeaders: boolean;
  numericColumn: (header: string) => boolean;
  nfcEnabled?: boolean;
  showColumnFilters?: boolean;
  hasActiveFilter?: boolean;
  readOnly?: boolean;
  canEditCell?: (header: string) => boolean;
  onChange: (row: number, column: number, value: string) => void;
  onHeaderChange: (column: number, value: string) => void;
  onColumnFiltersChange: (filters: Record<number, string>) => void;
  onFilteringColumnChange: (column: number | null) => void;
}) {
  const searching = hasActiveFilter || Object.values(columnFilters).some((value) => value.trim());
  const nfc = nfcEnabled ? nfcColumns(headers) : { size: -1, shape: -1 };

  return (
    <div className="workspace-scroll-region">
      {editing && nfc.shape >= 0 && <AntNfcRules />}
      <table className="w-full min-w-max border-separate border-spacing-0 text-left">
        <thead className="sticky top-0 z-10 bg-[#F8FAFD]"><tr>{headers.map((header, column) => {
          const filterValue = columnFilters[column] ?? "";
          return <th key={column} className={`${column === 0 ? "min-w-[220px]" : "min-w-[170px]"} h-11 border-b border-r border-black/[0.055] px-2 text-center text-[10.5px] font-semibold text-[#596780] last:border-r-0`}>
            {editing && canEditHeaders ? <input value={header} onChange={(event) => onHeaderChange(column, event.target.value)} className="h-8 w-full rounded-lg bg-[#EEF2F7] px-2 text-center text-[10.5px] font-semibold text-[#34425B] outline-none focus:bg-white focus:ring-2 focus:ring-[#0066FF]/20" /> : editing || !showColumnFilters ? header : filteringColumn === column ? (
              <div className="flex h-7 items-center rounded-lg border border-[#0066FF]/25 bg-white px-2 shadow-[0_4px_14px_-10px_rgba(0,102,255,0.7)] ring-2 ring-[#0066FF]/[0.06]">
                <MagnifyingGlass size={13} className="shrink-0 text-[#4871B7]" />
                <input autoFocus value={filterValue} onChange={(event) => onColumnFiltersChange({ ...columnFilters, [column]: event.target.value })} onKeyDown={(event) => { if (event.key === "Escape" || event.key === "Enter") onFilteringColumnChange(null); }} aria-label={`Search ${header || `column ${column + 1}`}`} placeholder="Search" className="min-w-0 flex-1 bg-transparent px-1.5 text-[10.5px] font-medium text-[#34425B] outline-none placeholder:text-[#A4AEC0]" />
                <button type="button" aria-label={`Clear ${header || `column ${column + 1}`} filter`} onClick={() => { const next = { ...columnFilters }; delete next[column]; onColumnFiltersChange(next); onFilteringColumnChange(null); }} className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[#7B879B] transition-colors hover:bg-[#EEF2F8] active:scale-[0.94]"><X size={11} weight="bold" /></button>
              </div>
            ) : (
              <div className="flex min-w-0 items-center justify-center gap-1">
                <span className="min-w-0 truncate" title={header}>{header}</span>
                <button type="button" aria-label={`Filter ${header || `column ${column + 1}`}`} onClick={() => onFilteringColumnChange(column)} className={`grid h-6 w-6 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] active:scale-[0.92] ${filterValue ? "bg-[#E7F0FF] text-[#0758D5]" : "text-[#98A3B5] hover:bg-[#F0F3F8] hover:text-[#53617A]"}`}><MagnifyingGlass size={12} weight={filterValue ? "bold" : "regular"} /></button>
              </div>
            )}
          </th>;
        })}</tr></thead>
        <tbody>
          {rows.map((row, rowIndex) => <tr key={rowIndex} className="bg-white transition-colors hover:bg-[#FBFCFE]">{headers.map((header, column) => <td key={column} className="h-[54px] border-b border-r border-black/[0.045] px-2 last:border-r-0">{editing && nfcEnabled && (nfcNumericField(header) || column === nfc.shape) ? <AntNfcInput field={nfcNumericField(header) ?? "shape"} value={row[column] ?? ""} shape={row[nfc.shape] ?? ""} ariaLabel={`NFC ${nfcNumericField(header) ?? "shape"} row ${rowIndex + 1}`} onChange={value => onChange(rowIndex, column, value)} /> : editing && canEditCell(header) ? <input value={row[column] ?? ""} inputMode={numericColumn(header) ? "decimal" : undefined} onChange={(event) => onChange(rowIndex, column, event.target.value)} className="h-10 w-full min-w-[140px] bg-transparent px-2 text-center text-[12px] text-[#26344E] outline-none placeholder:text-[#B2BAC8] focus:bg-[#F5F8FC]" /> : <span className="block max-w-[320px] truncate px-2 text-center text-[12px] text-[#40506B]" title={row[column] ?? ""}>{row[column] ?? ""}</span>}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={headers.length} className="h-[360px] text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F0F4FA] text-[#718098]">{searching ? <MagnifyingGlass size={21} /> : <TableIcon size={21} />}</div><p className="mt-4 text-[14px] font-medium text-[#40506B]">{searching ? "No matching records" : "No records yet"}</p><p className="mt-1 text-[11px] text-[#929CAF]">{searching ? "Try another search term." : readOnly ? "No data is available for this view." : "Select Edit, then Add to enter the first row."}</p></td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function FunctionDataWorkspace({ moduleLabel, categories, dataSource }: FunctionDataWorkspaceProps) {
  const [selectedCategory, setSelectedCategory] = useState(categories[0]?.id ?? "");
  const [audioSubtab, setAudioSubtab] = useState<AudioSubtab>("music");
  const [meSubtab, setMeSubtab] = useState<MeSubtab>("screen");
  const [antSection, setAntSection] = useState<string>(ANT_FUNCTION_SECTIONS.phone[0]);
  const [view, setView] = useState<WorkspaceView>(dataSource === "ant" ? "details" : "charts");
  const [payloads, setPayloads] = useState<Record<string, FunctionPayload>>({});
  const [draftRows, setDraftRows] = useState<string[][]>([]);
  const [columns, setColumns] = useState<ColumnDraft[]>([]);
  const [editing, setEditing] = useState(false);
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [columnsPanelOpen, setColumnsPanelOpen] = useState(false);
  const [columnFilters, setColumnFilters] = useState<Record<number, string>>({});
  const [filteringColumn, setFilteringColumn] = useState<number | null>(null);
  const [rffeQuery, setRffeQuery] = useState("");
  const [rffeProjectQuery, setRffeProjectQuery] = useState("");
  const [rffeDesignTeams, setRffeDesignTeams] = useState<string[]>([]);
  const [rffeProductFamilies, setRffeProductFamilies] = useState<string[]>([]);
  const [rffeLaunchYears, setRffeLaunchYears] = useState<string[]>([]);
  const [rffeExcludedProjects, setRffeExcludedProjects] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const nextColumnId = useRef(0);

  const selected = categories.find((category) => category.id === selectedCategory);
  const sourceUnavailable = Boolean(selected?.sourceUnavailable);
  const antSections = dataSource === "ant" ? ANT_FUNCTION_SECTIONS[selectedCategory as keyof typeof ANT_FUNCTION_SECTIONS] ?? [] : [];
  const payload = payloads[selectedCategory] ?? (!dataSource ? emptyPayload(selected?.sheetTitle ?? selected?.label ?? moduleLabel) : null);
  const antEmpty = dataSource === "ant" && payload?.hasHeaderRow === false;
  const savedRows = payload?.rows ?? EMPTY_ROWS;
  const isRffe = dataSource === "rf" && selectedCategory === "rffe";
  const isRfData = dataSource === "rf" && selectedCategory === "data";
  const isMe = dataSource === "me";
  const isThermal = dataSource === "bb" && selectedCategory === "thermal-mdu30";
  const charging = isBbCharging(dataSource, selectedCategory);
  const [thermalEntry, setThermalEntry] = useState(false);
  const isAntBasic = dataSource === "ant" && selectedCategory === "phone" && antSection === ANT_FUNCTION_SECTIONS.phone[0];
  const isAntWwan = dataSource === "ant" && selectedCategory === "phone" && antSection === ANT_FUNCTION_SECTIONS.phone[1];
  const isAntWireless = dataSource === "ant" && selectedCategory === "phone" && antSection === ANT_FUNCTION_SECTIONS.phone[2];
  const isAntPremium = dataSource === "ant" && selectedCategory === "phone" && antSection === "Premium Technology";
  const rffeProjectColumn = payload ? functionProjectColumn(payload.headers, dataSource ?? "", selectedCategory) : -1;
  const rffeProjects = useMemo(() => {
    if (rffeProjectColumn < 0) return [];
    const metadata = new Map((payload?.projects ?? []).map((project) => [project.project, project]));
    return [...new Set(savedRows.map((row) => row[rffeProjectColumn]?.trim()).filter((project): project is string => Boolean(project)))].map((project) => metadata.get(project) ?? { project, designTeam: "", productFamily: "", launchYear: "", launchDate: "" }).sort((a, b) => b.launchDate.localeCompare(a.launchDate) || a.project.localeCompare(b.project));
  }, [payload, rffeProjectColumn, savedRows]);
  const rffeSearchTerms = useMemo(() => rffeQuery.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean), [rffeQuery]);
  const rffeMatchingProjects = useMemo(() => new Set(savedRows.filter((row) => rffeSearchTerms.every((term) => row.some((cell) => cell.toLocaleLowerCase().includes(term)))).map((row) => row[rffeProjectColumn]?.trim())), [rffeProjectColumn, rffeSearchTerms, savedRows]);
  const rffeCandidates = useMemo(() => rffeProjects.filter(({ project, designTeam, productFamily, launchYear }) => {
    if (!rffeMatchingProjects.has(project)) return false;
    const search = rffeProjectQuery.trim().toLowerCase().replace(/[\s_-]+/g, "");
    if (search && !project.toLowerCase().replace(/[\s_-]+/g, "").includes(search)) return false;
    if (rffeDesignTeams.length > 0 && !rffeDesignTeams.includes(designTeam || UNCATEGORIZED)) return false;
    if (rffeProductFamilies.length > 0 && !rffeProductFamilies.includes(productFamily || UNCATEGORIZED)) return false;
    if (rffeLaunchYears.length > 0 && !rffeLaunchYears.includes(launchYear || UNCATEGORIZED)) return false;
    return true;
  }), [rffeDesignTeams, rffeLaunchYears, rffeMatchingProjects, rffeProductFamilies, rffeProjectQuery, rffeProjects]);
  const rffeVisibleProjects = useMemo(() => new Set(rffeCandidates.filter(({ project }) => !rffeExcludedProjects.includes(project)).map(({ project }) => project)), [rffeCandidates, rffeExcludedProjects]);
  const filteredRows = useMemo(() => savedRows.filter((row) => Object.entries(columnFilters).every(([column, query]) => {
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const value = (row[Number(column)] ?? "").toLocaleLowerCase();
    return terms.every((term) => value.includes(term));
  })), [columnFilters, savedRows]);
  const rffeRows = useMemo(() => savedRows.filter((row) => {
    return rffeSearchTerms.every((term) => row.some((cell) => cell.toLocaleLowerCase().includes(term)))
      && (rffeProjectColumn < 0 || rffeVisibleProjects.has(row[rffeProjectColumn]?.trim() ?? ""));
  }), [rffeProjectColumn, rffeSearchTerms, rffeVisibleProjects, savedRows]);
  const meRows = useMemo(() => savedRows.filter((row) => rffeProjectColumn < 0 || rffeVisibleProjects.has(row[rffeProjectColumn]?.trim() ?? "")), [rffeProjectColumn, rffeVisibleProjects, savedRows]);
  const antBasicRows = useMemo(() => savedRows.filter((row) => rffeProjectColumn >= 0 && rffeVisibleProjects.has(row[rffeProjectColumn]?.trim() ?? "")), [rffeProjectColumn, rffeVisibleProjects, savedRows]);
  const visibleRows = editing ? draftRows : charging && view === "details" ? filteredRows.filter(row => rffeProjectColumn < 0 || rffeVisibleProjects.has(row[rffeProjectColumn]?.trim() ?? "")) : isRffe ? rffeRows : (isMe || isThermal) && view === "details" ? meRows : filteredRows;
  const visibleHeaders = editing ? columns.map((column) => column.header) : payload?.headers ?? [];
  const canEditColumns = Boolean(dataSource && STRUCTURED_SOURCES.has(dataSource));
  const fixedColumnNames = isThermal || dataSource === "audio" || dataSource === "rf";
  const numericColumn = (header: string) => isRfData ? isRfNumericColumn(header) : dataSource === "audio" && isAudioNumericColumn(selectedCategory, header);
  const loading = Boolean(dataSource && !sourceUnavailable && !payload && !error);

  useEffect(() => {
    if (!dataSource || sourceUnavailable) return;
    const controller = new AbortController();
    fetch(`/api/function-data?source=${encodeURIComponent(dataSource)}&category=${encodeURIComponent(selectedCategory)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load Function data");
        setPayloads((current) => ({ ...current, [selectedCategory]: body as FunctionPayload }));
        setColumns(columnDrafts((body as FunctionPayload).headers));
      })
      .catch((reason) => {
        if (reason instanceof DOMException && reason.name === "AbortError") return;
        setError(reason instanceof Error ? reason.message : "Unable to load Function data");
      });
    return () => controller.abort();
  }, [dataSource, selectedCategory, sourceUnavailable]);

  function selectCategory(category: string) {
    setSelectedCategory(category);
    setAudioSubtab("music");
    setMeSubtab("screen");
    setAntSection(ANT_FUNCTION_SECTIONS[category as keyof typeof ANT_FUNCTION_SECTIONS]?.[0] ?? ANT_FUNCTION_SECTIONS.phone[0]);
    if (dataSource === "me") setView("charts");
    if (dataSource === "ant") setView("details");
    setEditing(false);
    setAddPanelOpen(false);
    setColumnsPanelOpen(false);
    setColumnFilters({});
    setFilteringColumn(null);
    setRffeQuery("");
    setRffeProjectQuery("");
    setRffeDesignTeams([]);
    setRffeProductFamilies([]);
    setRffeLaunchYears([]);
    setRffeExcludedProjects([]);
    setColumns([]);
    setError("");
  }

  function beginEditing() {
    if (!payload?.permissions.canEdit || isMe) return;
    setColumns(columnDrafts(payload.headers));
    setDraftRows(savedRows.map(row => payload.headers.map((_, column) => row[column] ?? "")));
    setColumnFilters({});
    setFilteringColumn(null);
    setRffeQuery("");
    setRffeProjectQuery("");
    setRffeDesignTeams([]);
    setRffeProductFamilies([]);
    setRffeLaunchYears([]);
    setRffeExcludedProjects([]);
    setView("details");
    setEditing(true);
    setError("");
  }

  function cancelEditing() {
    setEditing(false);
    setAddPanelOpen(false);
    setColumnsPanelOpen(false);
    setDraftRows([]);
    setColumns(columnDrafts(payload?.headers ?? []));
    setError("");
  }

  function renameHeader(column: number, value: string) {
    setColumns((current) => current.map((item, index) => index === column ? { ...item, header: value } : item));
  }

  function addColumn(header: string) {
    if (columns.some((column) => column.header === header)) return;
    setColumns((current) => [...current, { id: `new-${nextColumnId.current++}`, source: null, header }]);
    setDraftRows((current) => current.map((row) => [...row, ""]));
  }

  function moveColumn(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    setColumns((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setDraftRows((current) => current.map((row) => {
      const next = [...row];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    }));
  }

  function reorderColumns(nextColumns: ColumnDraft[]) {
    const previousIndex = new Map(columns.map((column, index) => [column.id, index]));
    setDraftRows((current) => current.map((row) => nextColumns.map((column) => row[previousIndex.get(column.id) ?? -1] ?? "")));
    setColumns(nextColumns);
  }

  function removeColumn(index: number) {
    if (columns.length === 1) return;
    setColumns((current) => current.filter((_, column) => column !== index));
    setDraftRows((current) => current.map((row) => row.filter((_, column) => column !== index)));
  }

  async function saveEditing() {
    if (!payload) return;
    const layoutChanged = canEditColumns && (columns.length !== payload.headers.length || columns.some((column, index) => column.source !== index || column.header !== payload.headers[index]));
    if (canEditColumns && columns.some((column) => !column.header.trim())) {
      setError("Column names cannot be empty");
      return;
    }
    if (fixedColumnNames && columns.some((column) => column.source === null || column.header !== payload.headers[column.source])) {
      setError("Column names are fixed and new columns cannot be added.");
      return;
    }
    const cells = draftRows.flatMap((row, rowIndex) => row.flatMap((value, column) => {
      const sourceColumn = columns[column]?.source;
      const savedValue = sourceColumn === null || sourceColumn === undefined ? "" : savedRows[rowIndex]?.[sourceColumn] ?? "";
      return value !== savedValue ? [{ row: rowIndex, column, value }] : [];
    }));
    const nfcError = dataSource === "ant" ? nfcChangesError(visibleHeaders, draftRows, cells) : null;
    if (nfcError) { setError(nfcError); return; }
    if (isRfData && cells.some(({ column, value }) => isRfNumericColumn(visibleHeaders[column] ?? "") && !isRfNumericValue(value))) {
      setError("Band values must be numbers, percentages, or left blank.");
      return;
    }
    if (dataSource === "audio" && cells.some(({ column, value }) => isAudioNumericColumn(selectedCategory, visibleHeaders[column] ?? "") && !isRfNumericValue(value))) {
      setError("Audio values must be numbers, percentages, or left blank.");
      return;
    }
    if (!dataSource) {
      setPayloads((current) => ({ ...current, [selectedCategory]: { ...payload, headers: visibleHeaders, rows: draftRows } }));
      setEditing(false);
      return;
    }
    if (!cells.length && !layoutChanged) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/function-data", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: dataSource, category: selectedCategory, cells, expectedHeaders: dataSource === "ant" || isThermal ? payload.headers : undefined, columnLayout: layoutChanged ? columns.map(({ source, header }) => ({ source, header })) : undefined }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to save Function data");
      let updatedPayload: FunctionPayload = { ...payload, headers: visibleHeaders, rows: draftRows };
      if (isRfData) {
        try {
          const refreshed = await fetch("/api/function-data?source=rf&category=data&force=1", { cache: "no-store" });
          if (refreshed.ok) updatedPayload = await refreshed.json() as FunctionPayload;
        } catch { /* The save succeeded; keep the local rows if refresh is unavailable. */ }
      }
      setPayloads((current) => ({ ...current, [selectedCategory]: updatedPayload }));
      setEditing(false);
      setAddPanelOpen(false);
      setColumnsPanelOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save Function data");
    } finally {
      setSaving(false);
    }
  }

  const detailTable = <DetailsView headers={visibleHeaders} rows={visibleRows} editing={editing} columnFilters={columnFilters} filteringColumn={filteringColumn} canEditCell={isThermal ? editableThermalField : undefined} canEditHeaders={canEditColumns && !fixedColumnNames} numericColumn={numericColumn} nfcEnabled={dataSource === "ant"} showColumnFilters={!isRffe && !isMe} hasActiveFilter={(isRffe || (charging || isMe) && view === "details") && (Boolean(rffeQuery.trim() || rffeProjectQuery.trim()) || rffeVisibleProjects.size !== rffeProjects.length)} readOnly={isMe} onHeaderChange={renameHeader} onColumnFiltersChange={setColumnFilters} onFilteringColumnChange={setFilteringColumn} onChange={(row, column, value) => {
    if (numericColumn(visibleHeaders[column] ?? "") && !isRfNumericDraft(value)) { setError(isRfData ? "Band values must be numbers, percentages, or left blank." : "Audio values must be numbers, percentages, or left blank."); return; }
    setError("");
    setDraftRows((current) => current.map((item, index) => index === row ? dataSource === "ant" ? changeNfcCell(visibleHeaders, item, column, value) : item.map((cell, cellIndex) => cellIndex === column ? value : cell) : item));
  }} />;

  return (
    <main className={`workspace-page-frame ${dataSource === "rf" ? "rf-workspace" : ""}`}>
      <section className="workspace-content-surface overflow-hidden">
        <header className="workspace-fixed-header flex min-h-[76px] items-end justify-between gap-5 border-b border-black/[0.055] px-5 sm:px-7">
          <nav aria-label={`${moduleLabel} categories`} className="flex min-w-0 gap-2 overflow-x-auto">
            {categories.map((category) => {
              const active = category.id === selectedCategory;
              return <button key={category.id} type="button" disabled={editing || thermalEntry} onClick={() => selectCategory(category.id)} className={`relative shrink-0 px-4 pb-4 pt-3 text-[12.5px] font-semibold outline-none transition-colors active:scale-[0.98] disabled:cursor-default ${active ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`}>{category.label}{active && <motion.span layoutId={`${moduleLabel}-category-active`} className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" transition={{ type: "spring", stiffness: 430, damping: 38 }} />}</button>;
            })}
          </nav>
          {!isRffe && !isRfData && dataSource !== "audio" && !isMe && dataSource !== "ant" && <div className="mb-3 flex shrink-0 items-center gap-2">
            <div role="group" aria-label="Data view" className="flex rounded-xl bg-[#E8E9ED] p-1">
              {(["charts", "details"] as WorkspaceView[]).map((item) => {
                const active = item === view;
                return <button key={item} type="button" disabled={editing || thermalEntry} onClick={() => setView(item)} className={`relative flex min-w-[112px] items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-[12px] font-semibold outline-none transition-colors disabled:cursor-default disabled:opacity-50 ${active ? "text-[#0B1220]" : "text-[#8A8D96] hover:text-[#565B66]"}`}>{active && <motion.span layoutId={`${moduleLabel}-view-active`} className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}<span className="relative flex items-center gap-1.5">{item === "charts" ? <ChartLineUp size={15} /> : <TableIcon size={15} />}{item === "charts" ? "Data charts" : "Details"}</span></button>;
              })}
            </div>
          </div>}
          {dataSource === "audio" && (selectedCategory === "phone" || selectedCategory === "watch") && <nav aria-label={`${selected?.label ?? "Audio"} sections`} className="mb-3 flex shrink-0 rounded-xl bg-[#E8E9ED] p-1">
            {AUDIO_SUBTABS.map((tab) => <button key={tab.id} type="button" aria-pressed={audioSubtab === tab.id} disabled={editing} onClick={() => setAudioSubtab(tab.id)} className={`relative flex min-w-[94px] items-center justify-center rounded-lg px-3.5 py-2 text-[12px] font-semibold outline-none transition-colors disabled:cursor-default disabled:opacity-50 ${audioSubtab === tab.id ? "text-[#0B1220]" : "text-[#8A8D96] hover:text-[#565B66]"}`}>
              {audioSubtab === tab.id && <motion.span layoutId="audio-subtab-active" className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}
              <span className="relative">{tab.label}</span>
            </button>)}
          </nav>}
          {isMe && <nav aria-label={`${selected?.label ?? "ME"} metrics`} className="mb-3 flex max-w-[75%] shrink-0 gap-0.5 overflow-x-auto rounded-xl bg-[#E8E9ED] p-1">
            {ME_SUBTABS.map((tab) => <button key={tab.id} type="button" aria-pressed={meSubtab === tab.id} onClick={() => { setMeSubtab(tab.id); setView("charts"); }} className={`relative shrink-0 rounded-lg px-3.5 py-2 text-[12px] font-semibold outline-none transition-colors ${meSubtab === tab.id ? "text-[#0B1220]" : "text-[#8A8D96] hover:text-[#565B66]"}`}>
              {meSubtab === tab.id && <motion.span layoutId="me-subtab-active" className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}
              <span className="relative">{tab.label}</span>
            </button>)}
          </nav>}
          {dataSource === "ant" && <nav aria-label={`${selected?.label ?? "ANT"} sections`} className="mb-3 flex max-w-[75%] shrink-0 gap-1.5 overflow-x-auto rounded-xl bg-[#E8E9ED] p-1">
            {antSections.map((section) => <button key={section} type="button" aria-pressed={antSection === section} disabled={editing} onClick={() => setAntSection(section)} className={`relative shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-semibold outline-none transition-colors disabled:cursor-default disabled:opacity-50 ${antSection === section ? "text-[#0B1220]" : "text-[#8A8D96] hover:text-[#565B66]"}`}>
              {antSection === section && <motion.span layoutId="ant-section-active" className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}
              <span className="relative">{section}</span>
            </button>)}
          </nav>}
        </header>
        {error && <div role="alert" className="mx-5 mt-4 rounded-xl border border-[#E5484D]/20 bg-[#FFF4F4] px-4 py-3 text-[12px] text-[#B4232A]">{error}</div>}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#FCFDFE]">
          {sourceUnavailable ? <div className="grid min-h-full place-items-center px-6 text-center"><div><p className="text-[15px] font-semibold text-[#34425B]">{selected?.label} data source pending</p><p className="mt-2 text-[12px] text-[#8A96AA]">This section is ready. Provide the {selected?.label} worksheet to connect its data.</p></div></div> : loading ? <div className="grid min-h-[420px] place-items-center text-[13px] text-[#929CAF]">Loading data…</div> : payload ? antEmpty ? <div className="grid min-h-full place-items-center px-6 text-center"><div><p className="text-[15px] font-semibold text-[#34425B]">{selected?.label} data pending</p><p className="mt-2 text-[12px] text-[#8A96AA]">The {selected?.label} worksheet exists but is empty. Its data will appear here when available.</p></div></div> : (isAntBasic || isAntWwan || isAntWireless || isAntPremium) && !editing ? <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5">
            <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE] lg:flex-row">
              <ProjectDetailsFilters mode="ant-phone" projects={rffeProjects} candidates={rffeCandidates} tableQuery={rffeQuery} projectQuery={rffeProjectQuery} designTeams={rffeDesignTeams} productFamilies={rffeProductFamilies} launchYears={rffeLaunchYears} excludedProjects={rffeExcludedProjects} onTableQueryChange={setRffeQuery} onProjectQueryChange={setRffeProjectQuery} onDesignTeamsChange={setRffeDesignTeams} onProductFamiliesChange={setRffeProductFamilies} onLaunchYearsChange={setRffeLaunchYears} onExcludedProjectsChange={setRffeExcludedProjects} />
              {isAntPremium ? <AntPremiumCharts headers={payload.headers} rows={antBasicRows} projects={rffeProjects} /> : isAntWireless ? <AntWirelessCharts headers={payload.headers} rows={antBasicRows} projects={rffeProjects} /> : isAntWwan ? <AntWwanCharts headers={payload.headers} rows={antBasicRows} projects={rffeProjects} /> : <AntBasicCharts headers={payload.headers} rows={antBasicRows} projects={rffeProjects} />}
            </section>
          </div> : isThermal && thermalEntry ? <ThermalMdu30Editor projects={[...new Set([...(payload.thermalProjects ?? []), ...rffeProjects.map(p => p.project)])].sort()} templates={payload.templates ?? []} onCancel={() => setThermalEntry(false)} onSaved={result => { setPayloads(p => ({ ...p, [selectedCategory]: { ...payload, headers: result.headers, rows: [...payload.rows.map(row=>result.headers.map((h)=>row[payload.headers.indexOf(h)]??"")), ...result.rows] } })); setThermalEntry(false); }} /> : (isThermal || charging || isRffe || isMe && view === "details") && !editing ? <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5">
            <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE] lg:flex-row">
              <ProjectDetailsFilters mode={isThermal || charging ? "bb-projects" : isRffe ? "rffe" : selectedCategory === "watch" ? "me-watch" : "me-phone"} projects={rffeProjects} candidates={rffeCandidates} tableQuery={rffeQuery} projectQuery={rffeProjectQuery} designTeams={rffeDesignTeams} productFamilies={rffeProductFamilies} launchYears={rffeLaunchYears} excludedProjects={rffeExcludedProjects} onTableQueryChange={setRffeQuery} onProjectQueryChange={setRffeProjectQuery} onDesignTeamsChange={setRffeDesignTeams} onProductFamiliesChange={setRffeProductFamilies} onLaunchYearsChange={setRffeLaunchYears} onExcludedProjectsChange={setRffeExcludedProjects} />
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{charging && view === "charts" ? <ChargingOverview key={selectedCategory} category={selectedCategory} headers={payload.headers} rows={meRows}/> : isThermal && view === "charts" ? <ThermalMdu30Overview headers={payload.headers} rows={meRows} templates={payload.templates ?? []}/> : detailTable}</div>
            </section>
          </div> : isMe && (meSubtab === "screen" || meSubtab === "energy" || meSubtab === "border") && view === "charts" ? <div className="min-h-0 flex-1 overflow-hidden p-4 lg:p-5">
            <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[18px] border border-black/[0.055] bg-[#FBFCFE] lg:flex-row">
              <ProjectDetailsFilters mode={selectedCategory === "watch" ? "me-watch" : "me-phone"} projects={rffeProjects} candidates={rffeCandidates} tableQuery={rffeQuery} projectQuery={rffeProjectQuery} designTeams={rffeDesignTeams} productFamilies={rffeProductFamilies} launchYears={rffeLaunchYears} excludedProjects={rffeExcludedProjects} onTableQueryChange={setRffeQuery} onProjectQueryChange={setRffeProjectQuery} onDesignTeamsChange={setRffeDesignTeams} onProductFamiliesChange={setRffeProductFamilies} onLaunchYearsChange={setRffeLaunchYears} onExcludedProjectsChange={setRffeExcludedProjects} />
              {meSubtab === "screen" ? <MeScreenToBodyCharts headers={payload.headers} rows={meRows} projects={rffeProjects} watch={selectedCategory === "watch"} /> : meSubtab === "energy" ? <MeEnergyToVolumeCharts headers={payload.headers} rows={meRows} projects={rffeProjects} watch={selectedCategory === "watch"} /> : <MeBorderCharts headers={payload.headers} rows={meRows} projects={rffeProjects} watch={selectedCategory === "watch"} />}
            </section>
          </div> : isRfData && !editing ? <RfConnectivityCharts headers={payload.headers} rows={savedRows} projects={payload.projects ?? []} /> : dataSource === "audio" && !editing ? <AudioCharts key={selectedCategory} headers={payload.headers} rows={savedRows} projects={payload.projects ?? []} phoneSection={selectedCategory === "phone" ? audioSubtab : null} isEarbuds={selectedCategory === "earbuds"} watchMusic={selectedCategory === "watch" && audioSubtab === "music"} watchSpeech={selectedCategory === "watch" && audioSubtab === "speech"} watchHaptic={selectedCategory === "watch" && audioSubtab === "haptic"} isTag={selectedCategory === "tag"} fallback={(rows) => <ChartsView headers={payload.headers} rows={rows} />} /> : isMe && view === "charts" ? <div className="workspace-scroll-region"><MeMetricView headers={payload.headers} rows={savedRows} tab={meSubtab} /></div> : view === "charts" && !isRffe && !editing ? <div className="workspace-scroll-region"><ChartsView headers={payload.headers} rows={savedRows} /></div> : detailTable : <div className="grid min-h-[420px] place-items-center text-[13px] text-[#929CAF]">Data is unavailable.</div>}
        </div>
      </section>
      {payload?.permissions.canEdit && !thermalEntry && !isMe && !antEmpty && <div className="workspace-floating-actions flex items-center gap-2">
        {isThermal && !editing && view === "details" && <button className="rounded-full bg-white px-5 py-3 text-sm font-semibold shadow-sm" onClick={() => setThermalEntry(true)}>New from template</button>}
        {editing && <>{canEditColumns && !isThermal && <motion.button type="button" onClick={() => { setAddPanelOpen(false); setColumnsPanelOpen(true); }} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-transform active:scale-[0.97]"><GearSix size={16} />Columns</motion.button>}{!isThermal && <motion.button type="button" onClick={() => { setColumnsPanelOpen(false); setAddPanelOpen(true); }} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-transform active:scale-[0.97]"><Plus size={16} weight="bold" />Add</motion.button>}<motion.button type="button" onClick={cancelEditing} className="h-12 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-transform active:scale-[0.97]">Cancel</motion.button></>}
        <motion.button type="button" disabled={saving} onClick={editing ? saveEditing : isThermal && view === "charts" ? () => setThermalEntry(true) : beginEditing} className={`flex h-12 items-center gap-2 rounded-full px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-transform active:scale-[0.97] disabled:opacity-60 ${editing ? "bg-[#0B1220]" : "bg-[#2563EB]"}`}>{editing ? <Check size={18} weight="bold" /> : <PencilSimple size={17} weight="bold" />}{saving ? "Saving…" : editing ? "Save" : "Edit"}</motion.button>
      </div>}
      {isMe && payload && <motion.button type="button" onClick={() => setView(view === "charts" ? "details" : "charts")} className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-transform active:scale-[0.97]">{view === "charts" ? <TableIcon size={17} weight="bold" /> : <ChartLineUp size={17} weight="bold" />}{view === "charts" ? "Details" : "Data charts"}</motion.button>}
      <AnimatePresence>{columnsPanelOpen && canEditColumns && <ColumnsPanel columns={columns} onAdd={addColumn} onMove={moveColumn} onRemove={removeColumn} onReorder={reorderColumns} onClose={() => setColumnsPanelOpen(false)} allowAdd={!fixedColumnNames} />}</AnimatePresence>
      <AnimatePresence>{addPanelOpen && payload && (isRfData ? <RfDataAddPanel headers={visibleHeaders} existingRows={draftRows} onClose={() => setAddPanelOpen(false)} onApply={(rows) => { setDraftRows((current) => {
        const next = [...current];
        const projectColumn = visibleHeaders.findIndex((header) => header.trim().toLowerCase() === "project");
        const itemColumn = visibleHeaders.findIndex((header) => ["item", "items"].includes(header.trim().toLowerCase()));
        for (const row of rows) {
          const index = next.findIndex((existing) => existing[projectColumn]?.trim() === row[projectColumn]?.trim() && existing[itemColumn]?.trim() === row[itemColumn]?.trim());
          if (index >= 0) next[index] = row;
          else next.push(row);
        }
        return next;
      }); setAddPanelOpen(false); }} /> : <AddDataPanel category={selected?.label ?? moduleLabel} source={dataSource} categoryId={selectedCategory} headers={visibleHeaders} onClose={() => setAddPanelOpen(false)} onAdd={(row) => { setDraftRows((current) => [...current, visibleHeaders.map((_, column) => row[column] ?? "")]); setAddPanelOpen(false); }} />)}</AnimatePresence>
    </main>
  );
}
