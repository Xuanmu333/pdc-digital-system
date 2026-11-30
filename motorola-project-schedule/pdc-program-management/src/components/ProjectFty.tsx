"use client";
import { useWorkspaceReads } from "@/lib/workspace-reads";
import { Fragment, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PencilSimple } from "@phosphor-icons/react";
import StageWeekTrend from "./StageWeekTrend";
import TablePagination from "./TablePagination";
import { type MetricKind, type FtyStage, type FtyWeek, gap, sortWeeks, stageLabel, weekKey } from "@/lib/fty";

type Data={version:string;stages:FtyStage[];rows:FtyWeek[]};
const number=(v:number)=>Number((100*v).toFixed(8));
const pct=(v:number|null)=>v===null?"—":number(v)+"%";
const action="h-12 cursor-pointer rounded-full px-6 text-sm font-semibold shadow-lg disabled:cursor-default disabled:opacity-50";
type Props={kind?:MetricKind;project:string;canEdit:boolean;editing:boolean;onEdit:(v:boolean)=>void};
export default function ProjectFty({kind="fty",project,canEdit,editing,onEdit}:Props){
 const reads=useWorkspaceReads();
 const titc=kind==="titc",title=titc?"TITC":"First time yield",metricLabel=titc?"TITC":"FTY";
 const groups=titc?[{name:"TI",target:"target",cwv:"cwv"},{name:"TC",target:"tcTarget",cwv:"tcCwv"}] as const:[{name:"",target:"target",cwv:"cwv"}] as const;
 const [data,setData]=useState<Data|null>(null),[rows,setRows]=useState<FtyWeek[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[reload,setReload]=useState(0),[page,setPage]=useState(1);
 useEffect(()=>{const c=new AbortController();reads.get<Data>("/api/"+kind+"?project="+encodeURIComponent(project)).then(b=>{if(!c.signal.aborted){setData(b);setRows(b.rows);setError("");}}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return ()=>c.abort();},[project,reload,kind,reads]);
 async function save(){if(!data||busy)return;setBusy(true);setError("");try{const res=await fetch("/api/"+kind,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({project,version:data.version,rows})});const b=await res.json();if(res.ok||res.status===409)reads.clear();if(!res.ok)throw Error(b.error);setData(b);setRows(b.rows);onEdit(false);}catch(e){setError(e instanceof Error?e.message:"Unable to save "+metricLabel+".");}finally{setBusy(false);}}
 const pages=Math.max(1,Math.ceil(rows.length/50)),current=Math.min(page,pages),invalid=rows.some(r=>[r.target,r.cwv,...(titc?[r.tcTarget??null,r.tcCwv??null]:[])].some(v=>v!==null&&(!Number.isFinite(v)||v<0||v>1)));
 function add(stage:FtyStage){const week=Math.max(stage==="OK2Ship"?-1:0,...rows.filter(r=>r.stage===stage).map(r=>r.week))+1;if(week>99)return;const r={stage,week,target:null,cwv:null,...(titc?{tcTarget:null,tcCwv:null}:{})};const next=sortWeeks([...rows,r],kind);setRows(next);setPage(Math.floor(next.indexOf(r)/50)+1);}
 return <section aria-label={title} className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-black/[0.065] bg-white text-[#172238]">
 {error&&<p role="alert" className="m-3 rounded-xl bg-red-50 p-3 text-xs text-red-800">{error} {!editing&&<button className="cursor-pointer underline" onClick={()=>setReload(v=>v+1)}>Retry</button>}</p>}
 {!data&&!error&&<p role="status" className="p-5 text-sm text-slate-500">Loading {metricLabel}…</p>}
 {data&&<><div className="min-h-0 flex-1 overflow-auto"><StageWeekTrend kind={kind} rows={rows}/><table className={"w-full text-left text-sm tabular-nums "+(titc?"min-w-[760px]":"min-w-[470px]")}><thead className="sticky top-0 z-10 bg-[#F7F8FA] text-xs text-slate-600"><tr>{["Stage / week",...groups.flatMap(g=>["Target","CWV","Gap"].map(n=>g.name?g.name+" "+n:n)),...(editing?["Weeks"]:[])].map((v,i)=><th key={v} className={"px-4 py-3 font-medium "+(i?"text-right":"")}>{v}</th>)}</tr></thead><tbody>
 {rows.slice((current-1)*50,current*50).map(r=>{const label=stageLabel(r.stage)+(r.week?"+"+r.week+"W":"");return <tr key={weekKey(r)} className="border-b border-black/[.045] hover:bg-slate-50/60"><th scope="row" className="whitespace-nowrap px-4 py-2.5 font-medium">{label}</th>
 {groups.map(group=>{const diff=gap({target:r[group.target]??null,cwv:r[group.cwv]??null});return <Fragment key={group.name}>{([group.target,group.cwv] as const).map(k=><td key={k} className="px-4 py-2 text-right">{editing?<label className="inline-flex items-center gap-1"><input aria-label={label+" "+k} type="number" step="any" min={0} max={100} disabled={busy} defaultValue={r[k]==null?"":number(r[k])} className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-right outline-none focus:ring-2 focus:ring-slate-300 invalid:border-red-300" onChange={e=>{const v=e.currentTarget.validity.badInput?NaN:e.target.value===""?null:e.target.valueAsNumber/100;setRows(all=>all.map(x=>weekKey(x)===weekKey(r)?{...x,[k]:v}:x));}}/>%</label>:pct(r[k]??null)}</td>)}
 <td className={"px-4 py-2 text-right font-medium "+(diff!==null&&diff<0?"text-emerald-700":diff!==null&&diff>0?"text-red-700":"text-slate-500")}>{diff!==null&&Number.isFinite(diff)?(diff>0?"+":"")+pct(diff):"—"}</td></Fragment>;})}
 {editing&&<td className="px-4 py-2 text-right"><button type="button" disabled={busy} aria-label={"Remove "+label} onClick={()=>setRows(v=>v.filter(x=>weekKey(x)!==weekKey(r)))} className="cursor-pointer rounded-lg bg-slate-100 px-2.5 py-1 text-xs">Remove</button></td>}</tr>;})}
 </tbody></table>{!rows.length&&<p className="p-5 text-sm text-slate-500">{data.stages.length?"No weeks to display.":"No matching HW stages are selected for this project."}</p>}
 {editing&&<div className="flex flex-wrap items-center gap-2 p-4"><span className="text-xs text-slate-500">Add a week</span>{data.stages.map(stage=><button key={stage} disabled={busy||rows.some(r=>r.stage===stage&&r.week>=99)} onClick={()=>add(stage)} className="cursor-pointer rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium">+ {stageLabel(stage)}</button>)}</div>}</div>
 {pages>1&&<TablePagination label={metricLabel+" weeks"} compact page={current} pages={pages} canPrevious={current>1} canNext={current<pages} onPrevious={()=>setPage(current-1)} onNext={()=>setPage(current+1)}/>}
 {invalid&&<p role="alert" className="px-4 py-2 text-xs text-red-700">Enter a percentage between 0 and 100.</p>}
 {canEdit&&createPortal(<div className="workspace-floating-actions flex items-center gap-2">{editing&&<button className={action+" bg-white"} disabled={busy} onClick={()=>{setRows(data.rows);setError("");onEdit(false);setReload(v=>v+1);}}>Cancel</button>}<button className={action+" flex items-center gap-2 text-white "+(editing?"bg-[#0B1220]":"bg-[#2563EB] hover:bg-[#1d4ed8]")} disabled={busy||invalid} onClick={()=>editing?void save():onEdit(true)}>{!editing&&<PencilSimple size={15}/>} {editing?(busy?"Saving…":"Save"):"Edit"}</button></div>,document.body)}</>}</section>;
}
