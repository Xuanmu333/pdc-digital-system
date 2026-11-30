"use client";
import {useState} from "react";
import AppleSelect from "./AppleSelect";
import {customFields,fieldKey,type ThermalEntry,type ThermalScenario} from "@/lib/thermal-mdu30";
const action="rounded-xl bg-[#eef2f7] px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40";
const input="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-200";
export function ThermalSelect({label,value,options,onChange,placeholder}:{label:string;value:string;options:string[];onChange:(v:string)=>void;placeholder?:string}){
  return <div className="grid min-w-[8rem] gap-1 text-xs text-slate-600"><span>{label}</span><AppleSelect ariaLabel={label} value={value} options={[...(placeholder?[{value:"",label:placeholder}]:[]),...options.map(v=>({value:v,label:v}))]} onChange={onChange}/></div>;
}
export default function ThermalMdu30Editor({projects,templates,onCancel,onSaved}:{projects:string[];templates:ThermalScenario[];onCancel:()=>void;onSaved:(result:{headers:string[];rows:string[][]})=>void}){
 const [id]=useState(()=>crypto.randomUUID()),[project,setProject]=useState(""),[form,setForm]=useState(""),[version,setVersion]=useState(""),[posture,setPosture]=useState(""),[started,start]=useState(false);
 const [extra,setExtra]=useState<{id:string;name:string}[]>([]),[newName,setName]=useState(""),[entries,change]=useState<Record<string,ThermalEntry>>({}),[error,fail]=useState(""),[busy,saving]=useState(false),[confirm,setConfirm]=useState(false);
 const items=[...templates.filter(s=>s.version===version),...extra.map(s=>({...s,category:"Additional test",fields:customFields,ambient:null,duration:null}))];
 const pending=Object.values(entries).filter(e=>Object.keys(e.values).length);
 function edit(item:typeof items[number],key:string,value:string){
   const k=posture+"/"+item.id;
   change(prev=>{const values={...prev[k]?.values};if(value.trim())values[key]=value;else delete values[key];return {...prev,[k]:{scenario:item.id,name:item.name,posture,values}}});
 }
 async function save(){
   if(!pending.length||busy)return;saving(true);fail("");
   try{const r=await fetch("/api/function-data/thermal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,form,version,project,entries:pending})});const data=await r.json();if(!r.ok)throw Error(data.error??"Save failed.");onSaved(data);}
   catch(e){fail(e instanceof Error?e.message:"Save failed.");saving(false);}
 }
 return <div className="min-h-0 flex-1 overflow-y-auto bg-[#f7f9fc] p-5 pb-24"><div className="mx-auto max-w-[1200px] rounded-[20px] border border-slate-200 bg-white p-6">
   <h2 className="text-lg font-semibold">Thermal test entry</h2>
   {!started?<><p className="mb-5 mt-1 text-sm text-slate-500">Choose a project and template to start a test.</p><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
     <ThermalSelect label="Project" placeholder="Choose project" options={projects} value={project} onChange={setProject}/>
     <ThermalSelect label="Form factor" placeholder="Choose form factor" options={["Bar","Foldable"]} value={form} onChange={v=>{setForm(v);setPosture("");}}/>
     <ThermalSelect label="Template version" placeholder="Choose version" options={["V09","V10"]} value={version} onChange={setVersion}/>
     {form==="Foldable"&&<ThermalSelect label="Test position" placeholder="Choose position" options={["Close","Open"]} value={posture} onChange={setPosture}/>}
   </div><button className={action+" mt-4"} disabled={!project||!form||!version||!items.length||(form==="Foldable"&&!posture)} onClick={()=>start(true)}>Use template</button></>:
   <fieldset disabled={busy} className="min-w-0"><legend className="mt-1 text-sm text-slate-600">{project} · {form} · {version}</legend>
     {form==="Foldable"&&<div className="my-4 flex gap-2" aria-label="Test position">{["Close","Open"].map(s=><button type="button" key={s} aria-pressed={s===posture} className={action+(s===posture?" !bg-slate-800 !text-white":"")} onClick={()=>setPosture(s)}>{s}</button>)}</div>}
     <p className="my-3 text-xs text-slate-500">Enter only tested items. {form==="Foldable"?"Close and Open keep separate values. ":""}Only filled fields will be saved.</p>
     {items.map(item=>{const draft=entries[posture+"/"+item.id]?.values??{};return <details key={item.id} className="border-t border-slate-100 py-3"><summary className="cursor-pointer text-sm font-semibold">{item.name} <span className="ml-2 text-xs font-normal text-slate-500">{item.category}{item.ambient!==null?" · "+item.ambient+" °C · "+item.duration+" min":""}{Object.keys(draft).length?" · "+Object.keys(draft).length+" entered":""}</span></summary>
     <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">{item.fields.map(f=>{const key=fieldKey(f);return <label key={key} className="grid gap-1 text-xs text-slate-600">{f.label}{item.fields.filter(v=>v.code===f.code).length>1?" · "+f.slot:""}{f.decimal?" (°C)":""}
       <input className={input} value={draft[key]??""} inputMode={f.decimal?"decimal":"text"} maxLength={2000} onChange={e=>edit(item,key,e.target.value)} placeholder="Enter value"/>{(f.limit!==null||f.na)&&<span className="text-[10px] text-slate-500">{f.na?"Limit: N/A":"Limit: "+f.limit+" °C"}</span>}</label>})}</div></details>})}
     <div className="mt-4 flex flex-wrap gap-2"><input aria-label="Additional test name" className={input} maxLength={180} placeholder="Additional test name" value={newName} onChange={e=>setName(e.target.value)}/><button className={action} disabled={!newName.trim()||items.some(i=>i.name.toLowerCase()===newName.trim().toLowerCase())} onClick={()=>{setExtra([...extra,{id:"custom:"+crypto.randomUUID(),name:newName.trim()}]);setName("");}}>Add test item</button></div>
   </fieldset>}
   {error&&<p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
   <div className="workspace-floating-actions flex gap-2 rounded-full bg-white p-1 shadow-lg">{confirm?<><span className="self-center px-2 text-xs">Discard this draft?</span><button className={action} onClick={()=>setConfirm(false)}>Keep editing</button><button className={action} onClick={onCancel}>Discard</button></>:<><button className={action} disabled={busy} onClick={()=>pending.length||extra.length?setConfirm(true):onCancel()}>Cancel</button>{started&&<button className="h-12 rounded-full bg-slate-900 px-6 text-sm font-semibold text-white disabled:opacity-40" disabled={busy||!pending.length} onClick={save}>{busy?"Saving…":"Save test"}</button>}</>}</div>
 </div></div>;
}
