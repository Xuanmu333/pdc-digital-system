"use client";
import {useEffect,useId,useRef,useState} from "react";
import {ArrowDown,ArrowUp,DotsSixVertical,Plus,Trash} from "@phosphor-icons/react";
import AppleSelect from "@/components/AppleSelect";
import ApplePopover from "@/components/ApplePopover";
import StandardsSyncButton from "@/components/StandardsSyncButton";
import ScheduleStandards from "@/components/ScheduleStandards";
import "@/components/ScheduleGenerator.css";
import {HEATMAP_FIELDS} from "@/lib/schedule-dashboard";
import {type GroupLayout,standardCards,validStandardCards,type HeatmapTemplate,type MapName,type StandardCard} from "@/lib/heatmap-standards";

const maps=Object.keys(HEATMAP_FIELDS) as MapName[];
const grid="grid grid-cols-[20px_16px_minmax(0,1.5fr)_minmax(0,1fr)_24px_24px_24px] items-center gap-1 sm:grid-cols-[28px_25px_minmax(0,1.5fr)_minmax(0,1fr)_28px_28px_28px] sm:gap-2";
function GroupInput({value,options,label,disabled,onChange}:{value:string;options:string[];label:string;disabled:boolean;onChange:(value:string)=>void}){
  const ref=useRef<HTMLInputElement>(null),id=useId(),[open,setOpen]=useState(false),[active,setActive]=useState(-1);
  const choices=options.filter(g=>g!==value),show=open&&!disabled&&choices.length>0;
  function choose(name:string){onChange(name);setOpen(false);}
  return <><input ref={ref} aria-label={label} role="combobox" aria-controls={id} aria-expanded={show} aria-activedescendant={show&&choices[active]?id+active:undefined} autoComplete="off" disabled={disabled} value={value} maxLength={64} placeholder="Ungrouped" onFocus={()=>{setOpen(true);setActive(-1);}} onBlur={()=>setOpen(false)} onChange={e=>{onChange(e.target.value);setOpen(false);}} onKeyDown={e=>{
    if(choices.length&&(e.key==="ArrowDown"||e.key==="ArrowUp")){e.preventDefault();setOpen(true);setActive(i=>Math.min(choices.length-1,Math.max(0,i+(e.key==="ArrowDown"?1:-1))));}
    if(show&&e.key==="Enter"&&choices[active]){e.preventDefault();choose(choices[active]);}
  }}/><ApplePopover id={id} open={show} anchorRef={ref} onClose={()=>setOpen(false)} role="listbox" ariaLabel="Existing groups" className="apple-select-options" estimatedHeight={Math.min(300,choices.length*36+12)}>{choices.map((g,i)=><button type="button" role="option" id={id+i} tabIndex={-1} key={g} aria-selected={false} className={"apple-option"+(i===active?" is-highlighted":"")} onPointerDown={e=>e.preventDefault()} onPointerMove={()=>setActive(i)} onClick={()=>choose(g)}>{g}</button>)}</ApplePopover></>;
}
export default function ProductStatusSettings(){
  const [scope,setScope]=useState("phone"),[sheet,setSheet]=useState<MapName>("HW Heatmap");
  const [templates,setTemplates]=useState<HeatmapTemplate[]>([]),[options,setOptions]=useState<{value:string;label:string}[]>([]);
  const [draft,setDraft]=useState<StandardCard[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
  const [newName,setNewName]=useState(""),[notice,setNotice]=useState("");
  const [draftLayout,setDraftLayout]=useState<GroupLayout|"unset"|null>(null);
  const dragging=useRef<string|null>(null),list=useRef<HTMLDivElement>(null);
  useEffect(()=>{const ctrl=new AbortController();
    fetch("/api/admin/product-status",{signal:ctrl.signal,cache:"no-store"}).then(async r=>{if(!r.ok)throw Error();const b=await r.json();setOptions(b.options);setTemplates(b.templates);setError("");}).catch(()=>{if(!ctrl.signal.aborted)setError("Could not load settings.");});return ()=>ctrl.abort();
  },[retry]);
  const defaults=standardCards(scope,sheet),template=templates.find(t=>t.scope===scope&&t.sheet===sheet),saved=template?.fields??defaults,fields=draft??saved;
  const groups=[...new Set(fields.map(f=>f.group.trim()).filter(Boolean))];
  const savedLayout=template?.groupLayout??"unset",layout=draftLayout??savedLayout;
  const dirty=!!draft||layout!==savedLayout,locked=busy||dirty||!!newName;
  function change(next:StandardCard[]){setDraft(next);setNotice("");setError("");}
  function edit(id:string,patch:Partial<StandardCard>){change(fields.map(f=>f.id===id?{...f,...patch}:f));}
  function move(from:number,to:number){if(busy||from===to||from<0||to<0||to>=fields.length)return;const next=[...fields];next.splice(to,0,...next.splice(from,1));change(next);}
  function add(){if(!newName.trim()||busy)return;const id="std:"+crypto.randomUUID();change([...fields,{id,label:newName.trim(),group:""}]);setNewName("");requestAnimationFrame(()=>{list.current?.querySelector<HTMLInputElement>(`[data-card="${id}"] input`)?.focus();});}
  async function save(){
    const clean=fields.map(f=>({...f,label:f.label.trim(),group:f.group.trim()}));
    if(!validStandardCards(clean,defaults)){setError("Enter a field name for every row. Names must be unique within a group.");return;}
    setBusy(true);setError("");try{
      const groupLayout=layout==="unset"?null:layout;
      const r=await fetch("/api/admin/product-status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scope,sheet,fields:clean,previous:saved,groupLayout,previousLayout:template?.groupLayout??null})});if(!r.ok)throw Error((await r.json()).error);
      setTemplates(t=>[...t.filter(x=>x.scope!==scope||x.sheet!==sheet),{scope,sheet,fields:clean,groupLayout}]);setDraft(null);setDraftLayout(null);setNotice("Heatmap standards saved.");
    }catch(e){setError(e instanceof Error?e.message:"Save failed.");}finally{setBusy(false);}
  }
  return <div className="space-y-4 pt-5">
    <ScheduleStandards/>
    <section aria-labelledby="heatmap-standards-title" className="sg-library-inline overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
    <header className="flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 id="heatmap-standards-title" className="font-semibold">Heatmap standards</h2><p className="text-sm text-slate-500">Set the fields, groups and order for each product type.</p></div>
    {!!options.length&&<div className="flex items-center gap-2"><span className="text-xs text-slate-500">Product type</span><AppleSelect ariaLabel="Product type" className="h-9" options={options} value={scope} disabled={locked} onChange={v=>{setScope(v);setNotice("");}}/></div>}</header>
    {error&&<div role="alert" className="sg-library-error mx-5">{error} {(!options.length||error.includes("reload")||error.includes("changed"))&&<button onClick={()=>{setDraft(null);setDraftLayout(null);setNewName("");setOptions([]);setError("");setRetry(n=>n+1);}}>Reload settings</button>}</div>}
    {options.length>0?<><nav className="sg-library-tabs" aria-label="Heatmap types">{maps.map(m=><button type="button" key={m} aria-current={sheet===m?"page":undefined} disabled={locked} className={sheet===m?"is-active":""} onClick={()=>{setSheet(m);setNotice("");}}>{m.replace(" Heatmap","")}<span>{m===sheet?fields.length:(templates.find(t=>t.scope===scope&&t.sheet===m)?.fields??standardCards(scope,m)).length}</span></button>)}</nav>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3"><div><h3 id="heatmap-layout-heading" className="text-sm font-medium">Group layout</h3>
      <p className="mt-1 text-xs text-slate-500">{groups.length?"Groups: "+groups.join(" · "):"No named groups"}. Not set keeps the default layout.</p></div>
      <fieldset aria-labelledby="heatmap-layout-heading" disabled={busy}>
        <div className="inline-flex rounded-lg bg-slate-100 p-1">{(["unset","horizontal","vertical"] as const).map(direction=>
          <label key={direction} className="relative cursor-pointer"><input className="peer sr-only" type="radio" name="heatmap-group-layout" checked={layout===direction} onChange={()=>{setDraftLayout(direction===savedLayout?null:direction);setNotice("");}}/>
            <span className="block rounded-md px-2.5 py-1 text-xs text-slate-600 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-slate-900 peer-checked:shadow-sm peer-focus-visible:ring-2 peer-focus-visible:ring-blue-400">{direction==="unset"?"Not set":direction==="horizontal"?"Horizontal":"Vertical"}</span></label>
        )}</div>
      </fieldset>
    </div>
    <div className="flex max-h-[42vh] flex-col">
      <div className="shrink-0 overflow-hidden border-b border-slate-100 bg-white px-[27px] py-2 [scrollbar-gutter:stable] max-[720px]:px-4">
        <div className={grid+" px-2 text-[11px] font-medium text-slate-500"}><span className="col-start-3">Standard field</span><span>Group (optional)</span></div>
      </div>
      <div key={scope+sheet} ref={list} className="min-h-0 overflow-y-auto overscroll-contain px-[27px] pt-1.5 pb-4 [scrollbar-gutter:stable] max-[720px]:px-4"><div className="sg-library-list">
      {fields.map((f,i)=><div className="sg-library-row" style={{display:"grid"}} key={f.id} data-card={f.id} onDragOver={e=>{if(dragging.current&&!busy)e.preventDefault();}} onDrop={e=>{if(!dragging.current)return;e.preventDefault();move(fields.findIndex(v=>v.id===dragging.current),i);dragging.current=null;}}>
        <div className={grid}><span className="sg-library-grip" draggable={!busy} aria-label={"Drag "+f.label} onDragStart={e=>{dragging.current=f.id;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",f.id);}} onDragEnd={()=>{dragging.current=null;}}><DotsSixVertical size={17}/></span>
        <span className="sg-library-index">{String(i+1).padStart(2,"0")}</span><input aria-label={"Field "+(i+1)} disabled={busy} value={f.label} maxLength={100} onChange={e=>edit(f.id,{label:e.target.value})}/>
        <GroupInput label={"Group for field "+(i+1)} disabled={busy} value={f.group} options={groups} onChange={group=>edit(f.id,{group})}/>
        {([-1,1] as const).map(step=><button type="button" key={step} className="sg-library-row-action apple-tooltip-trigger" data-tooltip={step<0?"Move up":"Move down"} aria-label={`Move ${f.label} ${step<0?"up":"down"}`} disabled={busy||!fields[i+step]} onClick={()=>move(i,i+step)}>{step<0?<ArrowUp size={15}/>:<ArrowDown size={15}/>}</button>)}
        <button type="button" className="sg-library-row-action is-delete apple-tooltip-trigger" aria-label={"Delete "+f.label} data-tooltip="Remove from draft" disabled={busy} onClick={()=>change(fields.filter(item=>item.id!==f.id))}><Trash size={15}/></button></div>
      </div>)}{!fields.length&&<p className="sg-library-state">No standard fields. You can still add cards in individual projects.</p>}</div></div>
    </div>
    <footer className="sg-library-footer"><form className="sg-library-add" onSubmit={e=>{e.preventDefault();add();}}><input placeholder={`Add ${sheet.replace(" Heatmap","")} field…`} aria-label="New heatmap field" maxLength={100} disabled={busy} value={newName} onChange={e=>setNewName(e.target.value)}/><button disabled={busy||!newName.trim()}><Plus size={15}/>Add</button></form>
    <div className="sg-library-actions"><span role="status">{notice||"These are editable project defaults. Changes stay in this draft until you confirm sync."}</span>
    {locked&&<button className="sg-library-cancel" disabled={busy} onClick={()=>{setDraft(null);setDraftLayout(null);setNewName("");setError("");}}>Cancel</button>}<StandardsSyncButton disabled={busy||!dirty||!!newName} busy={busy} label="Save and sync" reviews={[{scope:(options.find(o=>o.value===scope)?.label??scope)+" · "+sheet+(layout!==savedLayout?" · Group layout: "+(layout==="unset"?"Not set":layout):""),before:saved.map(f=>({id:f.id,name:[f.group,f.label].filter(Boolean).join(" · ")})),after:fields.map(f=>({id:f.id,name:[f.group,f.label].filter(Boolean).join(" · ")}))}]} onConfirm={save}/></div></footer></>:!error&&<p className="sg-library-state" role="status">Loading heatmap standards…</p>}
    </section></div>;
}
