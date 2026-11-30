import {useId,useRef,useState,type FormEvent} from "react";
import {CaretDown,ListChecks,NotePencil,PencilSimple} from "@phosphor-icons/react";
import AppleDatePicker from "@/components/AppleDatePicker";
import AppleSelect from "@/components/AppleSelect";
import {dimensions,statuses,validDue,type Requirement} from "@/lib/new-requirement";

type Row=Requirement & {projectName:string};
type Assessments=Pick<Requirement,typeof dimensions[number]|"action">;
type ScheduleFields=Pick<Requirement,"due"|"status">;
type Props={canEdit:boolean;onSaved:(id:string,fields:Partial<ScheduleFields>)=>void};
const smallButton="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50";

function RequirementRow({row,canEdit,onSaved}:Props & {row:Row}){
  const panel=useId(),editButton=useRef<HTMLButtonElement>(null),lock=useRef(false);
  const original=useRef<ScheduleFields>({due:row.due,status:row.status});
  const [open,setOpen]=useState(false),[draft,setDraft]=useState<(Assessments & ScheduleFields)|null>(null);
  const [saving,setSaving]=useState(false),[error,setError]=useState("");
  const [detail,setDetail]=useState<Assessments|null>(null),[detailError,setDetailError]=useState(false);
  const pending=useRef(false);
  async function loadDetail(){
    if(pending.current||detail)return;
    pending.current=true;setDetailError(false);
    try{const res=await fetch("/api/new-requirement?id="+encodeURIComponent(row.id),{cache:"no-store"});
      if(!res.ok)throw new Error();const result=await res.json();setDetail({...result.assessments,action:row.action});
    }catch{setDetailError(true);}finally{pending.current=false;}
  }
  function toggle(){setOpen(!open);if(!open)void loadDetail();}
  function finish(){setDraft(null);setError("");requestAnimationFrame(()=>editButton.current?.focus());}
  async function save(e:FormEvent){
    e.preventDefault();if(!canEdit||!draft||!detail||lock.current)return;
    const changes=dimensions.filter(d=>detail[d]!==draft[d]).map(d=>({dimension:d,before:detail[d],after:draft[d]}));
    const action=detail.action===draft.action?undefined:{before:detail.action,after:draft.action};
    const due=draft.due===original.current.due?undefined:{before:original.current.due,after:draft.due};
    const status=draft.status===original.current.status?undefined:{before:original.current.status,after:draft.status};
    if(!changes.length&&!action&&!due&&!status){finish();return;}
    lock.current=true;setSaving(true);setError("");
    try{
      const res=await fetch("/api/new-requirement",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:row.id,changes,action,due,status})});
      const result=await res.json();if(!res.ok)throw new Error(result.error||"Unable to save the assessment.");
      setDetail({...detail,...result.assessments,action:result.action??detail.action});finish();
      onSaved(row.id,{...(due?{due:due.after}:{}),...(status?{status:status.after}:{})});
    }catch(err){setError(err instanceof Error?err.message:"Unable to confirm save. Refresh to check.");}
    finally{lock.current=false;setSaving(false);}
  }
  function field(key:keyof Assessments,label:string){
    if(!draft)return <p className={`whitespace-pre-wrap break-words text-sm leading-relaxed ${detail?.[key]?"text-slate-900":"text-slate-500"}`}>{detail?.[key]||(key==="action"?"No conclusion yet":"Not assessed")}</p>;
    return <textarea aria-label={label} autoFocus={key==="Tech"} disabled={saving} rows={key==="action"?7:2} maxLength={50000} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}
      className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-200"/>;
  }
  return <>
    <tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={toggle}>
      <th scope="row" className="px-3 py-3 font-semibold text-slate-700">{row.projectName}</th>
      <td className="px-3 py-3"><button type="button" aria-expanded={open} aria-controls={panel} onClick={e=>{e.stopPropagation();toggle();}} className="w-full whitespace-pre-line break-words text-left font-medium">{row.description}</button></td>
      <td className="px-3 py-3">{row.from||"—"}</td><td className="px-3 py-3 tabular-nums">{row.date||"—"}</td><td className="px-3 py-3 tabular-nums">{row.due||"—"}</td>
      <td className="px-3 py-3"><div className="flex items-center justify-between gap-2"><span className="rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-800">{row.status}</span><CaretDown aria-hidden="true" className={`motion-safe:transition-transform motion-safe:duration-200 ${open?"rotate-180":""}`}/></div></td>
    </tr>
    <tr aria-hidden={!open}><td colSpan={6} className="p-0">
      <div id={panel} inert={!open} className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(.22,1,.36,1)] ${open?"grid-rows-[1fr]":"grid-rows-[0fr]"}`}>
      <div className="min-h-0 overflow-hidden">{detail?<form aria-label="Impact assessment" onSubmit={save} className="border-b border-slate-200 bg-slate-50 px-4 py-4">
        <div className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section className="min-w-0 px-5 py-4">
            <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900"><ListChecks size={19} aria-hidden="true"/>Impact assessment</h3>
            <dl className="mt-3 divide-y divide-slate-200">{dimensions.map(d=><div key={d} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-3 py-2">
              <dt className="text-xs font-semibold text-slate-600">{d}</dt><dd>{field(d,d)}</dd>
            </div>)}</dl>
          </section>
          <section className="min-w-0 border-slate-200 bg-[#edf3fa] px-5 py-4 max-md:border-t md:border-l">
            <header className="flex items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#234465]"><NotePencil size={19} aria-hidden="true"/>Action &amp; conclusion</h3>
              {canEdit&&!draft&&<button type="button" ref={editButton} className={smallButton+" inline-flex shrink-0 items-center gap-1.5"} onClick={()=>{setError("");original.current={due:row.due,status:row.status};setDraft({...detail,...original.current});}}><PencilSimple aria-hidden="true"/>Edit</button>}
            </header>
            <div className="mt-4">{field("action","Action & conclusion")}</div>
            {draft&&<div className="mt-4 grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2">
              <div className="grid gap-1.5 text-xs font-semibold text-slate-600">Due date<AppleDatePicker ariaLabel="Due date" required allowTbd disabled={saving} value={draft.due} onChange={due=>setDraft({...draft,due})}/></div>
              <div className="grid gap-1.5 text-xs font-semibold text-slate-600">Status<AppleSelect ariaLabel="Requirement status" disabled={saving} value={draft.status} options={statuses.map(value=>({value,label:value}))} onChange={status=>setDraft({...draft,status})}/></div>
            </div>}
          </section>
        </div>
        {error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
        {draft&&<footer className="mt-3 flex justify-end gap-2"><button type="button" disabled={saving} className={smallButton} onClick={finish}>Cancel</button><button disabled={saving||!validDue(draft.due)||!statuses.includes(draft.status)} className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{saving?"Saving…":"Save"}</button></footer>}
      </form>:open&&<p className="p-4 text-sm" role="status">{detailError?<button onClick={loadDetail}>Unable to load assessment. Retry</button>:"Loading impact assessment…"}</p>}</div></div>
    </td></tr>
  </>;
}

export default function RequirementTable({rows,...props}:Props & {rows:Row[]}){
  return <table aria-label="Requirements" className="mt-4 w-full min-w-[850px] table-fixed border-collapse text-left text-sm">
    <colgroup>{["14%","39%","9%","13%","13%","12%"].map((width,i)=><col key={i} style={{width}}/>)}</colgroup>
    <thead className="sticky top-0 z-10 border-y border-slate-200 bg-slate-50 text-xs text-slate-600"><tr>{["Project","Requirement","From","Request date","Due","Status"].map(s=><th key={s} scope="col" className="px-3 py-3 font-semibold">{s}</th>)}</tr></thead>
    <tbody>{rows.map(row=><RequirementRow key={row.id} row={row} {...props}/>)}</tbody>
  </table>;
}
