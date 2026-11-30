import { useId, useState } from "react";
import { X } from "@phosphor-icons/react";
import type { WeeklyRecipient } from "@/lib/weekly-email";

export default function WeeklyRecipientField({label,people,input,disabled,onInput,onAdd,onRemove}:{
  label:"To"|"Cc"; people:WeeklyRecipient[]; input:string; disabled:boolean;
  onInput:(text:string)=>void; onAdd:(text:string)=>void; onRemove:(address:string)=>void;
}){
  const [expanded,setExpanded]=useState(false),id=useId();
  const visible=expanded?people:people.slice(0,3);
  return <div className="space-y-1.5">
    <label htmlFor={id} className="flex items-center gap-2 text-xs font-semibold">{label}
      {people.length>0&&<span className="rounded-full bg-slate-100 px-1.5 text-slate-600">{people.length}</span>}
    </label>
    {people.length>0&&<ul id={id+"-list"} aria-label={label+" recipients"} className="space-y-1">
      {visible.map(({name,address})=><li key={address} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-1">
        <span className="min-w-0 flex-1 break-words text-xs font-medium">{name||address}{name&&<span className="block break-all text-[11px] font-normal text-slate-500">{address}</span>}</span>
        <button type="button" disabled={disabled} aria-label={"Remove "+address+" from "+label} onClick={()=>onRemove(address)} className="apple-tooltip-trigger cursor-pointer rounded-full p-1.5 text-slate-500 hover:bg-slate-200" data-tooltip="Remove recipient"><X size={14}/></button>
      </li>)}
    </ul>}
    {people.length>3&&<button type="button" aria-controls={id+"-list"} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="cursor-pointer text-xs font-semibold text-slate-600">{expanded?"Show less":"Show "+(people.length-3)+" more"}</button>}
    <div className="flex items-center gap-1.5">
      <input id={id} aria-label={label} autoCapitalize="none" spellCheck={false} disabled={disabled} value={input} placeholder="Paste names or emails" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2.5 py-2 text-xs focus:border-slate-400 focus:outline-none" onChange={e=>onInput(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing){e.preventDefault();onAdd(input)}}}
        onPaste={e=>{const pasted=e.clipboardData.getData("text/plain");if(!pasted)return;e.preventDefault();const field=e.currentTarget;onAdd(input.slice(0,field.selectionStart??input.length)+pasted+input.slice(field.selectionEnd??input.length))}}/>
      <button type="button" disabled={disabled||!input.trim()} onClick={()=>onAdd(input)} aria-label={"Add to "+label} className="cursor-pointer rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold disabled:opacity-50">Add</button>
    </div>
  </div>;
}
