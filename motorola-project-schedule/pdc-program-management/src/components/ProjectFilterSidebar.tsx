"use client";
import {Check,MagnifyingGlass} from "@phosphor-icons/react";
import AppleMultiSelect from "./AppleMultiSelect";
import type {FilterProject} from "@/lib/project-filter";

type Facet={label:string;values:string[];change:(values:string[])=>void;options:{value:string;label:string}[]};
type Props={single?:{id:string|undefined;choose:(id:string)=>void};query:string;setQuery:(v:string)=>void;facets:Facet[];candidates:FilterProject[];count:number;allVisibleSelected:boolean;toggleFiltered:()=>void;isSelected:(id:string)=>boolean;toggle:(id:string)=>void};
export default function ProjectFilterSidebar({single,query,setQuery,facets,candidates,count,allVisibleSelected,toggleFiltered,isSelected,toggle}:Props){
  return (
      <aside aria-label="Project filters" className="flex max-h-[40dvh] shrink-0 flex-col overflow-auto border-b border-black/[0.06] bg-white/72 p-3.5 sm:max-h-none sm:w-[250px] sm:border-r sm:border-b-0">
        <label className="relative block"><MagnifyingGlass size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#8794AA]" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search projects" placeholder="Search projects" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pl-9 pr-3 text-[11px] text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]" /></label>
        <div className="mt-2 grid gap-1.5">
          {facets.map(f=><AppleMultiSelect classificationKind={f.label==="Design Team"?"team":f.label==="Product Family"?"family":undefined} key={f.label} values={f.values} onChange={f.change} summaryPrefix={f.label} ariaLabel={`Filter Overview by ${f.label}`} options={f.options}/>)}
        </div>
        {!single&&<button type="button" disabled={candidates.length === 0} onClick={toggleFiltered} className="mt-2.5 h-10 cursor-pointer rounded-xl bg-[#EAF3FF] px-3 text-[10.5px] font-semibold text-[#1262C7] transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-45">{allVisibleSelected ? `Remove filtered (${candidates.length})` : `Select filtered (${candidates.length})`}</button>}
        <div className="mt-3 flex items-center justify-between px-1"><span className="text-[9px] font-semibold uppercase tracking-[0.13em] text-[#8A96AA]">Projects</span><span className="text-[9px] font-semibold text-[#4D6485]">{single ? Number(single.id !== undefined) : count} selected</span></div>
        <div className={`mt-1.5 min-h-20 sm:min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin] ${single ? "relative" : ""}`}>
          {candidates.map(({ id, project, productFamily: family, launchYear: year }) => {
            const active = single ? id===single.id : isSelected(id);
            const rowClass = `flex w-full cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${active ? "bg-[#0B1220] text-white" : "text-[#40506B] hover:bg-black/[0.045]"} ${single ? "has-[:focus-visible]:underline underline-offset-2" : "focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-300"}`;
            const content = <><span className={`grid h-4 w-4 shrink-0 place-items-center ${single ? "rounded-full" : "rounded-[5px]"} border ${active ? "border-white/30 bg-white text-[#0B1220]" : "border-black/[0.13] bg-white"}`}>{active && (single ? <span className="h-1.5 w-1.5 rounded-full bg-current"/> : <Check size={10} weight="bold" />)}</span><span className="min-w-0"><span className="block truncate text-[10.5px] font-medium">{project}</span><span className={`mt-0.5 block truncate text-[8px] ${active ? "text-white/55" : "text-[#98A3B5]"}`}>{family || "Uncategorized"}{year ? ` · ${year}` : ""}</span></span></>;
            return single ? <label key={id} className={rowClass}><input type="radio" name="resource-project" className="sr-only" checked={active} onChange={()=>single.choose(id)}/>{content}</label>
              : <button key={id} type="button" aria-pressed={active} onClick={()=>toggle(id)} className={rowClass}>{content}</button>;
          })}
        </div>
      </aside>
  );
}
