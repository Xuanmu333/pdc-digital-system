"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, Check, DotsSixVertical, GearSix, MagnifyingGlass, PencilSimple, Plus, SlidersHorizontal, SquaresFour, Table as TableIcon, Trash, UploadSimple, X } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import AppleSelect from "@/components/AppleSelect";
import TablePagination from "@/components/TablePagination";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import ComponentStandardOverview from "@/components/ComponentStandardOverview";
import ComponentCardGroup from "@/components/ComponentCardGroup";
import { cardOrderScope, orderedCards } from "@/lib/component-card-order";
import {
  COMPONENT_SHEETS,
  componentAggregateRows,
  componentProjectColumnIndex,
  isComponentProjectHeader,
  type ComponentAggregationConfig,
  type ComponentSheetSlug,
  type ComponentTableData,
} from "@/lib/component-standard";

type ComponentPayload = ComponentTableData & {
  rowIndices?: number[];
  nextOffset?: number | null;
  pages?: number;
  permissions: {
    canEditDetails: boolean;
    canConfigureAggregation: boolean;
    canEditColumns: boolean;
  };
};
type CellChanges = Record<string, string>;
type StructurePanelMode = "columns" | "aggregation" | "detail-aggregation";
type ColumnDraft = { id: string; source: number | null; header: string };
type ComponentView = "aggregated" | "details";

const EMPTY_CONFIG: ComponentAggregationConfig = {
  groupName: "",
  groupBy: [],
  categoryBy: [],
  cardFields: [],
  detailGroupBy: [],
  detailMetric: "count",
  detailMetricField: "",
};
const componentPayloadCache = new Map<ComponentSheetSlug, ComponentPayload>();
const componentPayloadRequests = new Map<ComponentSheetSlug, Promise<ComponentPayload>>();

function columnDrafts(headers: string[]): ColumnDraft[] {
  return headers.map((header, source) => ({ id: `source-${source}`, source, header }));
}

function fetchComponentPayload(slug: ComponentSheetSlug, force = false): Promise<ComponentPayload> {
  if (!force) {
    const cached = componentPayloadCache.get(slug);
    if (cached) return Promise.resolve(cached);
    const pending = componentPayloadRequests.get(slug);
    if (pending) return pending;
  }
  const request = fetch(`/api/component?sheet=${encodeURIComponent(slug)}`, { cache: "no-store" })
    .then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Unable to load component data");
      componentPayloadCache.set(slug, body);
      return body as ComponentPayload;
    })
    .finally(() => componentPayloadRequests.delete(slug));
  componentPayloadRequests.set(slug, request);
  return request;
}

function TabLink({ label, active, onSelect }: { label: string; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative shrink-0 px-4 pb-4 pt-2 text-left outline-none transition-colors active:scale-[0.98] ${active ? "text-[#0B1220]" : "text-[#8794AA] hover:text-[#3D4A63]"}`}
    >
      <span className="block whitespace-nowrap text-[13px] font-semibold">{label}</span>
      {active && <motion.span layoutId="component-page-active" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#0066FF]" transition={{ type: "spring", stiffness: 430, damping: 38 }} />}
    </button>
  );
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

function normalizedHeader(value: string): string {
  return value.replace(/^\uFEFF/, "").normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        value += character;
      }
      continue;
    }
    if (character === '"' && value.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(value);
      value = "";
    } else if (character === "\n" || character === "\r") {
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
      if (character === "\r" && text[index + 1] === "\n") index += 1;
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted value.");
  if (value.length > 0 || row.length > 0) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

function CsvUploadPanel({
  slug,
  headers,
  onImport,
  onClose,
}: {
  slug: ComponentSheetSlug;
  headers: string[];
  onImport: (rows: string[][]) => void;
  onClose: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [matchedHeaders, setMatchedHeaders] = useState<string[]>([]);
  const [unmatchedHeaders, setUnmatchedHeaders] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [projects, setProjects] = useState<string[] | null>(null);
  const [projectError, setProjectError] = useState("");
  const projectColumn = componentProjectColumnIndex(headers);
  const invalidProjects = useMemo(() => {
    if (projectColumn < 0 || !projects) return [];
    const allowed = new Set(projects);
    return [...new Set(rows.map((row) => row[projectColumn]?.trim() ?? "").filter((project) => !allowed.has(project)))];
  }, [projectColumn, projects, rows]);

  useEffect(() => {
    if (projectColumn < 0) return;
    let active = true;
    fetch(`/api/projects?context=component&sheet=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load Roadmap projects");
        if (active) setProjects(Array.isArray(body.projects) ? body.projects.map(String) : []);
      })
      .catch((reason) => {
        if (active) setProjectError(reason instanceof Error ? reason.message : "Unable to load Roadmap projects");
      });
    return () => { active = false; };
  }, [projectColumn, slug]);

  async function selectFile(file: File | undefined) {
    setError("");
    setRows([]);
    setMatchedHeaders([]);
    setUnmatchedHeaders([]);
    setFileName(file?.name ?? "");
    if (!file) return;
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length < 2) throw new Error("The CSV must contain a header row and at least one data row.");
      const csvHeaders = parsed[0].map((header) => header.replace(/^\uFEFF/, "").trim());
      const csvColumnByHeader = new Map<string, number>();
      csvHeaders.forEach((header, index) => {
        const key = normalizedHeader(header);
        if (key && !csvColumnByHeader.has(key)) csvColumnByHeader.set(key, index);
      });
      const currentHeaders = new Map(headers.map((header) => [normalizedHeader(header), header]));
      const matched = headers.filter((header) => csvColumnByHeader.has(normalizedHeader(header)));
      const unmatched = csvHeaders.filter((header) => header && !currentHeaders.has(normalizedHeader(header)));
      if (matched.length === 0) throw new Error("None of the CSV headers match the current Details columns.");
      const mappedRows = parsed.slice(1)
        .filter((source) => source.some((cell) => cell.trim()))
        .map((source) => headers.map((header, column) => {
          const csvColumn = csvColumnByHeader.get(normalizedHeader(header));
          const nextValue = csvColumn === undefined ? "" : source[csvColumn] ?? "";
          return column === projectColumn ? nextValue.trim() : nextValue;
        }));
      if (mappedRows.length === 0) throw new Error("The CSV does not contain any non-empty data rows.");
      setMatchedHeaders(matched);
      setUnmatchedHeaders(unmatched);
      setRows(mappedRows);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to read the CSV file.");
    }
  }

  const waitingForProjects = projectColumn >= 0 && projects === null && !projectError;
  const canImport = rows.length > 0 && !error && !projectError && !waitingForProjects && invalidProjects.length === 0;

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24, scale: 0.985 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.985 }}
      transition={{ type: "spring", bounce: 0, duration: 0.34 }}
      className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(520px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Details</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Upload CSV</h2>
        </div>
        <button type="button" aria-label="Close CSV upload" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <input ref={inputRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void selectFile(file);
        }} />
        <button type="button" onClick={() => inputRef.current?.click()} className="flex min-h-32 w-full flex-col items-center justify-center rounded-[18px] border border-dashed border-[#0066FF]/25 bg-[#F7FAFF] px-5 text-center transition-colors hover:border-[#0066FF]/45 hover:bg-[#F2F7FF]">
          <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-white text-[#1266E8] shadow-[0_8px_20px_-14px_rgba(0,102,255,0.8)]"><UploadSimple size={19} weight="bold" /></span>
          <span className="mt-3 text-[12px] font-semibold text-[#26344E]">{fileName || "Choose a CSV file"}</span>
          <span className="mt-1 text-[10.5px] leading-4 text-[#8A96AA]">The first row must contain column titles matching this Details table.</span>
        </button>

        {error && <p role="alert" className="mt-4 rounded-xl bg-[#FFF4F4] px-3 py-2.5 text-[11px] leading-5 text-[#B4232A]">{error}</p>}
        {projectError && <p role="alert" className="mt-4 rounded-xl bg-[#FFF4F4] px-3 py-2.5 text-[11px] leading-5 text-[#B4232A]">{projectError}</p>}
        {rows.length > 0 && <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-[14px] border border-black/[0.055] bg-white px-3.5 py-3"><p className="text-[10px] uppercase tracking-[0.12em] text-[#8A96AA]">Rows</p><p className="mt-1 text-[18px] font-semibold text-[#172239]">{rows.length}</p></div>
            <div className="rounded-[14px] border border-black/[0.055] bg-white px-3.5 py-3"><p className="text-[10px] uppercase tracking-[0.12em] text-[#8A96AA]">Matched columns</p><p className="mt-1 text-[18px] font-semibold text-[#172239]">{matchedHeaders.length} / {headers.length}</p></div>
          </div>
          {unmatchedHeaders.length > 0 && <div className="rounded-[14px] bg-[#FFF9EC] px-3.5 py-3 text-[11px] leading-5 text-[#80611A]"><span className="font-semibold">Ignored CSV columns:</span> {unmatchedHeaders.join(", ")}</div>}
          {waitingForProjects && <p className="rounded-[14px] bg-[#F3F7FD] px-3.5 py-3 text-[11px] text-[#60708A]">Validating Project values against Roadmap…</p>}
          {invalidProjects.length > 0 && <div className="rounded-[14px] bg-[#FFF4F4] px-3.5 py-3 text-[11px] leading-5 text-[#B4232A]"><span className="font-semibold">Project name error — not found in Roadmap:</span> {" "}{invalidProjects.slice(0, 8).map((value) => value || "(blank)").join(", ")}{invalidProjects.length > 8 ? ` and ${invalidProjects.length - 8} more` : ""}</div>}
          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#8A96AA]">Preview</p>
            <div className="overflow-x-auto rounded-[14px] border border-black/[0.06] bg-white">
              <table className="min-w-full whitespace-nowrap text-left text-[10.5px]">
                <thead className="bg-[#F5F7FA] text-[#60708A]"><tr>{headers.map((header, column) => <th key={`${header}:${column}`} className="border-r border-black/[0.05] px-3 py-2 font-semibold last:border-r-0">{header || `Column ${column + 1}`}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 4).map((row, rowIndex) => <tr key={rowIndex} className="border-t border-black/[0.05]">{headers.map((_, column) => <td key={column} className="max-w-[180px] truncate border-r border-black/[0.04] px-3 py-2 text-[#40506B] last:border-r-0" title={row[column]}>{row[column]}</td>)}</tr>)}</tbody>
              </table>
            </div>
            {rows.length > 4 && <p className="mt-2 text-[10px] text-[#98A3B5]">Previewing 4 of {rows.length} rows.</p>}
          </div>
        </div>}
      </div>
      <footer className="border-t border-black/[0.06] bg-white/80 px-5 py-4 backdrop-blur-xl">
        <button type="button" disabled={!canImport} onClick={() => onImport(rows)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1220] text-[13px] font-semibold text-white transition-transform active:scale-[0.985] disabled:cursor-default disabled:opacity-35"><Plus size={15} weight="bold" />Add {rows.length || ""} rows to Details</button>
        {canImport && <p className="mt-2 text-center text-[10.5px] text-[#8A96AA]">Rows are staged. Select Save to write them to Google Sheets.</p>}
      </footer>
    </motion.aside>
  );
}

