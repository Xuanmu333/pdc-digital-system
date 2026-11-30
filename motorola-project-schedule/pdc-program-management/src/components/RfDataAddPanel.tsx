"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { MagnifyingGlass, Plus, X } from "@phosphor-icons/react";
import { RF_ITEM_GROUPS, RF_ITEM_SUGGESTIONS } from "@/lib/rf-data-items";

function matchesProject(project: string, query: string): boolean {
  const search = query.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return project.toLowerCase().replace(/[\s_-]+/g, "").includes(search);
}

export default function RfDataAddPanel({ headers, existingRows, onApply, onClose }: {
  headers: string[];
  existingRows: string[][];
  onApply: (rows: string[][]) => void;
  onClose: () => void;
}) {
  const [projects, setProjects] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const projectColumn = headers.findIndex((header) => header.trim().toLowerCase() === "project");
  const itemColumn = headers.findIndex((header) => ["item", "items"].includes(header.trim().toLowerCase()));
  const existingItems = new Set(existingRows.filter((row) => row[projectColumn]?.trim() === selectedProject).map((row) => row[itemColumn]?.trim()));
  const matches = useMemo(() => projects?.filter((project) => matchesProject(project, query)).slice(0, 80) ?? [], [projects, query]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/projects?context=function&source=rf&category=data", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? "Unable to load Roadmap projects");
        setProjects(Array.isArray(body.projects) ? body.projects.map(String) : []);
      })
      .catch((reason) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load Roadmap projects"); });
    return () => controller.abort();
  }, []);

  function chooseProject(project: string) {
    setQuery(project);
    setSelectedProject(project);
    setPickerOpen(false);
    setSelectedItems([]);
  }

  function apply() {
    if (!selectedProject || !projects?.includes(selectedProject) || projectColumn < 0 || itemColumn < 0 || !selectedItems.length) return;
    onApply(RF_ITEM_SUGGESTIONS.filter((item) => selectedItems.includes(item) && !existingItems.has(item)).map((item) => {
      const row = headers.map(() => "");
      row[projectColumn] = selectedProject;
      row[itemColumn] = item;
      return row;
    }));
  }

  return <motion.aside initial={{ opacity: 0, x: 24, scale: 0.985 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 24, scale: 0.985 }} transition={{ type: "spring", bounce: 0, duration: 0.34 }} className="fixed bottom-5 right-5 top-[92px] z-[70] flex w-[min(640px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/95 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl">
    <header className="flex shrink-0 items-start justify-between border-b border-black/[0.06] px-5 py-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Cellular/Connectivity</p><h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">Add project data</h2></div><button type="button" aria-label="Close data entry" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] transition-transform active:scale-[0.94]"><X size={16} weight="bold" /></button></header>
    <div className="relative shrink-0 px-5 py-4"><label className="block text-[11px] font-semibold text-[#53617A]" htmlFor="rf-data-project">Project</label><div className="relative mt-1.5"><MagnifyingGlass size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input id="rf-data-project" type="search" autoComplete="off" value={query} onFocus={() => setPickerOpen(Boolean(query.trim()))} onChange={(event) => { setQuery(event.target.value); setSelectedProject(""); setSelectedItems([]); setPickerOpen(Boolean(event.target.value.trim())); }} onKeyDown={(event) => { if (event.key === "Escape") setPickerOpen(false); if (event.key === "Enter" && pickerOpen && matches[0]) { event.preventDefault(); chooseProject(matches[0]); } }} placeholder={projects ? "Search Roadmap projects" : "Loading Roadmap projects…"} className="h-11 w-full rounded-xl border border-black/[0.08] bg-[#F8FAFD] pl-10 pr-3 text-[12px] text-[#26344E] outline-none focus:border-[#0066FF]/35 focus:bg-white focus:ring-4 focus:ring-[#0066FF]/[0.07]" /></div>
      {pickerOpen && query.trim() && <div className="absolute left-5 right-5 top-[84px] z-30 max-h-56 overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-1.5 shadow-[0_18px_50px_-20px_rgba(15,23,42,0.34)]">{matches.length ? matches.map((project) => <button key={project} type="button" onClick={() => chooseProject(project)} className="block w-full rounded-lg px-3 py-2 text-left text-[12px] text-[#40506B] hover:bg-[#F2F6FC]">{project}</button>) : <p className="px-3 py-4 text-center text-[11px] text-[#929CAF]">No matching Roadmap project</p>}</div>}
      {error && <p role="alert" className="mt-2 text-[11px] text-[#B4232A]">{error}</p>}
      {(projectColumn < 0 || itemColumn < 0) && <p role="alert" className="mt-2 text-[11px] text-[#B4232A]">Project and Items columns are required.</p>}
    </div>
    <div className="min-h-0 flex-1 overflow-y-auto border-t border-black/[0.06] px-5 py-4 [scrollbar-width:thin]">
      {selectedProject ? <div className="space-y-5"><div><h3 className="text-[12px] font-semibold text-[#34425B]">Items</h3><p className="mt-1 text-[11px] text-[#8995A8]">Select the items to add as rows. Enter Band values in Details.</p></div>{RF_ITEM_GROUPS.map((group) => <section key={group.name}><h4 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8794AA]">{group.name}</h4><div className="grid gap-2 sm:grid-cols-2">{group.items.map((item) => { const alreadyAdded = existingItems.has(item); return <label key={item} className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2 text-[11px] font-medium ${alreadyAdded ? "border-black/[0.05] bg-[#F7F9FC] text-[#9AA5B7]" : "cursor-pointer border-black/[0.07] bg-white text-[#34425B] hover:border-[#0066FF]/25 hover:bg-[#F8FBFF]"}`}><input type="checkbox" checked={alreadyAdded || selectedItems.includes(item)} disabled={alreadyAdded} onChange={(event) => setSelectedItems((current) => event.target.checked ? [...current, item] : current.filter((value) => value !== item))} className="size-4 shrink-0 accent-[#0B1220]" /><span className="min-w-0 flex-1">{item}</span>{alreadyAdded && <span className="shrink-0 text-[9px] text-[#9AA5B7]">Added</span>}</label>; })}</div></section>)}</div> : <div className="grid h-full min-h-[280px] place-items-center text-center"><div><p className="text-[13px] font-semibold text-[#34425B]">Select a Roadmap project</p><p className="mt-1 text-[11px] text-[#8995A8]">Then choose which items to add.</p></div></div>}
    </div>
    <footer className="flex shrink-0 items-center justify-between gap-4 border-t border-black/[0.06] bg-white/90 px-5 py-4"><p className="text-[11px] text-[#8995A8]">{selectedItems.length} items selected · Fill values in Details, then click Save.</p><button type="button" disabled={!selectedProject || !projects?.includes(selectedProject) || projectColumn < 0 || itemColumn < 0 || !selectedItems.length} onClick={apply} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-[#0B1220] px-5 text-[12px] font-semibold text-white transition-transform active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-40"><Plus size={15} weight="bold" />Add selected rows</button></footer>
  </motion.aside>;
}
