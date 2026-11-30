"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {MagnifyingGlass,PencilSimple, X} from "@phosphor-icons/react";
import AppleDatePicker from "@/components/AppleDatePicker";
import ProjectFilterSidebar from "@/components/ProjectFilterSidebar";
import {useProjectFilter} from "@/components/useProjectFilter";
import type {FilterProject} from "@/lib/project-filter";
import AppleSelect from "@/components/AppleSelect";
import TablePagination from "@/components/TablePagination";
import {RoadmapProjectSearch} from "@/components/ScheduleGeneratorProjectPicker";
import RequirementTable from "./RequirementTable";
import RequirementOverview,{type OverviewData} from "./RequirementOverview";
import {emptyDraft,requesters,statuses,validDraft,type Draft,type Requirement} from "@/lib/new-requirement";

const api="/api/new-requirement";
const options=statuses.map(value=>({value,label:value}));
const textControl="w-full rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-200";
const field="grid gap-1.5 text-xs font-semibold text-slate-600";

export default function NewRequirement(){
  const [records,setRecords]=useState<(Requirement & {projectName:string})[]|null>(null),[canEdit,setCanEdit]=useState(false);
  const [projects,setProjects]=useState<{value:string;label:string}[]>([]);
  const [error,setError]=useState(""),[attempt,retry]=useState(0),[editing,setEditing]=useState(false);
  const [draft,setDraft]=useState<Draft>(emptyDraft),[saving,setSaving]=useState(false),[notice,setNotice]=useState("");
  const [requestedPage,requestPage]=useState(1),[page,setPage]=useState(1),[pages,setPages]=useState(1),[overview,setOverview]=useState<OverviewData|null>(null);
  const [search,setSearch]=useState(""),[matchCount,setMatchCount]=useState(0);
  const [filterProjects,setFilterProjects]=useState<FilterProject[]>([]);
  const filter=useProjectFilter(filterProjects,()=>{requestPage(1);setError("");});
  const projectQuery=filter.visible.length===filterProjects.length?"":new URLSearchParams(
    (filter.visible.length?filter.visible.map(p=>p.id):[""]).map(id=>["project",id])
  ).toString();
  const query=search.trim();
  const trigger=useRef<HTMLButtonElement>(null),busy=useRef(false);
  useEffect(()=>{
    const ac=new AbortController();
    const params=new URLSearchParams(projectQuery);params.set("page",String(requestedPage));
    if(query)params.set("q",query);
    const timer=window.setTimeout(()=>fetch(`${api}?${params}`,{cache:"no-store",signal:ac.signal}).then(async r=>{
      if(!r.ok)throw new Error(r.status===403?"You do not have access to this page.":"Unable to load requirements.");
      const result=await r.json();if(ac.signal.aborted)return;setPage(result.page);setPages(result.pages);setMatchCount(result.matchCount);setOverview(result.overview);setRecords(result.records);setProjects(result.projects);setFilterProjects(result.filterProjects);setCanEdit(result.canEdit);
    }).catch(e=>{if(!ac.signal.aborted)setError(e.message);}),query?250:0);
    return ()=>{clearTimeout(timer);ac.abort();};
  },[attempt,requestedPage,query,projectQuery]);
  function changeSearch(value:string){setSearch(value);if(value.trim()!==query){requestPage(1);setRecords(null);setError("");}}
  function go(n:number){setRecords(null);setError("");requestPage(n);retry(v=>v+1);}
  function change(k:keyof Draft,v:string){setDraft(d=>({...d,[k]:v}));}
  function close(){setEditing(false);requestAnimationFrame(()=>trigger.current?.focus());}
  async function save(e:FormEvent){
    e.preventDefault();if(!canEdit||busy.current)return;
    if(!requesters.includes(draft.from)){setNotice("Select who requested this requirement.");return;}
    if(!validDraft(draft)){setNotice("Complete all required fields. Request date must be a date; due date must be a date or TBD.");return;}
    busy.current=true;setSaving(true);setNotice("");
    try{
      const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
      const data=await r.json();if(!r.ok)throw new Error(data.error);
      filter.reset();setSearch("");go(Number.MAX_SAFE_INTEGER);close();setNotice("Requirement added.");
    }catch(e){setNotice(e instanceof Error?e.message:"Save could not be confirmed.");}
    finally{busy.current=false;setSaving(false);}
  }
  return <main className="workspace-page-frame"><section className="workspace-content-surface overflow-hidden">
    <header className="workspace-fixed-header flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
      <div><h1 className="text-xl font-semibold tracking-tight">Requirement register</h1><p className="mt-1 text-sm text-slate-500">Select a requirement to review its impact and conclusion.</p></div>
      <label className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500 focus-within:ring-2 focus-within:ring-blue-200 sm:w-72">
        <MagnifyingGlass size={16} aria-hidden="true"/><input type="search" aria-label="Search all requirements" placeholder="Search all requirements…" maxLength={200} value={search} onChange={e=>changeSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")changeSearch("");}} className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none"/>
      </label>
    </header>
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row"><ProjectFilterSidebar {...filter.sidebar}/>
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
    <div className="workspace-scroll-region px-5 pb-4">
      {overview && !error && <RequirementOverview {...overview}/>}
      {query&&records&&!error&&<p role="status" className="mt-4 text-sm text-slate-600">{matchCount} matching {matchCount===1?"requirement":"requirements"} · Overview excludes keyword filtering.</p>}
      {!editing && notice && <p role="status" className="py-3 text-sm">{notice}</p>}
      {error?<p role="alert" className="p-4">{error} <button className="text-blue-600" onClick={()=>{setError("");retry(n=>n+1);}}>Retry</button></p>
        :!records?<p role="status" className="p-4 text-slate-500">{query?"Searching requirements…":"Loading requirements…"}</p>:!records.length?<p className="p-4">{query?<>No matches. <button className="text-blue-600" onClick={()=>changeSearch("")}>Clear search</button></>:projectQuery?"No requirements for the selected projects.":"No requirements yet."}</p> : <RequirementTable rows={records} canEdit={canEdit} onSaved={(id,fields)=>{
          setRecords(rows=>rows?.map(row=>row.id===id?{...row,...fields}:row)??null);
          if(fields.status||query)retry(n=>n+1);
        }}/>}
    </div>
      {pages>1&&!error&&<TablePagination compact label="Requirement pages" page={page} pages={pages}
        canPrevious={!!records&&page>1} canNext={!!records&&page<pages} onPrevious={()=>go(page-1)} onNext={()=>go(page+1)}/>}
    </div></div>
    {canEdit && !editing && <button ref={trigger} type="button" onClick={()=>{setDraft({...emptyDraft});setNotice("");setEditing(true);}} className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-semibold text-white shadow-lg hover:bg-blue-700"><PencilSimple/>Edit</button>}
  </section>
  {editing && <aside role="dialog" aria-labelledby="nr-editor" onKeyDown={e=>{if(e.key==="Escape" && !e.defaultPrevented && !busy.current && !document.querySelector("[data-apple-popover]")){setNotice("");close();}}}
    className="fixed top-[84px] right-4 bottom-4 z-[65] flex w-[min(600px,calc(100vw-32px))] flex-col rounded-3xl border border-slate-100 bg-white shadow-2xl">
    <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><h2 id="nr-editor" className="text-lg font-semibold">Add requirement</h2>
      <button autoFocus aria-label="Close editor" disabled={saving} onClick={()=>{setNotice("");close();}} className="rounded-full bg-slate-100 p-2"><X/></button></header>
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={save}>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4"><fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0 [&_.sg-field]:m-0 [&_.sg-field]:grid [&_.sg-field]:gap-1.5 [&_label]:text-xs [&_label]:font-semibold [&_label]:text-slate-600 [&_.sg-search-input]:relative [&_input]:w-full [&_input]:rounded-xl [&_input]:bg-slate-50 [&_input]:py-2.5 [&_input]:pl-3 [&_input]:pr-9 [&_input]:text-sm [&_input:focus-visible]:outline-blue-300 [&_.sg-icon]:absolute [&_.sg-icon]:inset-y-0 [&_.sg-icon]:right-2 [&_small]:text-xs [&_small]:text-slate-500">
          <RoadmapProjectSearch required options={projects} disabled={!projects.length || saving} value={draft.projectId} onChange={v=>change("projectId",v)}/>
        </div>
        <div className={field}>Requested by *<AppleSelect ariaLabel="Requested by" disabled={saving} value={draft.from} onChange={v=>change("from",v)}
          options={[{label:"Choose requester",value:""},...requesters.map(value=>({label:value,value}))]}/></div>
        <div className={field}>Request date *<AppleDatePicker ariaLabel="Request date" required value={draft.date} onChange={v=>change("date",v)}/></div>
        <div className={field}>Due date *<AppleDatePicker ariaLabel="Due date" required allowTbd value={draft.due} onChange={v=>change("due",v)}/></div>
        <label className={field+" sm:col-span-2"}>Requirement *<textarea className={textControl} rows={3} required value={draft.description} onChange={e=>change("description",e.target.value)}/></label>
        <div className={field+" content-start"}>Status *<AppleSelect ariaLabel="Requirement status" value={draft.status} options={options} onChange={v=>change("status",v)}/></div>
        <label className={field+" sm:col-span-2"}>Action &amp; conclusion<textarea className={textControl} rows={3} value={draft.action} onChange={e=>change("action",e.target.value)}/></label>
      </fieldset></div>
      {notice && <p role="alert" className="px-6 text-sm text-red-700">{notice}</p>}
      <footer className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4 text-sm font-semibold"><button type="button" disabled={saving} className="rounded-xl bg-slate-100 px-4 py-2" onClick={()=>{setNotice("");close();}}>Cancel</button><button disabled={saving || !validDraft(draft)} className="rounded-xl bg-slate-900 px-5 py-2 text-white disabled:opacity-50">{saving?"Saving…":"Save"}</button></footer>
    </form></aside>}
  </main>;
}
