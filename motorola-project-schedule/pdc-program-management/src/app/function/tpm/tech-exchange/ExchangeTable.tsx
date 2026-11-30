import {useId,useRef,useState,type FormEvent} from "react";
import {CaretDown,ListChecks,NotePencil,PencilSimple} from "@phosphor-icons/react";
import AppleDatePicker from "@/components/AppleDatePicker";
import {fields,required,validDraft,type Entry,type Exchange} from "@/lib/tech-exchange";

const actionButton="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50";
export function ExchangeField({name,value="",inDialog=false}:{name:keyof Exchange;value?:string;inDialog?:boolean}){
  const label=fields.find(([key])=>key===name)![1],must=required.has(name);
  const control="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:outline-blue-300";
  if(name==="exchange_date")return <div className="grid gap-1 text-xs font-semibold text-slate-600">{label} *<AppleDatePicker name={name} ariaLabel={label} required defaultValue={value} inlineCalendar={inDialog}/></div>;
  return <label className="block text-xs font-semibold text-slate-600">{label}{must?" *":""}
    {["topic","key_output","external_attendees","internal_attendees"].includes(name)?
      <textarea name={name} required={must} defaultValue={value} rows={name==="key_output"?4:2} maxLength={12000} className={control}/>:
      <input name={name} required={must} defaultValue={value} maxLength={12000} type={name==="reference_url"?"url":"text"} list={name==="function_name"?"exchange-functions":undefined} className={control}/>}
  </label>;
}
function ExchangeRow({row,canEdit,onSaved}:{row:Entry;canEdit:boolean;onSaved:(r:Entry)=>void}){
  const panel=useId(),[open,setOpen]=useState(false),[original,start]=useState<Entry|null>(null),[error,fail]=useState(""),[saving,busy]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null),lock=useRef(false);
  function finish(){start(null);fail("");requestAnimationFrame(()=>trigger.current?.focus());}
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!canEdit||!original||lock.current)return;
    const draft=Object.fromEntries(new FormData(e.currentTarget));
    if(!validDraft(draft)){fail("Check the required fields, date and reference link.");return;}
    if(fields.every(([k])=>original[k]===draft[k])){finish();return;}
    lock.current=true;busy(true);fail("");
    try{const r=await fetch("/api/tech-exchange",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:original.exchange_id,before:original,draft})});
      const result=await r.json();if(!r.ok)throw Error(result.error||"Unable to save exchange.");
      onSaved(result.entry);finish();
    }catch(e){fail(e instanceof Error?e.message:"Unable to confirm save.");}finally{lock.current=false;busy(false);}
  }
  const show=(key:keyof Exchange)=>original?<ExchangeField key={key} name={key} value={original[key]}/>:<div key={key}>
    <p className="text-xs font-semibold text-slate-600">{fields.find(([k])=>k===key)![1]}</p>
    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-900">{key==="reference_url"&&/^https?:\/\//i.test(row[key].trim())?<a className="text-blue-700 underline" target="_blank" rel="noopener noreferrer" href={row[key]}>Open reference</a>:row[key]||"—"}</p></div>;
  return <><tr className="cursor-pointer border-b border-slate-100 hover:bg-slate-50" onClick={()=>setOpen(!open)}>
    <td className="px-3 py-3 tabular-nums">{row.exchange_date}</td><td className="px-3 py-3">{row.function_name}</td>
    <th scope="row" className="break-words px-3 py-3 font-semibold text-slate-700">{row.organization_name}</th>
    <td className="px-3 py-3"><button type="button" aria-expanded={open} aria-controls={panel} onClick={e=>{e.stopPropagation();setOpen(!open);}} className="flex w-full items-center justify-between gap-3 text-left font-medium"><span className="whitespace-pre-line break-words">{row.topic}</span><CaretDown aria-hidden="true" className={`shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${open?"rotate-180":""}`}/></button></td>
  </tr><tr aria-hidden={!open}><td colSpan={4} className="p-0"><div id={panel} inert={!open} className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(.22,1,.36,1)] ${open?"grid-rows-[1fr]":"grid-rows-[0fr]"}`}>
    <div className="min-h-0 overflow-hidden"><form onSubmit={save} className="border-b border-slate-200 bg-slate-50 px-4 py-4"><fieldset disabled={saving} className="grid overflow-hidden rounded-xl border border-slate-200 bg-white md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="min-w-0 px-5 py-4"><h3 className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900"><ListChecks size={19}/>Meeting details</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">{(original?["exchange_date","function_name","organization_name","topic","convener","location","internal_attendees","external_attendees"] as const:["convener","location","internal_attendees","external_attendees"] as const).map(show)}</div>
      </section>
      <section className="min-w-0 border-slate-200 bg-[#edf3fa] px-5 py-4 max-md:border-t md:border-l"><header className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight text-[#234465]"><NotePencil size={19}/>Outcomes &amp; reference</h3>
        {canEdit&&!original&&<button className={actionButton} type="button" ref={trigger} onClick={()=>start(row)}><PencilSimple/>Edit</button>}
      </header><div className="mt-4 grid gap-4">{show("key_output")}{show("reference_url")}</div></section>
    </fieldset>{error&&<p role="alert" className="mt-2 text-red-700">{error}</p>}
    {original&&<footer className="mt-3 flex justify-end gap-2"><button type="button" disabled={saving} className={actionButton} onClick={finish}>Cancel</button><button disabled={saving} className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white">{saving?"Saving…":"Save"}</button></footer>}
    </form></div></div></td></tr></>;
}
export default function ExchangeTable({entries,...props}:{entries:Entry[];canEdit:boolean;onSaved:(r:Entry)=>void}){
  return <table aria-label="Exchange register" className="w-full min-w-[680px] table-fixed border-collapse text-left text-sm"><colgroup>{["15%","13%","28%","44%"].map(w=><col key={w} style={{width:w}}/>)}</colgroup>
    <thead className="text-xs text-slate-600"><tr>{["Date","Function","Organization","Topic"].map(k=><th key={k} scope="col" className="sticky top-0 z-10 bg-slate-50 px-3 py-3 font-semibold shadow-[inset_0_-1px_0_#e2e8f0]">{k}</th>)}</tr></thead>
    <tbody>{entries.map(row=><ExchangeRow key={row.exchange_id} row={row} {...props}/>)}</tbody></table>;
}
