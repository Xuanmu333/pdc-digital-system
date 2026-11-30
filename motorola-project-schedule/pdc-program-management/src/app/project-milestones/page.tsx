"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "@phosphor-icons/react";
import ProjectPicker from "@/components/ScheduleGeneratorProjectPicker";
import AppleSelect from "@/components/AppleSelect";
import AppleDatePicker from "@/components/AppleDatePicker";
import { categories, emptyRecord, fields, validRecord, type Milestone, type SavedMilestone, type EventIndexRow } from "@/lib/project-milestones";
import "@/components/automation/workspace.css";
import "./workspace.css";
import EventViews from "./EventViews";
import ArchiveHeader from "./ArchiveHeader";
import ProjectFilterSidebar from "@/components/ProjectFilterSidebar";
import {useProjectFilter} from "@/components/useProjectFilter";
import type {FilterProject} from "@/lib/project-filter";
import "@/components/ManufactureIssueWorkspace.css";
import { milestoneDate } from "./dates";

const endpoint = "/api/project-milestones";
const labels = {date:"Date", project:"Project", category:"Category", tpm:"TPM", owner:"Owner", issue:"Issue", solution:"Optimization Opportunity", impact:"Impact", remarks:"Remarks", report:"Report document link"};
const options = [{value:"",label:"Choose category"},...categories.map(value => ({label:value,value}))];

