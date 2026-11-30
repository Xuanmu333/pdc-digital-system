"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {PencilSimple,UsersThree,Stack,CalendarDots,X} from "@phosphor-icons/react";
import {RoadmapProjectSearch} from "@/components/ScheduleGeneratorProjectPicker";
import {draftValid,gates,teams,type ResourceDraft} from "@/lib/project-resource";
import ProjectFilterSidebar from "@/components/ProjectFilterSidebar";
import {useProjectFilter} from "@/components/useProjectFilter";
import type {FilterProject} from "@/lib/project-filter";
import styles from "./roster.module.css";

type Roster={id:string;projectId:string;name:string;designTeam?:string;productFamily?:string;launchYear?:string};
type Index={rosters:Roster[];projects:{value:string;label:string}[];canEdit:boolean};
type Detail={assignments:Record<string,string>;dates:Record<string,string>};
const api="/api/project-resource",empty=():ResourceDraft=>({projectId:"",assignments:{}});
async function read<T>(url:string,signal:AbortSignal):Promise<T>{
  const r=await fetch(url,{cache:"no-store",signal});if(!r.ok)throw Error("Unable to load project resources.");return r.json();
}
export default function ProjectResource(){
  const [index,setIndex]=useState<Index|null>(null),[detail,setDetail]=useState<(Detail&{id:string})|null>(null);
  const [selected,select]=useState(""),[version,reload]=useState(0),[error,setError]=useState("");
  const [draft,edit]=useState<ResourceDraft|null>(null),[saving,busy]=useState(false),[message,notify]=useState("");
  const [target,setTarget]=useState<{id:string;name:string;before:Record<string,string>}|null>(null);
  const trigger=useRef<HTMLButtonElement>(null),editTrigger=useRef<HTMLButtonElement>(null),lock=useRef(false);
  const byProject=new Map<string,FilterProject>();
  for(const r of index?.rosters??[])if(!byProject.has(r.projectId))byProject.set(r.projectId,{id:r.projectId,project:r.name,designTeam:r.designTeam??"",productFamily:r.productFamily??"",launchYear:r.launchYear??""});
  const filter=useProjectFilter([...byProject.values()].sort((a,b)=>b.launchYear.localeCompare(a.launchYear)||a.project.localeCompare(b.project)));
  const candidates=filter.sidebar.candidates,selectedProject=index?.rosters.find(r=>r.id===selected)?.projectId;
  const projectId=candidates.find(p=>p.id===selectedProject)?.id??candidates[0]?.id;
  const matches=(index?.rosters??[]).filter(r=>r.projectId===projectId);
  const active=matches.find(r=>r.id===selected)??matches[0],id=active?.id;
  useEffect(()=>{
    const ac=new AbortController();read<Index>(api,ac.signal).then(v=>{if(!ac.signal.aborted)setIndex(v);})
      .catch(()=>{if(!ac.signal.aborted)setError("Unable to load the roster directory.");});return ()=>ac.abort();
  },[version]);
  useEffect(()=>{
    if(!id)return;
    const ac=new AbortController();read<Detail>(api+"?roster="+encodeURIComponent(id),ac.signal).then(v=>{if(!ac.signal.aborted)setDetail({...v,id});})
      .catch(()=>{if(!ac.signal.aborted)setError("Unable to load this roster.");});return ()=>ac.abort();
  },[id,version]);
  function close(){const origin=target?editTrigger:trigger;edit(null);setTarget(null);requestAnimationFrame(()=>origin.current?.focus());}
  async function save(e:FormEvent){
    e.preventDefault();if(!draftValid(draft)||lock.current)return;
    lock.current=true;busy(true);notify("");
    try{const r=await fetch(api,{method:target?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(target?{...draft,id:target.id,before:target.before}:draft)});
      const v=await r.json();if(!r.ok)throw Error(v.error||"Save failed.");
      if(target)setDetail(current=>current?.id===target.id?{...current,assignments:v.assignments}:current);
      else {select(v.id);filter.reset();setError("");reload(n=>n+1);}
      close();notify(target?"Roster updated.":"Roster added.");
    }catch(e){notify(e instanceof Error?e.message:"Unable to confirm save.");}finally{lock.current=false;busy(false);}
  }
  const counts=new Map<string,number>(),labels=new Map<string,string>(),sequence=new Map<string,number>();
  for(const r of index?.rosters??[])counts.set(r.projectId,1+(counts.get(r.projectId)??0));
  for(const r of index?.rosters??[]){const n=1+(sequence.get(r.projectId)??0);sequence.set(r.projectId,n);labels.set(r.id,counts.get(r.projectId)!>1?"Roster "+n:"");}
  return <div className="workspace-page-frame"><section className="workspace-content-surface overflow-hidden">
    <header className="workspace-fixed-header flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
      <div><h1 className="text-xl font-semibold tracking-tight">Project Resource</h1><p className="mt-1 text-sm text-slate-500">Project staffing by role and milestone.</p></div>
    </header>
    {error?<div role="alert" className="p-6">{error} <button className="text-blue-600" onClick={()=>{setError("");reload(n=>n+1);}}>Retry</button></div>:!index?<p className="p-6 text-slate-500">Loading rosters…</p>:
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <ProjectFilterSidebar {...filter.sidebar} single={{id:projectId,choose:project=>{
          const roster=index.rosters.find(r=>r.projectId===project);if(roster)select(roster.id);
        }}}/>

        <div className={styles.canvas+" min-h-0 min-w-0 flex-1 overflow-y-auto px-5 pt-6 pb-24 sm:px-8"}>
          {!draft&&message&&<p role="status" className="mb-3 text-sm">{message}</p>}
          {!active?<p className="text-slate-500">No matching projects.</p>:<>
            <div className="flex flex-wrap items-center justify-between gap-2"><p className={styles.eyebrow}>Project roster</p>
              {index.canEdit&&<button type="button" ref={editTrigger} disabled={!!draft||detail?.id!==active.id} aria-label="Edit current roster"
                onClick={()=>{if(!detail||detail.id!==active.id)return;notify("");setTarget({id:active.id,name:[active.name,labels.get(active.id)].filter(Boolean).join(" · "),before:detail.assignments});edit({projectId:active.projectId,assignments:{...detail.assignments}});}}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"><PencilSimple size={15}/>Edit</button>}</div>
            <h2 className="mt-1 flex flex-wrap items-baseline gap-3 break-all text-3xl font-semibold tracking-tight text-[#182238]">{active.name}<small className="text-sm font-medium tracking-normal text-slate-500">{labels.get(active.id)}</small></h2>
            {matches.length>1&&<div role="group" aria-label="Project rosters" className="mt-2 flex flex-wrap gap-2">{matches.map(r=><button type="button" key={r.id} aria-pressed={r.id===id} onClick={()=>select(r.id)} className="rounded-lg px-3 py-1 text-xs font-medium text-slate-600 aria-pressed:bg-slate-900 aria-pressed:text-white">{labels.get(r.id)}</button>)}</div>}
            {detail?.id!==id||!detail?<p className="mt-4 text-sm text-slate-500">Loading team…</p>:<>
              <section className={styles.schedule}><h3 id="roster-milestones"><CalendarDots size={17} aria-hidden="true"/>HW Schedule <span>POR</span></h3>
                <dl aria-labelledby="roster-milestones">{gates.map(g=><div key={g}><dt>{g}</dt><dd>{detail.dates[g]??""}</dd></div>)}</dl>
              </section>
              <div className={styles.teams}>{teams.map(({name,roles},i)=><section className={styles.team} key={name} aria-label={name}>
                <header><i aria-hidden="true">{i===0?<Stack size={21}/>:<UsersThree size={21}/>}</i><h3>{name}</h3><span>{roles.length} roles</span></header>
                <dl>{roles.map(role=><div key={role}><dt>{role}</dt><dd>{detail.assignments[role]||<span className="text-slate-400">—</span>}</dd></div>)}</dl>
              </section>)}</div></>}
          </>}
        </div>
      </div>}
    {index?.canEdit&&!draft&&<button ref={trigger} onClick={()=>{notify("");edit(empty());}} className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-semibold text-white shadow-lg"><PencilSimple/>Edit</button>}
  </section>
    {draft&&index&&<aside role="dialog" aria-labelledby="roster-title" onKeyDown={e=>{if(e.key==="Escape"&&!e.defaultPrevented&&!saving&&!document.querySelector("[data-apple-popover]"))close();}} className="fixed right-4 bottom-4 top-[84px] z-[65] flex w-[min(580px,calc(100vw-32px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/95 shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl">
      <header className="flex items-center justify-between border-b border-slate-100 px-6 py-4"><h2 id="roster-title" className="text-lg font-semibold">{target?"Edit project roster":"Add project roster"}</h2><button autoFocus onClick={close} disabled={saving} aria-label="Close editor" className="rounded-full bg-slate-100 p-2"><X/></button></header>
      <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
        <fieldset disabled={saving} className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className="[&_input]:w-full [&_input]:rounded-xl [&_input]:bg-slate-50 [&_input]:p-3 [&_label]:text-sm [&_small]:text-xs">
            {target?<div><p className="text-xs text-slate-500">Project</p><p className="font-semibold text-slate-900">{target.name}</p></div>:<RoadmapProjectSearch required disabled={saving} options={index.projects} value={draft.projectId} onChange={projectId=>edit({...draft,projectId})}/>}
          </div>
          <p className="mt-4 text-xs text-slate-500">Fill at least one role. For shared roles, enter the full assignment.</p>
          {teams.map(({name,roles})=><fieldset key={name} className="mt-6"><legend className="mb-3 flex items-baseline gap-2 text-lg font-semibold tracking-tight">{name}<span className="text-xs font-medium tracking-normal text-slate-500">{roles.length} roles</span></legend>
            <div className="grid gap-3 sm:grid-cols-2">{roles.map(role=><label key={role} className="grid gap-1 text-xs font-medium text-slate-600">{role}<textarea rows={2} maxLength={4000} className="rounded-xl bg-slate-50 p-2.5 text-sm text-slate-900 focus:outline-blue-300" value={draft.assignments[role]??""} onChange={e=>edit({...draft,assignments:{...draft.assignments,[role]:e.target.value}})}/></label>)}</div>
          </fieldset>)}
        </fieldset>
        <footer className="flex items-center justify-end gap-3 border-t border-slate-100 px-6 py-4">{message&&<span role="alert" className="mr-auto text-sm text-red-700">{message}</span>}<button type="button" onClick={close} disabled={saving} className="rounded-xl bg-slate-100 px-4 py-2">Cancel</button><button disabled={saving||!draftValid(draft)} className="rounded-xl bg-slate-900 px-4 py-2 text-white disabled:opacity-40">{saving?"Saving…":"Save"}</button></footer>
      </form>
    </aside>}
  </div>;
}
