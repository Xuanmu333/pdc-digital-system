"use client";
import { useWorkspaceReads } from "@/lib/workspace-reads";
import { Fragment, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PencilSimple } from "@phosphor-icons/react";
import { FUNCTIONS, dartCwvTone, rateKey, validEdits, type DartData, type Rates } from "@/lib/edart";
import GapBadge, { gapColors } from "./GapBadge";

const action="h-12 cursor-pointer rounded-full px-6 text-sm font-semibold shadow-lg disabled:opacity-50";
const percent=(n:number)=>Number((n*100).toFixed(8));
export default function ProjectDart({project,canEdit,editing,onEdit}:{project:string;canEdit:boolean;editing:boolean;onEdit:(v:boolean)=>void}){
  const reads=useWorkspaceReads();
  const [data,setData]=useState<DartData|null>(null),[weeks,setWeeks]=useState<Record<string,number>>({}),[edits,setEdits]=useState<Record<string,Rates>>({});
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
  useEffect(()=>{const c=new AbortController();
    reads.get<DartData>("/api/edart?project="+encodeURIComponent(project)).then(b=>{
      if(!c.signal.aborted){setData(b);setWeeks(b.weeks);setError("");}
    }).catch(e=>{if(!c.signal.aborted)setError(e.message);});return ()=>c.abort();
  },[project,retry,reads]);
  const visibleEdits=Object.fromEntries(Object.entries(edits).filter(([k])=>{const [s,w]=k.split(":");return Number(w)<=weeks[s];}));
  function reset(){if(data)setWeeks(data.weeks);setEdits({});setError("");onEdit(false);}
  async function save(){if(!data||busy)return;setBusy(true);try{
    const res=await fetch("/api/edart",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({project,version:data.version,weeks,edits:visibleEdits})});
    const b=await res.json();if(res.ok||res.status===409)reads.clear();if(!res.ok)throw Error(b.error);setData(b);setWeeks(b.weeks);setEdits({});setError("");onEdit(false);
  }catch(e){setError(e instanceof Error?e.message:"Save failed.");}finally{setBusy(false);}}
  const columns=data?.stages.flatMap(s=>Array.from({length:weeks[s]},(_,i)=>({s,w:i+1})))??[];
  const invalid=!!data&&!validEdits(data.stages,weeks,visibleEdits);
  return <section aria-label="eDart/iDart" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
    {error&&<p role="alert" className="m-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error} {!editing&&<button onClick={()=>setRetry(x=>x+1)} className="underline">Retry</button>}</p>}
    {!data&&!error&&<p className="p-5 text-sm text-slate-500">Loading eDart/iDart…</p>}
    {data&&<>{editing&&<div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-3 text-xs"><b>Weeks per stage</b>{data.stages.map(s=><div key={s} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2 py-1"><span>{s}</span><button aria-label={"Remove week from "+s} disabled={busy||weeks[s]===0} onClick={()=>setWeeks(v=>({...v,[s]:v[s]-1}))} className="size-7 cursor-pointer rounded-lg bg-white disabled:opacity-40">−</button>{weeks[s]}<button aria-label={"Add week to "+s} disabled={busy||weeks[s]>=99} onClick={()=>setWeeks(v=>({...v,[s]:v[s]+1}))} className="size-7 cursor-pointer rounded-lg bg-white disabled:opacity-40">+</button></div>)}</div>}
    <div className="min-h-0 flex-1 overflow-auto pb-20">{!columns.length?<p className="p-6 text-sm text-slate-500">{data.stages.length?"No weeks selected.":"No EVT, DVT or PVT stages are selected in this project’s HW schedule."}</p>:
    <table className="min-w-full border-separate border-spacing-0 text-sm tabular-nums"><thead className="sticky top-0 z-20 bg-slate-50 text-xs text-slate-600"><tr>
    <th rowSpan={2} className="sticky left-0 z-10 min-w-24 bg-slate-50 px-4 text-left">Function</th><th rowSpan={2} className="sticky left-24 z-10 min-w-20 bg-slate-50 px-3 text-left">Rate</th>
    {data.stages.filter(s=>weeks[s]>0).map(s=><th key={s} colSpan={weeks[s]} className="border-l border-slate-200 px-3 py-3 text-center">{s}</th>)}</tr>
    <tr>{columns.map(({s,w})=><th key={s+w} className={"min-w-24 px-3 py-2 text-right font-medium "+(w===1?"border-l border-slate-200":"")}>WK{w}</th>)}</tr></thead><tbody>
    {FUNCTIONS.map(fn=><Fragment key={fn}>{(["target","cwv"] as const).map((metric,i)=><tr key={metric}>
    {!i&&<th rowSpan={2} className="sticky left-0 min-w-24 border-t border-slate-200 bg-white px-4 text-left font-semibold">{fn}</th>}
    <th className="sticky left-24 border-t border-slate-100 bg-white px-3 py-3 text-left text-xs font-medium text-slate-500">{i?"CWV":"Target"}</th>
    {columns.map(({s,w})=>{const key=rateKey(s,w,fn),r=edits[key]??data.rates[key]??{target:null,cwv:null},v=r[metric];
      const tone=metric==="cwv"?dartCwvTone(r):null, value=v===null?"—":percent(v)+"%";
      return <td key={key} className={"border-t border-slate-100 px-3 py-2 text-right "+(w===1?"border-l":"")}>
      {editing?<label className="inline-flex items-center gap-1 rounded-lg" style={tone?gapColors[tone]:undefined}><input aria-label={[fn,metric,s,"WK"+w].join(" ")} type="number" step="any" min={0} max={100} disabled={busy} defaultValue={v===null?"":percent(v)} onChange={e=>{const el=e.currentTarget,n=el.validity.badInput?NaN:el.value===""?null:el.valueAsNumber/100;setEdits(old=>({...old,[key]:{...(old[key]??r),[metric]:n}}));}} className={"w-16 rounded-lg border border-slate-200 px-1 py-1 text-right invalid:border-red-400 "+(tone?"bg-transparent":"bg-slate-50")}/> %</label>:tone?<GapBadge tone={tone}>{value}</GapBadge>:value}</td>;})}</tr>)}</Fragment>)}</tbody></table>}</div>
    {invalid&&<p role="alert" className="p-2 text-xs text-red-700">Enter a percentage between 0 and 100.</p>}
    {canEdit&&data.stages.length>0&&createPortal(<div className="workspace-floating-actions flex gap-2">{editing&&<button disabled={busy} onClick={reset} className={action+" bg-white"}>Cancel</button>}<button disabled={busy||invalid} onClick={()=>editing?void save():onEdit(true)} className={action+" flex items-center gap-2 text-white "+(editing?"bg-[#0B1220]":"bg-[#2563EB]")}>{!editing&&<PencilSimple size={16}/>} {editing?(busy?"Saving…":"Save"):"Edit"}</button></div>,document.body)}</>}
  </section>;
}