export default function ProjectMilestones() {
  const [records, setRecords] = useState<EventIndexRow[]>([]);
  const [phase,setPhase] = useState<"loading"|"error"|"ready">("loading");
  const [attempt,retry] = useState(0);
  const [canEdit,setCanEdit] = useState(false);
  const reducedMotion = useReducedMotion();
  const [year,setYear]=useState("");
  const [view,setView]=useState<"Timeline"|"Table">("Timeline");
  const [directory,setDirectory]=useState<{revision:number;projects:FilterProject[]|null}|null>(null);
  const tableFilter=useProjectFilter(directory?.projects??[]);
  const [editing,setEditing] = useState(false);
  const [original,setOriginal] = useState<SavedMilestone|null>(null);
  const [draft,setDraft] = useState(emptyRecord);
  const [saving,setSaving] = useState(false);
  const savingLock = useRef(false);
  const [message,setMessage] = useState("");
  const editTrigger = useRef<HTMLButtonElement>(null);
  const cardTrigger = useRef<HTMLElement|null>(null);
  function openEditor(row:SavedMilestone|null,trigger:HTMLElement|null) {
    if(!canEdit || editing) return;
    cardTrigger.current=trigger;setOriginal(row);setDraft(row??emptyRecord);setMessage("");setEditing(true);
  }
  function cancelEdit() {
    if (savingLock.current) return;
    setEditing(false); setDraft(emptyRecord); setMessage("");
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint+"?index=1",{cache:"no-store",signal:controller.signal}).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if(controller.signal.aborted)return;
      setRecords(data.records); setCanEdit(data.canEdit); setPhase("ready");
    }).catch(() => {if (!controller.signal.aborted) setPhase("error");});
    return () => controller.abort();
  },[attempt]);
  const loadedDirectory=directory?.revision===attempt;
  useEffect(()=>{
    if(view!=="Table"||loadedDirectory)return;
    const controller=new AbortController();
    fetch(endpoint+"?projectFilters=1",{cache:"no-store",signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error();const {projects}=await r.json();if(!controller.signal.aborted)setDirectory({revision:attempt,projects});})
      .catch(()=>{if(!controller.signal.aborted)setDirectory({revision:attempt,projects:null});});
    return ()=>controller.abort();
  },[view,attempt,loadedDirectory]);
  const sorted=useMemo(()=>[...records].sort((a,b)=>b.date.localeCompare(a.date)),[records]);
  const selectedIds=new Set(tableFilter.visible.map(p=>p.id));
  const visible=view==="Timeline"?sorted:sorted.filter(r=>selectedIds.has(r.projectId||"name:"+r.project));
  const change = (key:keyof Milestone,value:string) => setDraft(row=>({...row,[key]:value}));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canEdit || savingLock.current) return;
    if(!validRecord(draft)){setMessage("Complete all required fields and choose a valid date.");return;}
    const changes=Object.fromEntries(fields.filter(key=>original && draft[key]!==original[key]).map(key=>[key,draft[key]]));
    if(original && !Object.keys(changes).length){cancelEdit();return;}

    savingLock.current=true; setSaving(true); setMessage("");
    try {
      const response = await fetch(endpoint,{method:original?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(original?{id:original.id,changes}:draft)});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save.");
      retry(n=>n+1); setEditing(false); setDraft(emptyRecord);
      setMessage("Event saved.");
    } catch (error) {setMessage(error instanceof Error ? error.message : "Unable to confirm save.");}
    finally {savingLock.current=false;setSaving(false);}
  }
  return <main lang="en" className="workspace-page-frame ms-page ev-page"><div className={`workspace-content-surface ev-scroll ${view==="Timeline"?"automation-workspace":""}`}><section className="ev-canvas" data-view={view}>
    <ArchiveHeader year={year} view={view} changeView={setView} records={records} ready={phase==="ready"}/>
    <div className={view==="Table"?"flex min-h-0 flex-1 flex-col gap-x-4 sm:flex-row":"contents"}>
    {view==="Table"&&<ProjectFilterSidebar {...tableFilter.sidebar}/>}
    <div className="ev-content">
      {!editing && message && <p role="status" className="ms-message">{message}</p>}
      {phase==="error" ? <p role="alert">Unable to load events. <button onClick={()=>{setPhase("loading");retry(n=>n+1);}}>Retry</button></p> : phase==="loading"||(view==="Table"&&!loadedDirectory) ? <p>Loading events…</p> : view==="Table"&&!directory?.projects ? <p role="alert">Unable to load project filters. <button onClick={()=>setDirectory(null)}>Retry</button></p> : !visible.length ? <p>No matching events. {view==="Table"&&records.length>0&&<button type="button" className="ms-clear-period" onClick={tableFilter.reset}>Clear filters</button>}</p> :
        <EventViews key={view==="Table"?JSON.stringify([...selectedIds]):view} onYear={setYear} table={view==="Table"} rows={visible} revision={attempt} onRefresh={()=>retry(n=>n+1)} onEdit={canEdit?openEditor:undefined} editing={editing}/>}
    </div>
    </div>
  </section></div>
    {view==="Table" && canEdit && !editing && <button ref={editTrigger} type="button" className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1d4ed8] motion-reduce:transform-none motion-reduce:transition-none" onClick={()=>openEditor(null,null)}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>
      Edit
    </button>}

  <AnimatePresence onExitComplete={()=>(cardTrigger.current?.isConnected?cardTrigger.current:editTrigger.current)?.focus({preventScroll:true})}>
    {editing && <motion.aside role="dialog" aria-labelledby="ms-editor-title"
      initial={{opacity:0,x:reducedMotion?0:24}} animate={{opacity:1,x:0}} exit={{opacity:0,x:reducedMotion?0:24}}
      transition={reducedMotion?{duration:0}:{type:"spring",bounce:0,duration:0.34}}
      onKeyDown={e=>{if(e.key==="Escape"&&!e.defaultPrevented&&!document.querySelector("[data-apple-popover]")&&!e.currentTarget.querySelector('[aria-expanded="true"]')) cancelEdit();}}
      className="fixed bottom-5 right-5 top-[92px] z-[65] flex w-[min(600px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/95 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl">
      <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4">
        <h2 id="ms-editor-title" className="text-[19px] font-semibold">{original?"Edit event":"Add event"}</h2>
        <button autoFocus type="button" aria-label="Close event editor" disabled={saving} onClick={cancelEdit} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A]"><X size={16} weight="bold"/></button>
      </header>
      <form className="ms-form flex min-h-0 flex-1 flex-col" onSubmit={save}>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4"><fieldset disabled={saving}>
          <ProjectPicker required context="project-milestones" disabled={saving} value={draft.project} onChange={v=>change("project",v)}/>
          {(["tpm","owner"] as const).map(key=><label key={key}>{labels[key]} *<input required value={draft[key]} onChange={e=>change(key,e.target.value)}/></label>)}
          <div>Date *<AppleDatePicker ariaLabel="Event date" required value={draft.date} displayValue={milestoneDate(draft.date)} onChange={v=>change("date",v)}/></div>
          <div>Category *<AppleSelect ariaLabel="Event category" value={draft.category} options={options} onChange={v=>change("category",v)}/></div>
          {(["issue","solution","impact","remarks","report"] as const).map(key=><label className="ms-wide" key={key}>{labels[key]}{["issue","solution"].includes(key)?" *":" (optional)"}<textarea rows={5} required={key==="issue"||key==="solution"} value={draft[key]} onChange={e=>change(key,e.target.value)}/></label>)}
        </fieldset></div>
        {message && <p role="alert" className="px-5 py-2 text-sm text-red-700">{message}</p>}
        <footer className="ms-actions border-t border-black/[0.06] px-5 py-4"><button type="button" disabled={saving} onClick={cancelEdit}>Cancel</button><button disabled={saving||!validRecord(draft)} className="ms-primary disabled:cursor-not-allowed disabled:opacity-45">{saving?"Saving…":"Save"}</button></footer>
      </form>
    </motion.aside>}
  </AnimatePresence></main>;
}
