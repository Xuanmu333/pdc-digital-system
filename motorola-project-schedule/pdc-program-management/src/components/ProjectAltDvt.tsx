"use client";
import { useWorkspaceReads } from "@/lib/workspace-reads";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Check,GearSix,PencilSimple,Plus,UploadSimple} from "@phosphor-icons/react";
import {ALT_VERDICTS,altCaseRows,altRowLabel,altResultValue,altStageColumns,columnPassRate,isAltNumeric,resultRuleName,ordinal,resultKey,type AltData} from "@/lib/alt-dvt";
import AppleSelect from "./AppleSelect";
import AltCaseEditor,{type CasePanel} from "./AltCaseEditor";
import AltCsvImport from "./AltCsvImport";
import TablePagination from "./TablePagination";

const input="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-slate-200";
const action="inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full font-semibold transition-all duration-200 hover:-translate-y-0.5";
const secondary=action+" bg-white px-5 text-[13.5px] text-[#0B1220] shadow-[0_12px_30px_-8px_rgba(15,23,42,0.25)] disabled:opacity-50";
const percent=new Intl.NumberFormat("en-US",{style:"percent",maximumFractionDigits:1});
const verdictOptions=[{value:"",label:"—"},...ALT_VERDICTS.map(value=>({value,label:value}))];
type Props={project:string;editing:boolean;canEdit:boolean;onEdit:(v:boolean)=>void};
export default function ProjectAltDvt({project,editing,canEdit,onEdit}:Props){
 const opener=useRef<HTMLButtonElement>(null);
 const [panel,setPanel]=useState<CasePanel>(null);
 const [importOpen,setImportOpen]=useState(false),[importRevision,setImportRevision]=useState(0);
 const importButton=useRef<HTMLButtonElement>(null);
 function closeImport(){setImportOpen(false);importButton.current?.focus();}
 function closePanel(){setPanel(null);opener.current?.focus({preventScroll:true});}
 const reads=useWorkspaceReads();
 const [data,setData]=useState<(AltData&{canEditLibrary?:boolean})|null>(null),[draft,setDraft]=useState<AltData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
 useEffect(()=>{const c=new AbortController();reads.get<AltData&{canEditLibrary?:boolean}>("/api/alt-dvt?project="+encodeURIComponent(project)).then(b=>{if(!c.signal.aborted){setData(b);setDraft(b);setError("");}}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[project,refresh,reads]);
 const d=editing?draft:data;
 const invalidCase=editing&&draft?.tests.some(t=>t.source==="standard"&&(!t.name.trim()||!t.category.trim()||!t.standard.trim()));
 const invalidNumber=editing&&Object.values(draft?.results??{}).some(v=>Number.isNaN(v));
 async function save(){if(!draft||!canEdit||busy||invalidNumber||invalidCase)return;setBusy(true);setError("");try{
  const res=await fetch("/api/alt-dvt",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({project,draft})});const next=await res.json();if(res.ok||res.status===409)reads.clear();if(!res.ok)throw Error(next.error);setData(next);setDraft(next);onEdit(false);
 }catch(e){setError(e instanceof Error?e.message:"Unable to save.");}finally{setBusy(false);}}
 const items=d?altCaseRows(d).filter(t=>d.selected.includes(t.id)):[],pages=Math.max(1,Math.ceil(items.length/50)),current=Math.min(page,pages);
 const cols=d?altStageColumns(d):[];
 return <section aria-label="ALT/DVT Summary" className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-[#172238]">
 {error&&<p role="alert" className="p-3 text-sm text-red-700">{error} {!editing&&<button onClick={()=>setRefresh(v=>v+1)}>Retry</button>}</p>}
 {!d&&!error&&<p className="p-5 text-sm">Loading test results…</p>}
 {d&&<><div className="min-h-0 flex-1 overflow-auto">
 <table key={importRevision} className="w-full border-separate border-spacing-0 text-left text-sm"><thead className="sticky top-0 z-10 bg-[#F7F8FA] text-xs text-slate-600"><tr>{["Category","Testing standard","Testing item",...cols.map(c=>c.stage+" · "+ordinal(c.rank))].map(title=><th key={title} className="whitespace-nowrap border-b border-slate-200 px-4 py-3">{title}</th>)}</tr>
 {cols.length>0&&<tr className="bg-slate-50"><th scope="row" colSpan={3} className="border-b border-slate-200 px-4 py-2">Pass rate <span className="ml-1 font-normal text-slate-500">Excludes ALT2019 and empty results</span></th>
 {cols.map(({stage,rank})=>{const {passed,total}=columnPassRate(items,d.results,stage,rank);
  return <td key={stage+":"+rank} className="whitespace-nowrap border-b border-slate-200 px-4 py-2 tabular-nums"><strong>{total?percent.format(passed/total):"—"}</strong> <span className="font-normal text-slate-500">({passed}/{total})</span></td>;
 })}</tr>}</thead><tbody>{items.slice((current-1)*50,current*50).map(t=><tr key={t.id} className="hover:bg-slate-50">{[t.category,t.standard,altRowLabel(t)].map((v,i)=><td className="border-b border-slate-100 px-4 py-2.5" key={i}>{v}</td>)}{cols.map(({stage,rank})=>{const k=resultKey(t.id,stage,rank),v=d.results[k]??"";
  const label=[altRowLabel(t),stage,ordinal(rank)].join(" "),change=(value:string|number)=>setDraft({...d,results:{...d.results,[k]:value}});
  const legacy=v!==""&&!Number.isNaN(v)&&altResultValue(resultRuleName(t),v)===null;
  return <td key={k} className="border-b border-slate-100 px-4 py-2">{editing&&d.stages.includes(stage)?<>
   {legacy&&<span className="block text-xs text-slate-500">Recorded: {v}</span>}
   {isAltNumeric(resultRuleName(t))?<input type="number" step="any" inputMode="decimal" aria-label={label} aria-invalid={Number.isNaN(v)} disabled={busy} className={input+" w-24"} defaultValue={Number.isNaN(v)||legacy?"":v} onInput={e=>change(e.currentTarget.validity.badInput?NaN:e.currentTarget.value)}/>
    :<AppleSelect ariaLabel={label} className="h-9 min-w-36 text-xs" value={String(v)} options={verdictOptions} disabled={busy} onChange={change}/>}
   </>:<span className={v==="Fail"?"text-red-700":v==="Pass"?"text-emerald-700":""}>{v===""?"—":v}</span>}</td>;})}</tr>)}</tbody></table>
 {!items.length&&<p className="p-5 text-sm text-slate-500">No tests selected for this project.</p>}</div>
 {pages>1&&<div className={editing?"mb-28 sm:mb-14":""}><TablePagination compact label="ALT/DVT test pages" page={current} pages={pages} canPrevious={current>1} canNext={current<pages} onPrevious={()=>setPage(current-1)} onNext={()=>setPage(current+1)}/></div>}
 {editing&&canEdit&&createPortal(<AltCaseEditor project={project} data={d} open={panel==="library"&&!data?.canEditLibrary?null:panel} busy={busy} close={closePanel} change={(next,added)=>{setDraft(next);setPage(added?Math.ceil(next.selected.length/50):1);}}/>,document.body)}
 {editing&&canEdit&&importOpen&&createPortal(<AltCsvImport project={project} data={d} dirty={draft!==data} close={closeImport} apply={(next,fresh)=>{setData(fresh);setDraft(next);setError("");setPage(1);setImportRevision(v=>v+1);closeImport();}}/>,document.body)}
 {canEdit&&createPortal(<div className="workspace-floating-actions flex max-w-[calc(100vw-3.5rem)] flex-wrap items-center justify-end gap-2">
  {editing&&<>
   <button type="button" ref={importButton} className={secondary} disabled={busy||invalidCase||invalidNumber} onClick={()=>{setPanel(null);setImportOpen(true);}}><UploadSimple size={16}/>Import CSV</button>
   <button type="button" className={secondary} disabled={busy} aria-expanded={panel==="add"} aria-controls={panel==="add"?"alt-case-panel":undefined} onClick={e=>{opener.current=e.currentTarget;setPanel(panel==="add"?null:"add");}}><Plus size={16} weight="bold" aria-hidden="true"/>Add test case</button>
   {data?.canEditLibrary&&<button type="button" className={secondary} disabled={busy} aria-expanded={panel==="library"} aria-controls={panel==="library"?"alt-case-panel":undefined} onClick={e=>{opener.current=e.currentTarget;setPanel(panel==="library"?null:"library");}}><GearSix size={16} aria-hidden="true"/>Edit standard library</button>}
   <button type="button" className={secondary} disabled={busy} onClick={()=>{setDraft(data);setError("");onEdit(false);}}>Cancel</button>
  </>}
  <button type="button" className={action+" px-6 text-[14px] text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] disabled:opacity-60 "+(editing?"bg-[#0B1220] hover:bg-[#1F2937]":"bg-[#2563EB] hover:bg-[#1d4ed8]")} disabled={busy||invalidNumber||invalidCase} onClick={()=>{if(editing)void save();else{setPanel(null);setDraft(data);onEdit(true);}}}>{editing?<Check size={15} weight="bold" aria-hidden="true"/>:<PencilSimple size={15} weight="bold" aria-hidden="true"/>}{editing?(busy?"Saving…":"Save"):"Edit"}</button>
 </div>,document.body)}</>}</section>;
}