function AddRowPanel({
  slug,
  headers,
  values,
  onChange,
  onAdd,
  onClose,
}: {
  slug: ComponentSheetSlug;
  headers: string[];
  values: string[];
  onChange: (column: number, value: string) => void;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [projects, setProjects] = useState<string[] | null>(null);
  const [projectError, setProjectError] = useState("");
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const projectColumn = componentProjectColumnIndex(headers);
  const projectQuery = projectColumn >= 0 ? values[projectColumn] ?? "" : "";
  const filteredProjects = useMemo(
    () => projects?.filter((project) => fuzzyProjectMatch(project, projectQuery)).slice(0, 80) ?? [],
    [projectQuery, projects],
  );
  const projectIsValid = projectColumn < 0 || Boolean(projects?.includes(projectQuery));

  useEffect(() => {
    let active = true;
    fetch(`/api/projects?context=component&sheet=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load Roadmap projects");
        if (active) setProjects(Array.isArray(body.projects) ? body.projects.map(String) : []);
      })
      .catch((reason) => {
        if (active) setProjectError(reason instanceof Error ? reason.message : "Unable to load Roadmap projects");
      });
    return () => { active = false; };
  }, [slug]);

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24, scale: 0.985 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.985 }}
      transition={{ type: "spring", bounce: 0, duration: 0.34 }}
      className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(440px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Details</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Add row</h2>
        </div>
        <button type="button" aria-label="Close add row" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button>
      </header>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (projectIsValid) onAdd();
        }}
      >
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {headers.map((header, column) => {
            const isProject = column === projectColumn;
            return <label key={`${header}:${column}`} className="relative block">
              <span className="mb-1.5 block text-[11px] font-semibold text-[#53617A]">{header || `Column ${column + 1}`}</span>
              <input
                type={isProject ? "search" : "text"}
                autoComplete="off"
                value={values[column] ?? ""}
                onFocus={() => { if (isProject) setProjectPickerOpen(Boolean(projectQuery.trim())); }}
                onChange={(event) => {
                  onChange(column, event.target.value);
                  if (isProject) setProjectPickerOpen(Boolean(event.target.value.trim()));
                }}
                onKeyDown={(event) => {
                  if (!isProject) return;
                  if (event.key === "Escape") setProjectPickerOpen(false);
                  if (event.key === "Enter" && filteredProjects[0]) {
                    event.preventDefault();
                    onChange(column, filteredProjects[0]);
                    setProjectPickerOpen(false);
                  }
                }}
                placeholder={isProject ? (projects ? "Search Roadmap projects" : "Loading Roadmap projects…") : `Enter ${header || `column ${column + 1}`}`}
                className="h-11 w-full rounded-xl border border-black/[0.08] bg-[#F8FAFD] px-3.5 text-[12px] text-[#26344E] outline-none transition focus:border-[#0066FF]/35 focus:bg-white focus:ring-4 focus:ring-[#0066FF]/[0.07]"
              />
              {isProject && projectPickerOpen && Boolean(projectQuery.trim()) && <div className="absolute left-0 right-0 top-[68px] z-20 max-h-[240px] overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.34)]">
                {filteredProjects.length > 0 ? filteredProjects.map((project) => <button
                  key={project}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(column, project);
                    setProjectPickerOpen(false);
                  }}
                  className="block w-full truncate rounded-lg px-3 py-2.5 text-left text-[12px] font-medium text-[#26344E] transition-colors hover:bg-[#F2F6FC] focus-visible:bg-[#F2F6FC] focus-visible:outline-none"
                >{project}</button>) : <p className="px-3 py-4 text-center text-[11px] text-[#8A97AA]">No matching projects</p>}
              </div>}
            </label>;
          })}
          {projectError && <p className="rounded-xl bg-[#FFF4F4] px-3 py-2.5 text-[11px] leading-5 text-[#B4232A]">{projectError}</p>}
        </div>
        <footer className="border-t border-black/[0.06] bg-white/80 px-5 py-4 backdrop-blur-xl">
          <button type="submit" disabled={!projectIsValid || Boolean(projectError)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0B1220] text-[13px] font-semibold text-white transition-transform active:scale-[0.985] disabled:cursor-default disabled:opacity-35"><Plus size={15} weight="bold" />Add row</button>
          {projectColumn >= 0 && projects && !projectIsValid && <p className={`mt-2 text-center text-[10.5px] ${projectQuery.trim() ? "text-[#B4232A]" : "text-[#8A96AA]"}`}>{projectQuery.trim() ? "Project name error — select a project from the Roadmap results." : "Select a Roadmap project."}</p>}
        </footer>
      </form>
    </motion.aside>
  );
}

function ToggleField({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={`flex min-h-10 items-center gap-2 rounded-xl border px-3 text-left text-[12px] font-medium transition-[background-color,border-color,transform,opacity] active:scale-[0.98] disabled:cursor-default disabled:opacity-35 disabled:active:scale-100 ${checked ? "border-[#0066FF]/20 bg-[#0066FF]/[0.07] text-[#0758D5]" : "border-black/[0.06] bg-[#F7F9FC] text-[#53617A] hover:border-black/[0.11] disabled:hover:border-black/[0.06]"}`}
    >
      <span className={`grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border ${checked ? "border-[#0066FF] bg-[#0066FF] text-white" : "border-black/[0.16] bg-white"}`}>
        {checked && <Check size={11} weight="bold" />}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );
}

function DraggableColumnRow({
  column,
  index,
  count,
  protectedColumn,
  onMove,
  onRemove,
}: {
  column: ColumnDraft;
  index: number;
  count: number;
  protectedColumn: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
}) {
  const dragControls = useDragControls();
  return (
    <Reorder.Item
      value={column}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{ scale: 1.018, boxShadow: "0 18px 42px -20px rgba(11,18,32,0.42)" }}
      transition={{ type: "spring", bounce: 0, duration: 0.34 }}
      className="flex min-h-11 items-center gap-1.5 rounded-xl border border-black/[0.06] bg-[#F7F9FC] px-2.5"
    >
      <button
        type="button"
        aria-label={`Drag ${column.header} to reorder`}
        onPointerDown={(event) => dragControls.start(event)}
        className="grid h-8 w-7 shrink-0 touch-none cursor-grab place-items-center rounded-lg text-[#8794AA] transition-colors hover:bg-white hover:text-[#40506B] active:cursor-grabbing"
      >
        <DotsSixVertical size={17} weight="bold" />
      </button>
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[#40506B]">{column.header}</span>
      {protectedColumn && <span className="shrink-0 rounded-full bg-[#E7F0FF] px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.08em] text-[#0758D5]">Key</span>}
      <button type="button" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label={`Move ${column.header} earlier`} className="grid h-7 w-7 place-items-center rounded-full text-[#718098] hover:bg-white disabled:opacity-25"><ArrowUp size={14} weight="bold" /></button>
      <button type="button" disabled={index === count - 1} onClick={() => onMove(index, 1)} aria-label={`Move ${column.header} later`} className="grid h-7 w-7 place-items-center rounded-full text-[#718098] hover:bg-white disabled:opacity-25"><ArrowDown size={14} weight="bold" /></button>
      <button type="button" disabled={protectedColumn} onClick={() => onRemove(index)} aria-label={protectedColumn ? `${column.header} is a protected key column` : `Delete ${column.header}`} className="grid h-7 w-7 place-items-center rounded-full text-[#B4232A] hover:bg-[#FFF0F0] disabled:cursor-not-allowed disabled:text-[#B7C0CE] disabled:hover:bg-transparent"><Trash size={14} /></button>
    </Reorder.Item>
  );
}

function StructurePanel({
  mode,
  headers,
  rows,
  onSave,
  saving,
  saveError,
  columns,
  config,
  onConfig,
  onAddColumn,
  onRemoveColumn,
  onMoveColumn,
  onReorderColumns,
  onClose,
}: {
  mode: StructurePanelMode;
  headers: string[];
  rows: string[][];
  onSave: () => void;
  saving: boolean;
  saveError: string;
  columns: ColumnDraft[];
  config: ComponentAggregationConfig;
  onConfig: (value: ComponentAggregationConfig) => void;
  onAddColumn: (value: string) => void;
  onRemoveColumn: (index: number) => void;
  onMoveColumn: (index: number, direction: -1 | 1) => void;
  onReorderColumns: (columns: ColumnDraft[]) => void;
  onClose: () => void;
}) {
  const [columnName, setColumnName] = useState("");

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function toggleCategory(value: string): string[] {
    if (config.categoryBy.includes(value)) return config.categoryBy.filter((item) => item !== value);
    return config.categoryBy.length < 3 ? [...config.categoryBy, value] : config.categoryBy;
  }

  function addColumn() {
    const value = columnName.trim();
    if (!value) return;
    onAddColumn(value);
    setColumnName("");
  }
  return (
    <motion.aside
      initial={{ opacity: 0, x: 24, scale: 0.985 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.985 }}
      transition={{ type: "spring", bounce: 0, duration: 0.34 }}
      className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(420px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl"
    >
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">{mode === "columns" ? "Structure" : "Aggregation"}</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">{mode === "columns" ? "Columns" : mode === "aggregation" ? "Aggregated view" : "Aggregate table"}</h2>
        </div>
        <button type="button" aria-label="Close structure settings" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button>
      </header>
      <div className="flex-1 overflow-y-auto px-5 py-5">
        {mode === "columns" && <>
        <section>
          <h3 className="text-[12px] font-semibold text-[#34425B]">Add column</h3>
          <div className="mt-2 flex gap-2">
            <input
              value={columnName}
              onChange={(event) => setColumnName(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addColumn(); } }}
              placeholder="New column name"
              className="h-11 min-w-0 flex-1 rounded-xl border border-black/[0.08] bg-white px-3 text-[13px] outline-none transition-shadow focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.07]"
            />
            <button type="button" onClick={addColumn} disabled={!columnName.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#0B1220] text-white transition-transform active:scale-[0.95] disabled:cursor-default disabled:opacity-30" aria-label="Add column"><Plus size={17} weight="bold" /></button>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-[#8A96AA]">Add as many columns as needed, then save the page once.</p>
        </section>
        <section className="mt-7 border-t border-black/[0.06] pt-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Column order</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Drag a handle to reorder columns, or use the arrow buttons. Their data moves with them.</p>
          <Reorder.Group axis="y" values={columns} onReorder={onReorderColumns} className="mt-3 space-y-2">
            {columns.map((column, index) => <DraggableColumnRow key={column.id} column={column} index={index} count={columns.length} protectedColumn={isComponentProjectHeader(column.header)} onMove={onMoveColumn} onRemove={onRemoveColumn} />)}
          </Reorder.Group>
        </section>
        </>}
        {mode === "aggregation" && <>
        <section className="mb-6 space-y-3 border-b border-black/[0.06] pb-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Exclude entries</h3>
          <p className="text-[11px] leading-5 text-[#78859A]">Choose fields, then select the values to leave out of cards and their totals. Details stays unchanged.</p>
          <AppleMultiSelect ariaLabel="Exclusion fields" emptyLabel="Choose fields" summaryPrefix="Fields"
            values={(config.exclusions ?? []).map(rule => rule.field)}
            options={[...new Set(headers.filter(Boolean))].map(value => ({ value, label: value }))}
            onChange={fields => onConfig({ ...config, exclusions: fields.map(field => config.exclusions?.find(rule => rule.field === field) ?? { field, values: [] }) })} />
          {config.exclusions?.map(rule => {
            const col = headers.indexOf(rule.field);
            const options = [...new Set([...rule.values, ...rows.map(row => (row[col] ?? "").trim())])].sort((a,b) => a.localeCompare(b));
            return <div key={rule.field}>
              <p className="mb-1 text-[11px] font-medium text-[#53617A]">{rule.field}</p>
              <AppleMultiSelect ariaLabel={`Exclude values for ${rule.field}`} emptyLabel="None excluded"
                values={rule.values} options={options.map(value => ({ value, label: value || "(Blank)" }))}
                onChange={values => onConfig({ ...config, exclusions: config.exclusions?.map(r => r.field === rule.field ? { ...r, values } : r) })} />
            </div>;
          })}
        </section>
        <section>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[12px] font-semibold text-[#34425B]">Classify cards by</h3>
            <span className="text-[10.5px] font-semibold tabular-nums text-[#7D8AA1]">{config.categoryBy.length} / 3 selected</span>
          </div>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Choose up to three table columns. Their combined values will divide the cards into separate sections.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {headers.filter(Boolean).map((header) => {
              const checked = config.categoryBy.includes(header);
              return <ToggleField key={header} label={header} checked={checked} disabled={!checked && config.categoryBy.length >= 3} onChange={() => onConfig({ ...config, categoryBy: toggleCategory(header) })} />;
            })}
          </div>
        </section>
        <section className="mt-7 border-t border-black/[0.06] pt-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Create cards by</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Choose the column values used to generate the individual cards.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {headers.filter(Boolean).map((header) => <ToggleField key={header} label={header} checked={config.groupBy.includes(header)} onChange={() => onConfig({ ...config, groupBy: toggle(config.groupBy, header) })} />)}
          </div>
        </section>
        <section className="mt-7 border-t border-black/[0.06] pt-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Information on cards</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Choose the fields shown inside every aggregated card.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {headers.filter(Boolean).map((header) => <ToggleField key={header} label={header} checked={config.cardFields.includes(header)} onChange={() => onConfig({ ...config, cardFields: toggle(config.cardFields, header) })} />)}
          </div>
        </section>
        </>}
        {mode === "detail-aggregation" && <>
        <section>
          <h3 className="text-[12px] font-semibold text-[#34425B]">Group aggregate table by</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Choose one or more columns used to group the rows behind a selected card.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {headers.filter(Boolean).map((header) => <ToggleField key={header} label={header} checked={config.detailGroupBy.includes(header)} onChange={() => onConfig({ ...config, detailGroupBy: toggle(config.detailGroupBy, header) })} />)}
          </div>
        </section>
        <section className="mt-7 border-t border-black/[0.06] pt-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Aggregation method</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Choose how the grouped rows are summarized.</p>
          <div className="mt-3">
            <AppleSelect
              value={config.detailMetric}
              onChange={(value) => onConfig({ ...config, detailMetric: value as ComponentAggregationConfig["detailMetric"] })}
              ariaLabel="Select aggregate table method"
              options={[
                { value: "count", label: "Row count" },
                { value: "distinct", label: "Distinct count" },
                { value: "average", label: "Average" },
                { value: "sum", label: "Sum" },
              ]}
            />
          </div>
        </section>
        {config.detailMetric !== "count" && <section className="mt-7 border-t border-black/[0.06] pt-6">
          <h3 className="text-[12px] font-semibold text-[#34425B]">Metric column</h3>
          <p className="mt-1 text-[11px] leading-5 text-[#8A96AA]">Select the column used by this aggregation method.</p>
          <div className="mt-3">
            <AppleSelect
              value={config.detailMetricField}
              onChange={(value) => onConfig({ ...config, detailMetricField: value })}
              ariaLabel="Select aggregate table metric column"
              options={[{ value: "", label: "Select a column" }, ...headers.filter(Boolean).map((header) => ({ value: header, label: header }))]}
            />
          </div>
        </section>}
        </>}
      </div>
      {mode === "aggregation" && <footer className="flex items-center justify-end gap-3 border-t border-black/[0.06] px-5 py-3">
        {saveError && <span role="alert" className="text-xs text-red-700">{saveError}</span>}
        <button type="button" disabled={saving} onClick={onSave} className="rounded-xl bg-[#0B1220] px-5 py-2 text-[13px] font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
      </footer>}
    </motion.aside>
  );
}

function aggregationKey(row: string[], headers: string[], groupBy: string[]): string {
  const indexes = new Map(headers.map((header, index) => [header, index]));
  return groupBy.map((field) => row[indexes.get(field) ?? -1]?.trim() || "Unspecified").join(" · ");
}

function categoryKey(row: string[], headers: string[], categoryBy: string[]): string {
  if (categoryBy.length === 0) return "";
  return categoryBy.map((field) => {
    const index = headers.indexOf(field);
    return row[index]?.trim() || "Uncategorized";
  }).join(" · ");
}

function AggregationCards({
  data,
  headers,
  config,
  editing,
  onReorder,
  onSelect,
}: {
  data: string[][];
  headers: string[];
  config: ComponentAggregationConfig;
  editing: boolean;
  onReorder: (scope: string, keys: string[]) => void;
  onSelect: (category: string, card: string) => void;
}) {
  const sections = useMemo(() => {
    if (config.groupBy.length === 0) return [];
    const indexes = new Map(headers.map((header, index) => [header, index]));
    const groupedSections = new Map<string, Map<string, string[][]>>();
    data.forEach((row) => {
      if (row.every((value) => !value.trim())) return;
      const category = categoryKey(row, headers, config.categoryBy);
      const card = aggregationKey(row, headers, config.groupBy);
      const cards = groupedSections.get(category) ?? new Map<string, string[][]>();
      cards.set(card, [...(cards.get(card) ?? []), row]);
      groupedSections.set(category, cards);
    });
    return [...groupedSections.entries()].map(([category, cards]) => ({
      category,
      cards: [...cards.entries()].map(([key, rows]) => ({
        key,
        values: config.cardFields.map((field) => {
          const index = indexes.get(field) ?? -1;
          const distinctValues = new Set(rows.map((row) => row[index]?.trim()).filter(Boolean));
          return { field, count: distinctValues.size };
        }),
      })),
    }));
  }, [config, data, headers]);

  if (config.groupBy.length === 0) return null;
  return (
    <section className="mb-5">
      <div className="space-y-7">
        {sections.map((section) => <section key={section.category || "all"}>
          {config.categoryBy.length > 0 && <div className="mb-3 flex items-end gap-2 border-b border-black/[0.055] pb-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#7D8AA1]">{config.categoryBy.join(" · ")}</p>
            <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#172238]">{section.category}</h3>
          </div>}
          <ComponentCardGroup editing={editing}
            onSelect={key => onSelect(section.category, key)}
            onReorder={keys => onReorder(cardOrderScope(config, section.category), keys)}
            cards={orderedCards(section.cards, config.cardOrder?.[cardOrderScope(config, section.category)]).map(card => ({ key: card.key, content: <>
                <h3 className="text-[14px] font-semibold leading-5 text-[#172238]">{card.key}</h3>
                {card.values.length > 0 && <dl className="mt-4 space-y-2.5">{card.values.map((item) => <div key={item.field} className="flex items-center justify-between gap-4"><dt className="text-[11px] text-[#8A96AA]">{item.field}</dt><dd className="text-right text-[11px] font-semibold tabular-nums text-[#40506B]">{item.count}</dd></div>)}</dl>}
            </> }))} />
        </section>)}
      </div>
    </section>
  );
}

type CardSelection = { category: string; card: string };

function numericValue(value: string): number | null {
  const parsed = Number(value.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function AggregateTableSheet({
  selection,
  data,
  headers,
  config,
  onClose,
}: {
  selection: CardSelection;
  data: string[][];
  headers: string[];
  config: ComponentAggregationConfig;
  onClose: () => void;
}) {
  const rows = useMemo(() => data.filter((row) => (
    categoryKey(row, headers, config.categoryBy) === selection.category
    && aggregationKey(row, headers, config.groupBy) === selection.card
  )), [config.categoryBy, config.groupBy, data, headers, selection]);
  const groupedRows = useMemo(() => {
    const indexes = new Map(headers.map((header, index) => [header, index]));
    const groups = new Map<string, { labels: string[]; rows: string[][] }>();
    rows.forEach((row) => {
      const labels = config.detailGroupBy.map((field) => row[indexes.get(field) ?? -1]?.trim() || "Unspecified");
      const key = JSON.stringify(labels);
      const group = groups.get(key) ?? { labels, rows: [] };
      group.rows.push(row);
      groups.set(key, group);
    });
    return [...groups.values()].map((group) => {
      const metricIndex = indexes.get(config.detailMetricField) ?? -1;
      const values = group.rows.map((row) => row[metricIndex]?.trim() ?? "").filter(Boolean);
      const numeric = values.map(numericValue).filter((value): value is number => value !== null);
      let metric: string | number = group.rows.length;
      if (config.detailMetric === "distinct") metric = new Set(values).size;
      if (config.detailMetric === "sum") metric = numeric.reduce((sum, value) => sum + value, 0);
      if (config.detailMetric === "average") metric = numeric.length > 0 ? numeric.reduce((sum, value) => sum + value, 0) / numeric.length : "—";
      return { ...group, metric };
    });
  }, [config.detailGroupBy, config.detailMetric, config.detailMetricField, headers, rows]);
  const metricLabel = config.detailMetric === "count"
    ? "Row count"
    : `${config.detailMetric === "distinct" ? "Distinct count" : config.detailMetric === "average" ? "Average" : "Sum"} · ${config.detailMetricField || "Not selected"}`;

  return (
    <motion.div className="fixed inset-0 z-[80] flex items-end bg-[#0B1220]/18 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={`Aggregate details for ${selection.card}`}
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 360, damping: 36 }}
        className="flex h-[min(72vh,760px)] w-full flex-col overflow-hidden rounded-t-[30px] border border-white/70 bg-white/94 shadow-[0_-28px_90px_-32px_rgba(11,18,32,0.5)] backdrop-blur-2xl"
      >
        <div className="flex justify-center pb-1 pt-2.5"><span className="h-1.5 w-11 rounded-full bg-[#CBD2DD]" /></div>
        <header className="flex items-center justify-between border-b border-black/[0.06] px-6 pb-4 pt-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">Aggregated detail</p>
            <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0B1220]">{selection.card}</h2>
            {selection.category && <p className="mt-1 text-[11px] text-[#7A88A0]">{config.categoryBy.join(" · ")}: {selection.category}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close aggregate table" className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[#EEF2F7] text-[#53617A] transition-transform active:scale-[0.9]"><X size={17} weight="bold" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto p-5 sm:p-6">
          <table className="w-full min-w-[620px] border-separate border-spacing-0 overflow-hidden rounded-2xl border border-black/[0.07] text-left">
            <thead className="sticky top-0 z-10 bg-[#F7F9FC]">
              <tr>
                {config.detailGroupBy.length === 0 && <th className="border-b border-black/[0.07] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">Group</th>}
                {config.detailGroupBy.map((field) => <th key={field} className="border-b border-black/[0.07] px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">{field}</th>)}
                <th className="border-b border-black/[0.07] px-4 py-3 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">{metricLabel}</th>
              </tr>
            </thead>
            <tbody>
              {groupedRows.map((group, index) => <tr key={`${JSON.stringify(group.labels)}:${index}`} className="hover:bg-[#FAFBFD]">
                {config.detailGroupBy.length === 0 && <td className="border-b border-black/[0.055] px-4 py-3 text-[11px] font-semibold text-[#26344E]">All matching rows</td>}
                {group.labels.map((label, labelIndex) => <td key={`${label}:${labelIndex}`} className="border-b border-black/[0.055] px-4 py-3 text-[11px] text-[#40506B]">{label}</td>)}
                <td className="border-b border-black/[0.055] px-4 py-3 text-center text-[11px] font-semibold tabular-nums text-[#26344E]">{typeof group.metric === "number" ? Number(group.metric.toFixed(2)).toLocaleString() : group.metric}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </motion.section>
    </motion.div>
  );
}

function ComponentTable({
  slug,
  view,
  editing,
  onEditingChange,
}: {
  slug: ComponentSheetSlug;
  view: ComponentView;
  editing: boolean;
  onEditingChange: (value: boolean) => void;
}) {
  const cachedPayload = view === "aggregated" ? componentPayloadCache.get(slug) ?? null : null;
  const [payload, setPayload] = useState<ComponentPayload | null>(cachedPayload);
  const [loading, setLoading] = useState(!cachedPayload);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [cellChanges, setCellChanges] = useState<CellChanges>({});
  const [columns, setColumns] = useState<ColumnDraft[]>([]);
  const [configDraft, setConfigDraft] = useState<ComponentAggregationConfig>(EMPTY_CONFIG);
  const [structureMode, setStructureMode] = useState<StructurePanelMode | null>(null);
  const [selectedCard, setSelectedCard] = useState<CardSelection | null>(null);
  const [columnFilters, setColumnFilters] = useState<Record<number, string>>({});
  const [offsets, setOffsets] = useState([0]);
  const [refresh, setRefresh] = useState(0);
  const [filteringColumn, setFilteringColumn] = useState<number | null>(null);
  const [addRowOpen, setAddRowOpen] = useState(false);
  const [addRowValues, setAddRowValues] = useState<string[]>([]);
  const [csvUploadOpen, setCsvUploadOpen] = useState(false);
  const [appendedRows, setAppendedRows] = useState<string[][]>([]);
  const nextColumnId = useRef(0);

  const offset = offsets.at(-1) ?? 0;
  const detailQuery = new URLSearchParams({sheet:slug,view:"details",offset:String(offset)});
  Object.entries(columnFilters).forEach(([c,q])=>{if(q.trim()) detailQuery.set("col."+c,q.trim());});
  const detailsUrl = "/api/component?"+detailQuery;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const run = () => {
    setLoading(true);
    const request = view === "aggregated" ? fetchComponentPayload(slug) : fetch(detailsUrl,{cache:"no-store",signal:controller.signal}).then(async response => {
      const body = await response.json();
      if (!response.ok) throw Error(body.error ?? "Unable to load details");
      return body as ComponentPayload;
    });
    request
      .then((body) => {
        if (!active) return;
        setPayload(body);
        setColumns(columnDrafts(body.headers));
        setConfigDraft(body.config ?? EMPTY_CONFIG);
        setError("");
      })
      .catch((reason) => {
        if (active) { setPayload(null); setError(reason instanceof Error ? reason.message : "Unable to load component data"); }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    };
    const timer = view === "details" ? window.setTimeout(run,detailsUrl.includes("col.") ? 220 : 0) : undefined;
    if (view === "aggregated") run();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [slug,view,detailsUrl,refresh]);

  function changeFilter(column:number, value:string) {
    if ((columnFilters[column] ?? "").trim() !== value.trim() || offset !== 0) setLoading(true);
    setOffsets([0]);
    setColumnFilters(current=>({...current,[column]:value}));
  }

  const exclusions = editing ? configDraft.exclusions : payload?.config.exclusions;
  const aggregateRows = useMemo(() => payload && view === "aggregated" ? componentAggregateRows(payload.headers,payload.rows,exclusions) : [], [payload,view,exclusions]);

  const visibleHeaders = columns.map((column) => column.header);
  const isStandardNameColumn = (column: number) => visibleHeaders[column]?.trim().toLowerCase() === "standard name";
  const displayedRows = (view === "details" ? payload?.rows ?? [] : []).map((row,i) => {
    const sourceRow = payload?.rowIndices?.[i] ?? i;
    return {
    sourceRow,
    values: columns.map((column, columnIndex) => {
      const key = `${sourceRow}:${columnIndex}`;
      return key in cellChanges ? cellChanges[key] : column.source === null ? "" : row[column.source] ?? "";
    }),
  };}).concat(editing ? appendedRows.map((row, index) => ({
    sourceRow: -index-1,
    values: columns.map((_, column) => row[column] ?? ""),
  })) : []);

  function cancel() {
    onEditingChange(false);
    setCellChanges({});
    setColumns(columnDrafts(payload?.headers ?? []));
    setConfigDraft(payload?.config ?? EMPTY_CONFIG);
    setStructureMode(null);
    setAddRowOpen(false);
    setAddRowValues([]);
    setCsvUploadOpen(false);
    setAppendedRows([]);
  }

  function stageAddedRow() {
    if (!payload) return;
    setAppendedRows((current) => [...current, visibleHeaders.map((_, column) => addRowValues[column] ?? "")]);
    setAddRowOpen(false);
    setAddRowValues([]);
  }

  function renameHeader(column: number, nextValue: string) {
    const previousValue = columns[column]?.header;
    if (previousValue && isComponentProjectHeader(previousValue)) return;
    setColumns((current) => current.map((item, index) => index === column ? { ...item, header: nextValue } : item));
    if (!previousValue || previousValue === nextValue) return;
    setConfigDraft((current) => ({
      ...current,
      groupBy: current.groupBy.map((value) => value === previousValue ? nextValue : value),
      exclusions: current.exclusions?.map(rule => rule.field === previousValue ? { ...rule, field: nextValue } : rule),
      categoryBy: current.categoryBy.map((value) => value === previousValue ? nextValue : value),
      cardFields: current.cardFields.map((value) => value === previousValue ? nextValue : value),
      detailGroupBy: current.detailGroupBy.map((value) => value === previousValue ? nextValue : value),
      detailMetricField: current.detailMetricField === previousValue ? nextValue : current.detailMetricField,
    }));
  }

  function remapCellColumns(mapColumn: (column: number) => number | null) {
    setCellChanges((current) => Object.fromEntries(Object.entries(current).flatMap(([key, value]) => {
      const [row, column] = key.split(":").map(Number);
      const nextColumn = mapColumn(column);
      return nextColumn === null ? [] : [[`${row}:${nextColumn}`, value]];
    })));
    setAppendedRows((current) => current.map((row) => {
      const next: string[] = [];
      row.forEach((value, column) => {
        const nextColumn = mapColumn(column);
        if (nextColumn !== null) next[nextColumn] = value;
      });
      return next;
    }));
  }

  function moveColumn(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= columns.length) return;
    setColumns((current) => {
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
    remapCellColumns((column) => column === index ? nextIndex : column === nextIndex ? index : column);
  }

  function reorderColumns(nextColumns: ColumnDraft[]) {
    const nextIndexById = new Map(nextColumns.map((column, index) => [column.id, index]));
    setColumns(nextColumns);
    remapCellColumns((column) => {
      const id = columns[column]?.id;
      return id === undefined ? null : nextIndexById.get(id) ?? null;
    });
  }

  function removeColumn(index: number) {
    const removed = columns[index];
    if (!removed) return;
    if (isComponentProjectHeader(removed.header)) return;
    setColumns((current) => current.filter((_, column) => column !== index));
    remapCellColumns((column) => column === index ? null : column > index ? column - 1 : column);
    setConfigDraft((current) => ({
      ...current,
      groupBy: current.groupBy.filter((value) => value !== removed.header),
      exclusions: current.exclusions?.filter(rule => rule.field !== removed.header),
      categoryBy: current.categoryBy.filter((value) => value !== removed.header),
      cardFields: current.cardFields.filter((value) => value !== removed.header),
      detailGroupBy: current.detailGroupBy.filter((value) => value !== removed.header),
      detailMetricField: current.detailMetricField === removed.header ? "" : current.detailMetricField,
    }));
  }

  async function save() {
    if (!payload) return;
    const cells = Object.entries(cellChanges).map(([key, value]) => {
      const [row, column] = key.split(":").map(Number);
      return { row, column, value };
    });
    const layoutChanged = columns.length !== payload.headers.length || columns.some((column, index) => column.source !== index || column.header !== payload.headers[index]);
    const configChanged = JSON.stringify(configDraft) !== JSON.stringify(payload.config);
    if (cells.length === 0 && appendedRows.length === 0 && !layoutChanged && !configChanged) {
      cancel();
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/component", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sheet: slug,
          revision: payload.revision,
          cells,
          rowsToAppend: appendedRows,
          columnLayout: layoutChanged ? columns.map(({ source, header }) => ({ source, header })) : undefined,
          config: configChanged ? { ...configDraft, groupName: "" } : undefined,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Save failed");
      onEditingChange(false);
      setCellChanges({});
      setStructureMode(null);
      setAddRowOpen(false);
      setAddRowValues([]);
      setCsvUploadOpen(false);
      setAppendedRows([]);
      componentPayloadCache.delete(slug);
      setLoading(true);
      setOffsets([0]);
      setColumnFilters({});
      setRefresh(v=>v+1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  const canEditCurrentView = view === "details"
    ? Boolean(payload?.permissions.canEditDetails || payload?.permissions.canEditColumns)
    : Boolean(payload?.permissions.canConfigureAggregation);
  const canOpenStructureMode = structureMode === "columns"
    ? Boolean(payload?.permissions.canEditColumns)
    : Boolean(payload?.permissions.canConfigureAggregation);

  return (
    <>
      {view === "aggregated" ? <div>
        {!loading && payload && aggregateRows.length === 0 && payload.rows.length > 0 && <p role="status" className="py-6 text-center text-xs text-slate-500">No entries match the card settings.</p>}
        {error && <div role="alert" className="mb-4 rounded-xl border border-[#E5484D]/20 bg-[#FFF4F4] px-4 py-3 text-[12px] text-[#B4232A]">{error}</div>}
        {loading ? <div className="grid min-h-[390px] place-items-center text-[13px] text-[#929CAF]">Loading cards…</div> : payload ? <AggregationCards data={aggregateRows} headers={payload.headers} config={editing ? configDraft : payload.config} editing={editing && payload.permissions.canConfigureAggregation && !saving} onReorder={(scope, keys) => { if (editing && payload.permissions.canConfigureAggregation && !saving) setConfigDraft(current => ({ ...current, cardOrder: { ...current.cardOrder, [scope]: keys } })); }} onSelect={(category, card) => { if (!editing) setSelectedCard({ category, card }); }} /> : <div className="grid min-h-[390px] place-items-center px-8 text-center text-[13px] leading-6 text-[#7A88A0]">The Google Sheet is not available to the application service account.</div>}
      </div> : <div>
      <section className="overflow-hidden rounded-[17px] border border-black/[0.055] bg-[#FCFDFE]">
        {error && <div role="alert" className="mx-5 mt-4 rounded-xl border border-[#E5484D]/20 bg-[#FFF4F4] px-4 py-3 text-[12px] text-[#B4232A]">{error}</div>}
        {loading && !payload ? <div className="grid min-h-[390px] place-items-center text-[13px] text-[#929CAF]">Loading table…</div> : !payload ? <div className="grid min-h-[390px] place-items-center px-8 text-center text-[13px] leading-6 text-[#7A88A0]">The Google Sheet is not available to the application service account.</div> : visibleHeaders.length === 0 && !editing ? <div className="grid min-h-[390px] place-items-center px-8 text-center"><div><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#F0F4FA] text-[#718098]"><Plus size={21} /></div><p className="mt-4 text-[14px] font-medium text-[#40506B]">No columns yet</p><p className="mt-1 text-[12px] text-[#929CAF]">A header editor can add the first column.</p></div></div> : (
          <div className="relative">
          <div className="max-h-[calc(100dvh-260px)] min-h-[120px] overflow-auto overscroll-contain [scrollbar-color:#AAB4C3_transparent] [scrollbar-width:thin]">
            <table className="min-w-full border-separate border-spacing-0 text-center align-middle">
              <thead className="sticky top-0 z-20 bg-white/90 shadow-[0_8px_18px_-18px_rgba(11,18,32,0.65)] backdrop-blur-xl">
                <tr>{visibleHeaders.map((header, column) => {
                  const filterValue = columnFilters[column] ?? "";
                  return <th key={columns[column]?.id ?? `${column}:${header}`} className={`${isStandardNameColumn(column) ? "w-auto min-w-[300px] max-w-none" : "w-[150px] min-w-[150px] max-w-[150px]"} border-b border-r border-black/[0.055] bg-white/90 px-2 py-2 backdrop-blur-xl last:border-r-0`}>
                    {editing && payload.permissions.canEditColumns && !isComponentProjectHeader(header) ? <input value={header} onChange={(event) => renameHeader(column, event.target.value)} className="h-8 w-full rounded-lg bg-[#F3F6FA] px-2 text-center text-[10.5px] font-semibold text-[#34425B] outline-none focus:bg-white focus:ring-2 focus:ring-[#0066FF]/20" /> : editing ? (
                      <span className={`${isStandardNameColumn(column) ? "whitespace-nowrap" : "truncate"} block text-[10.5px] font-semibold leading-4 text-[#53617A]`} title={header}>{header}</span>
                    ) : filteringColumn === column ? (
                      <div className="flex h-7 items-center rounded-lg border border-[#0066FF]/25 bg-white px-2 shadow-[0_4px_14px_-10px_rgba(0,102,255,0.7)] ring-2 ring-[#0066FF]/[0.06]">
                        <MagnifyingGlass size={13} className="shrink-0 text-[#4871B7]" />
                        <input
                          autoFocus
                          value={filterValue}
                          maxLength={500}
                          onChange={(event) => changeFilter(column,event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape" || event.key === "Enter") setFilteringColumn(null);
                          }}
                          aria-label={`Search ${header || `column ${column + 1}`}`}
                          placeholder="Search"
                          className="min-w-0 flex-1 bg-transparent px-1.5 text-[10.5px] font-medium text-[#34425B] outline-none placeholder:text-[#A4AEC0]"
                        />
                        <button
                          type="button"
                          aria-label={`Clear ${header || `column ${column + 1}`} filter`}
                          onClick={() => {
                            changeFilter(column,"");
                            setFilteringColumn(null);
                          }}
                          className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[#7B879B] transition-colors hover:bg-[#EEF2F8] active:scale-[0.94]"
                        >
                          <X size={11} weight="bold" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex min-w-0 items-center justify-center gap-1">
                        <span className={`${isStandardNameColumn(column) ? "whitespace-nowrap" : "min-w-0 truncate"} block text-[10.5px] font-semibold leading-4 text-[#53617A]`} title={header}>{header}</span>
                        <button
                          type="button"
                          aria-label={`Filter ${header || `column ${column + 1}`}`}
                          onClick={() => setFilteringColumn(column)}
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] active:scale-[0.92] ${filterValue ? "bg-[#E7F0FF] text-[#0758D5]" : "text-[#98A3B5] hover:bg-[#F0F3F8] hover:text-[#53617A]"}`}
                        >
                          <MagnifyingGlass size={12} weight={filterValue ? "bold" : "regular"} />
                        </button>
                      </div>
                    )}
                  </th>;
                })}</tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={Math.max(1,visibleHeaders.length)} className="h-24 text-xs text-slate-500">Loading rows…</td></tr>}
                {!loading && displayedRows.map(({ sourceRow, values }) => <tr key={sourceRow}>{values.map((value, column) => <td key={column} className="h-[54px] border-b border-r border-black/[0.045] px-2 last:border-r-0">{editing && payload.permissions.canEditDetails ? <input value={value} onChange={(event) => {
                  if (sourceRow >= 0) {
                    setCellChanges((current) => ({ ...current, [`${sourceRow}:${column}`]: event.target.value }));
                  } else {
                    const appendedRow = -sourceRow-1;
                    setAppendedRows((current) => current.map((row, rowIndex) => rowIndex === appendedRow ? visibleHeaders.map((_, columnIndex) => columnIndex === column ? event.target.value : row[columnIndex] ?? "") : row));
                  }
                }} className={`${isStandardNameColumn(column) ? "min-w-[300px] whitespace-nowrap" : "min-w-[145px]"} h-10 w-full bg-transparent px-2 text-center text-[12px] text-[#26344E] outline-none placeholder:text-[#B2BAC8] focus:bg-[#F5F8FC]`} /> : <span className={`${isStandardNameColumn(column) ? "whitespace-nowrap" : "max-w-[260px] truncate"} block px-2 text-[12px] text-[#40506B]`} title={value}>{value}</span>}</td>)}</tr>)}
                {!loading && !editing && displayedRows.length === 0 && <tr><td colSpan={Math.max(visibleHeaders.length, 1)} className="h-28 px-4 text-center text-[12px] text-[#8A96AA]">No matching results</td></tr>}
              </tbody>
            </table>
          </div>
          <TablePagination label="Details pagination" page={offsets.length} pages={payload.pages}
            canPrevious={!loading && !editing && offsets.length>1} canNext={!loading && !editing && payload.nextOffset!=null}
            onPrevious={()=>{setLoading(true);setOffsets(stack=>stack.slice(0,-1));}}
            onNext={()=>{if(payload.nextOffset!=null){setLoading(true);setOffsets(stack=>[...stack,payload.nextOffset!]);}}}/>
          </div>
        )}
      </section>
      </div>}
      {!loading && canEditCurrentView && <div className="workspace-floating-actions flex items-center gap-2">
        {editing && view === "details" && payload?.permissions.canEditDetails && <motion.button type="button" onClick={() => {
          setAddRowValues(visibleHeaders.map(() => ""));
          setAddRowOpen(true);
          setCsvUploadOpen(false);
          setStructureMode(null);
        }} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><Plus size={16} weight="bold" />Add row</motion.button>}
        {editing && view === "details" && payload?.permissions.canEditDetails && <motion.button type="button" onClick={() => {
          setCsvUploadOpen(true);
          setAddRowOpen(false);
          setStructureMode(null);
        }} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><UploadSimple size={16} weight="bold" />Upload CSV</motion.button>}
        {editing && <>
          {view === "details" && payload?.permissions.canEditColumns && <motion.button type="button" onClick={() => {
            setAddRowOpen(false);
            setCsvUploadOpen(false);
            setStructureMode("columns");
          }} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><GearSix size={16} />Columns</motion.button>}
          {view === "aggregated" && payload?.permissions.canConfigureAggregation && <>
            <motion.button type="button" onClick={() => setStructureMode("aggregation")} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><SlidersHorizontal size={16} />Cards</motion.button>
            <motion.button type="button" onClick={() => setStructureMode("detail-aggregation")} className="inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5"><GearSix size={16} />Aggregate table</motion.button>
          </>}
        </>}
        {editing && <motion.button type="button" disabled={saving} onClick={cancel} className="h-12 rounded-full bg-white px-5 text-[13.5px] font-semibold text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-50">Cancel</motion.button>}
        <motion.button
          type="button"
          disabled={saving}
          onClick={() => {
            if (editing) void save();
            else {
              setFilteringColumn(null);
              setAddRowOpen(false);
              setAddRowValues([]);
              setCsvUploadOpen(false);
              setAppendedRows([]);
              onEditingChange(true);
            }
          }}
          className={`flex h-12 items-center gap-2 rounded-full px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-all duration-200 hover:-translate-y-0.5 disabled:opacity-60 ${editing ? "bg-[#0B1220] hover:bg-[#1F2937]" : "bg-[#2563EB] hover:bg-[#1d4ed8]"}`}
        >
          {editing ? <Check size={15} weight="bold" /> : <PencilSimple size={15} weight="bold" />}
          {saving ? "Saving…" : editing ? "Save" : "Edit"}
        </motion.button>
      </div>}
      <AnimatePresence>{structureMode && canOpenStructureMode && <StructurePanel
        mode={structureMode}
        rows={payload?.rows ?? []}
        onSave={() => void save()}
        saving={saving}
        saveError={error}
        headers={visibleHeaders}
        columns={columns}
        config={configDraft}
        onConfig={setConfigDraft}
        onAddColumn={(value) => setColumns((current) => current.some((column) => column.header === value) ? current : [...current, { id: `new-${nextColumnId.current++}`, source: null, header: value }])}
        onRemoveColumn={removeColumn}
        onMoveColumn={moveColumn}
        onReorderColumns={reorderColumns}
        onClose={() => setStructureMode(null)}
      />}</AnimatePresence>
      <AnimatePresence>{addRowOpen && payload?.permissions.canEditDetails && <AddRowPanel
        slug={slug}
        headers={visibleHeaders}
        values={addRowValues}
        onChange={(column, value) => setAddRowValues((current) => current.map((item, index) => index === column ? value : item))}
        onAdd={stageAddedRow}
        onClose={() => setAddRowOpen(false)}
      />}</AnimatePresence>
      <AnimatePresence>{csvUploadOpen && payload?.permissions.canEditDetails && <CsvUploadPanel
        slug={slug}
        headers={visibleHeaders}
        onImport={(rows) => {
          setAppendedRows((current) => [...current, ...rows]);
          setCsvUploadOpen(false);
        }}
        onClose={() => setCsvUploadOpen(false)}
      />}</AnimatePresence>
      <AnimatePresence>{selectedCard && payload && <AggregateTableSheet
        selection={selectedCard}
        data={aggregateRows}
        headers={payload.headers}
        config={payload.config}
        onClose={() => setSelectedCard(null)}
      />}</AnimatePresence>
    </>
  );
}

export default function ComponentStandardsWorkspace() {
  const pathname = usePathname();
  const pathSlug = pathname.match(/^\/component\/([^/]+)\/?$/)?.[1];
  const routeSlug = COMPONENT_SHEETS.find((sheet) => sheet.slug === pathSlug)?.slug;
  const [selectedSlug, setSelectedSlug] = useState<ComponentSheetSlug | undefined>(routeSlug);
  const [componentView, setComponentView] = useState<ComponentView>("aggregated");
  const [componentEditing, setComponentEditing] = useState(false);

  useEffect(() => {
    function syncFromHistory() {
      const historySlug = window.location.pathname.match(/^\/component\/([^/]+)\/?$/)?.[1];
      setSelectedSlug(COMPONENT_SHEETS.find((sheet) => sheet.slug === historySlug)?.slug);
      setComponentView("aggregated");
      setComponentEditing(false);
    }
    window.addEventListener("popstate", syncFromHistory);
    return () => window.removeEventListener("popstate", syncFromHistory);
  }, []);

  function selectTab(nextSlug?: ComponentSheetSlug) {
    if (nextSlug === selectedSlug) return;
    setSelectedSlug(nextSlug);
    setComponentEditing(false);
    window.history.pushState(null, "", nextSlug ? `/component/${nextSlug}` : "/component");
  }

  return (
    <div className="flex h-[calc(100vh-72px)] flex-col overflow-hidden bg-[#fafafa] px-5 pb-4 pt-4 text-[#0B1220] sm:px-8 lg:px-10">
      <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_48px_-20px_rgba(15,23,42,0.10)]">
        <nav aria-label="Component standard pages" className="relative z-20 flex max-w-full border-b border-black/[0.06] px-4 pt-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <TabLink label="Component Standard Overview" active={!selectedSlug} onSelect={() => selectTab()} />
            {COMPONENT_SHEETS.map((sheet) => <TabLink key={sheet.slug} label={sheet.title} active={selectedSlug === sheet.slug} onSelect={() => selectTab(sheet.slug)} />)}
          </div>
          {selectedSlug && <div role="group" aria-label="Component view" className="mb-2 ml-4 flex shrink-0 self-start rounded-xl bg-[#E8E9ED] p-1">
            {(["aggregated", "details"] as const).map((item) => {
              const active = componentView === item;
              const Icon = item === "aggregated" ? SquaresFour : TableIcon;
              return <button
                key={item}
                type="button"
                disabled={componentEditing}
                onClick={() => setComponentView(item)}
                className={`relative flex min-w-[126px] items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-[12px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#0066FF]/20 disabled:cursor-default disabled:opacity-50 ${active ? "text-[#0B1220]" : "text-[#8A8D96] hover:text-[#565B66]"}`}
              >
                {active && <motion.span layoutId="component-view-active" className="absolute inset-0 rounded-lg border border-black/[0.055] bg-white shadow-sm" />}
                <Icon size={16} weight={active ? "bold" : "regular"} className="relative" />
                <span className="relative">{item === "aggregated" ? "Aggregated view" : "Details"}</span>
              </button>;
            })}
          </div>}
        </nav>
        <main className="min-h-0 flex-1 overflow-y-auto px-6 py-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:px-8">
          <AnimatePresence mode="sync" initial={false}>
            {selectedSlug ? (
              <motion.div key={selectedSlug} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
                <ComponentTable key={componentView} slug={selectedSlug} view={componentView} editing={componentEditing} onEditingChange={setComponentEditing} />
              </motion.div>
            ) : (
              <motion.div key="overview" className="h-full" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}>
                <ComponentStandardOverview />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </motion.section>
    </div>
  );
}
