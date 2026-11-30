"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CaretDown, DotsSixVertical, PencilSimple, Plus, Trash } from "@phosphor-icons/react";
import "@/components/ScheduleGenerator.css";
import { invalidateClassificationOrder } from "@/lib/use-classification-order";
import AppleSelect from "@/components/AppleSelect";
import ApplePopover from "@/components/ApplePopover";
import type { Classification } from "@/lib/project-classifications";

const endpoint="/api/admin/project-classifications";
type Draft={kind:Classification["kind"];original?:Classification;name:string;category:Classification["category"]};
const action="rounded-lg px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-40";
const labels={team:"Design Team",family:"Product Family",pd:"PD",vendor:"Vendor"};
const categories=[{value:"",label:"Phone or IoT"},...["Phone","IoT"].map(value=>({value,label:value}))];

export default function ProjectClassifications() {
  const [rows,setRows]=useState<Classification[]|null>(null),[retry,setRetry]=useState(0);
  const [draft,setDraft]=useState<Draft|null>(null),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
  const request=useRef<{attempt:number;result:Promise<Classification[]>}|null>(null);
  useEffect(()=>{
    let active=true;
    if(request.current?.attempt!==retry)request.current={attempt:retry,result:fetch(endpoint,{cache:"no-store"}).then(async r=>{
      if(!r.ok)throw Error();return (await r.json()).options;
    })};
    request.current.result.then(options=>{if(active)setRows(options);}).catch(()=>{if(active)setMessage("Could not load classification options.");});
    return ()=>{active=false;};
  },[retry]);
  const [expanded,setExpanded]=useState<"pd"|"vendor"|null>(null);
  const [tab,setTab]=useState<"team"|"family">("team");
  const [drag,setDrag]=useState<Classification|null>(null),[over,setOver]=useState<string|null>(null);
  const [removal,setRemoval]=useState<Classification|null>(null);
  const deleteAnchor=useRef<HTMLButtonElement>(null);
  async function confirmDelete(){
    if(!removal||draft||saving)return;
    const row=removal;setRemoval(null);setSaving(true);setMessage("");
    try{
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"delete",kind:row.kind,key:row.key,previousName:row.name,previousCategory:row.category})});
      const body=await res.json();if(!res.ok)throw Error(body.error||"Could not delete this option.");
      setRows(all=>all?.filter(r=>r.kind!==row.kind||r.key!==row.key)??null);
      invalidateClassificationOrder();setMessage(row.name+" deleted.");
    }catch(e){setMessage(e instanceof Error?e.message:"Could not delete this option.");}
    finally{setSaving(false);}
  }
  async function move(row:Classification,target:Classification) {
    if(saving||draft||!rows||row.kind!==target.kind||row===target)return;
    const next=[...rows];next.splice(rows.indexOf(target),0,next.splice(rows.indexOf(row),1)[0]);
    setRows(next);
    setSaving(true);setMessage("");
    try {
      const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"move",kind:row.kind,key:row.key,target:target.key,previousOrder:rows.filter(r=>r.kind===row.kind).map(r=>r.key)})});
      const body=await response.json();if(!response.ok){throw Error(body.error||"Could not move option.");}
      invalidateClassificationOrder();setRows(body.options);setMessage("Filter order saved.");
    }catch(e){setRows(rows);setRetry(n=>n+1);setMessage(e instanceof Error?e.message:"Could not move option.");}
    finally{setSaving(false);}
  }
  async function save(e:React.FormEvent) {
    e.preventDefault();if(!draft||saving)return;
    setSaving(true);setMessage("");
    try {
      const {original,kind,name,category}=draft;
      const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind,name,category,key:original?.key,previousName:original?.name,previousCategory:original?.category})});
      const body=await r.json();if(!r.ok)throw Error(body.error||"Save failed.");
      const item:Classification=body.option;
      setRows(all=>original?(all??[]).map(row=>row.kind===kind&&row.key===item.key?item:row):[...(all??[]),item]);
      invalidateClassificationOrder();setDraft(null);setMessage(original?"Saved. Existing projects now use this classification.":"Option added to Roadmap.");
    }catch(e){setMessage(e instanceof Error?e.message:"Could not save.");}
    finally{setSaving(false);}
  }
  function renderGroup(kind:Classification["kind"]):React.ReactNode {
      if(!rows)return null;
      const label=labels[kind],active=draft?.kind===kind, nested=kind==="pd"||kind==="vendor";
      const group=rows.filter(r=>r.kind===kind);
      const editing=active&&draft?.original, adding=active&&!editing;
      const locked=saving||!!(draft&&!adding);
      const newOption:Draft=adding&&draft?draft:{kind,name:"",category:""};
      const cancel=()=>{setDraft(null);setMessage("");};
      return <section key={kind} className={nested?"my-2 ml-3 rounded-xl border border-slate-200/70 bg-slate-50/50 sm:ml-12":""}>
        {nested&&<h3 className="px-4 pt-3 text-xs font-semibold text-slate-600">{kind==="pd"?"PD":"Vendors"} <span className="ml-1 text-slate-400">{group.length}</span></h3>}
        <ul className={nested?"sg-library-list p-3":"sg-library-list sg-library-scroll max-h-[42vh]"}>{group.map((row,index)=>{const child=kind==="team"?(row.key==="Inhouse"?"pd":row.key==="ODM"?"vendor":null):null;
          return <li key={row.key}
          className={drag?.kind===kind&&over===row.key?"bg-blue-50":undefined}
          onDragOver={e=>{if((e.target as Element).closest("li")!==e.currentTarget)return;if(drag?.kind===kind&&drag.key!==row.key){e.preventDefault();e.dataTransfer.dropEffect="move";setOver(row.key);}}}
          onDrop={e=>{if((e.target as Element).closest("li")!==e.currentTarget)return;if(drag?.kind===kind){e.preventDefault();void move(drag,row);}setDrag(null);setOver(null);}}>
          {editing&&editing.key===row.key&&draft?<form className="sg-library-row flex-wrap" onSubmit={save} onKeyDown={e=>{if(e.key==="Escape"&&!saving&&!e.defaultPrevented)cancel();}}>
            <span className="sg-library-index pl-1">{String(index+1).padStart(2,"0")}</span>
            <input autoFocus required aria-label={"Rename "+label} maxLength={80} value={draft.name} disabled={saving} onChange={e=>setDraft({...draft,name:e.target.value})}/>
            {kind==="family"&&<AppleSelect ariaLabel="Product category" className="h-8" options={categories} value={draft.category} disabled={saving} onChange={v=>setDraft({...draft,category:v as Classification["category"]})}/>}
            <button type="button" disabled={saving} className="sg-library-cancel" onClick={cancel}>Cancel</button><button disabled={saving||!draft.name.trim()||(kind==="family"&&!draft.category)} className="sg-library-save">{saving?"Saving…":"Save"}</button>
          </form>:<div className="sg-library-row">
            <span draggable={!draft&&!saving} aria-label={"Drag "+row.name} className="sg-library-grip"
              onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",row.key);setDrag(row);}}
              onDragEnd={()=>{setDrag(null);setOver(null);}}><DotsSixVertical size={18}/></span>
            <span className="sg-library-index">{String(index+1).padStart(2,"0")}</span>
            {child?<button type="button" aria-expanded={expanded===child} aria-controls={"design-options-"+child} disabled={!!draft||saving} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-blue-50" onClick={()=>setExpanded(expanded===child?null:child)}><CaretDown aria-hidden="true" size={14} className={expanded===child?"":"-rotate-90"}/>{row.name}</button>:<span className="min-w-0 flex-1 break-words rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-700">{row.name}</span>}
            {row.category&&<span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">{row.category}</span>}
            {([-1,1] as const).map(step=><button type="button" key={step} className="sg-library-row-action apple-tooltip-trigger" data-tooltip={step<0?"Move up":"Move down"} disabled={!!draft||saving||!group[index+step]} aria-label={`Move ${row.name} ${step<0?"up":"down"}`} onClick={()=>move(row,group[index+step])}>{step<0?<ArrowUp size={15}/>:<ArrowDown size={15}/>}</button>)}
            <button disabled={!!draft||saving} aria-label={"Edit "+row.name} data-tooltip="Edit" className="sg-library-row-action apple-tooltip-trigger" onClick={()=>{setMessage("");setDraft({kind,original:row,name:row.name,category:row.category});}}><PencilSimple size={15}/></button>
            <button type="button" disabled={!!draft||saving} aria-label={"Delete "+row.name} aria-haspopup="dialog" aria-expanded={removal===row} data-tooltip="Delete" className="sg-library-row-action is-delete apple-tooltip-trigger" onClick={e=>{deleteAnchor.current=e.currentTarget;setMessage("");setRemoval(row);}}><Trash size={15}/></button>
          </div>}
          {child&&<div id={"design-options-"+child} hidden={expanded!==child}>{expanded===child&&renderGroup(child)}</div>}
        </li>;})}{!group.length&&<li className="sg-library-state">No {label.toLowerCase()} options yet.</li>}</ul>
        <footer className={nested?"border-t border-slate-100 p-3":"sg-library-footer"}>
          <form onSubmit={save} className="sg-library-add flex-wrap">
            <input aria-label={"New "+label} placeholder={"Add "+label+"…"} disabled={locked} value={newOption.name} maxLength={80} onChange={e=>{setMessage("");setDraft(e.target.value||newOption.category?{...newOption,name:e.target.value}:null);}}/>
            {kind==="family"&&<AppleSelect ariaLabel="New product category" options={categories} className="h-9 bg-slate-50! font-normal! text-slate-700!" value={newOption.category} disabled={locked} onChange={v=>setDraft({...newOption,category:v as Classification["category"]})}/>}
            {adding&&<button type="button" className="bg-slate-100! text-slate-600!" disabled={saving} onClick={cancel}>Cancel</button>}
            <button disabled={locked||!newOption.name.trim()||(kind==="family"&&!newOption.category)}><Plus size={15}/>Add</button>
          </form>
          {!nested&&<div className="sg-library-actions"><span>{kind==="team"?"Expand Inhouse for PDs or ODM for vendors. ":""}Drag to set the filter order. Renaming updates existing projects.</span></div>}
        </footer>
      </section>;
  }
  return <section className="sg-library-inline my-5 overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
    <header className="p-5"><h2 className="font-semibold">Project classifications</h2>
    <p className="text-sm text-slate-500">Maintain the design teams and product families available in Roadmap.</p></header>
    {message&&<p role="status" className="mx-5 mb-3 text-sm text-slate-700">{message} {!rows&&<button className={action} onClick={()=>{setMessage("");setRetry(n=>n+1);}}>Retry</button>}</p>}
    <ApplePopover open={!!removal} anchorRef={deleteAnchor} onClose={()=>setRemoval(null)} ariaLabel="Confirm classification deletion" width={360} className="p-4 text-sm text-slate-700">
      {removal&&<><h3 className="break-words font-semibold">Delete {labels[removal.kind]}: {removal.name}?</h3><p className="mt-2 text-xs">This removes the option from shared settings. Options in use by Roadmap cannot be deleted.</p>
      <div className="mt-4 flex justify-end gap-2"><button type="button" autoFocus className="sg-library-cancel" onClick={()=>{setRemoval(null);deleteAnchor.current?.focus();}}>Cancel</button><button type="button" className="rounded-lg bg-red-700 px-3 text-xs font-semibold text-white" onClick={confirmDelete}>Confirm and delete</button></div></>}
    </ApplePopover>
    {!rows&&!message&&<p role="status" className="mt-4 text-sm text-slate-500">Loading classifications…</p>}
    {rows&&<><nav aria-label="Classification groups" className="sg-library-tabs">{(["team","family"] as const).map(kind=><button key={kind} aria-current={tab===kind?"page":undefined} className={tab===kind?"is-active":""} disabled={!!draft||saving} onClick={()=>{setTab(kind);setMessage("");}}>{labels[kind]}<span>{rows.filter(r=>r.kind===kind).length}</span></button>)}</nav>{renderGroup(tab)}</>}
  </section>;
}
