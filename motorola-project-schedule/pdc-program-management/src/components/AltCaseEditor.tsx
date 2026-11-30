"use client";
import {useEffect,useRef,useState,type RefObject} from "react";
import {AnimatePresence,motion,useReducedMotion} from "framer-motion";
import {DotsSixVertical,Plus,X} from "@phosphor-icons/react";
import {ALT_PRODUCT_TYPES,type AltData,type AltTest} from "@/lib/alt-dvt";
import AppleSelect from "./AppleSelect";
import AppleMultiSelect from "./AppleMultiSelect";
import AltTemplateExport from "./AltTemplateExport";


const fields=["category","standard","name"] as const;
const labels={category:"Category",standard:"Testing standard",name:"Test case name"};
const blank={category:"",standard:"",name:""};
const panel="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4";
const button="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50";
function CaseVariants({data:d,change}:{data:AltData;change:(next:AltData)=>void}){
 const [caseId,setCaseId]=useState(""),[newNote,setNewNote]=useState("");
 const rows=d.caseRows??[],active=new Set(d.selected);
 const choices=d.tests.filter(t=>active.has(t.id)||rows.some(r=>r.caseId===t.id&&active.has(r.id)));
 const base=choices.find(t=>t.id===caseId),group=rows.filter(r=>r.caseId===caseId);
 const input="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-slate-200";
 function setNote(id:string,note:string){
  change({...d,caseRows:rows.some(r=>r.id===id)?rows.map(r=>r.id===id?{...r,note}:r):[...rows,{id,caseId,note}]});
 }
 const note=newNote.trim(),duplicate=group.some(r=>r.note.trim().toLowerCase()===note.toLowerCase());
 return <section className={panel} aria-label="Colorways and retests"><div><h3 className="text-sm font-semibold">Colorways &amp; retests</h3>
  <p className="mt-1 text-xs text-slate-500">Split a project test into rows. Each row keeps its own results.</p></div>
  {choices.length?<AppleSelect ariaLabel="Testing item to split" wrapOptions value={base?.id??""} options={[{value:"",label:"Choose a project test"},...choices.map(t=>({value:t.id,label:[t.category,t.standard,t.name].join(" · ")}))]} onChange={id=>{setCaseId(id);setNewNote("");}}/>:<p className="text-xs text-slate-500">Select a standard or custom case first.</p>}
  {base&&<><label className="grid gap-1 text-xs text-slate-600">Original row note
   <input className={input} maxLength={120} placeholder="Optional · e.g. 一配色" value={group.find(r=>r.id===caseId)?.note??""} onChange={e=>setNote(caseId,e.target.value)}/></label>
   {group.filter(r=>r.id!==caseId).map(r=><div key={r.id} className="flex items-center gap-2">
    <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" aria-label={"Include row "+r.note} checked={active.has(r.id)} onChange={e=>change({...d,selected:e.target.checked?[...d.selected,r.id]:d.selected.filter(s=>s!==r.id)})}/>Include</label>
    <input className={input} aria-label="Additional row note" maxLength={120} value={r.note} onChange={e=>setNote(r.id,e.target.value)}/></div>)}
   <label className="grid gap-1 text-xs text-slate-600">New row note<input className={input} maxLength={120} placeholder="e.g. 二配色 or TCC 复测" value={newNote} onChange={e=>setNewNote(e.target.value)}/></label>
   {note&&duplicate&&<p className="text-xs text-red-700">This note already exists for this case.</p>}
   <button className={button} type="button" disabled={!note||duplicate} onClick={()=>{const id="row-"+crypto.randomUUID();change({...d,caseRows:[...rows,{id,caseId,note}],selected:[...d.selected,id]});setNewNote("");}}>+ Add row</button></>}
 </section>;
}
function CaseFields({label,values,change,firstInput}:{firstInput?:RefObject<HTMLInputElement|null>;label:string;values:typeof blank;change:(k:keyof typeof blank,v:string)=>void}){
 return <div className="grid gap-3">{fields.map(k=><label key={k} className="grid gap-1 text-xs text-slate-600">{labels[k]}<input ref={k==="category"?firstInput:undefined} aria-label={label+" "+labels[k]} className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 outline-none focus:ring-2 focus:ring-slate-200" maxLength={500} value={values[k]} onChange={e=>change(k,e.target.value)}/></label>)}</div>;
}
export type CasePanel="add"|"library"|null;
export default function AltCaseEditor({project,data:d,change,open,busy,close}:{project:string;data:AltData;open:CasePanel;busy:boolean;close:()=>void;change:(next:AltData,added?:boolean)=>void}){
 const [activeId,setActiveId]=useState(""),[custom,setCustom]=useState(blank);
 const [filter,setFilter]=useState(""),[newType,setNewType]=useState<string|null>(null);
 const reduced=useReducedMotion();
 const library=useRef<HTMLButtonElement>(null),customInput=useRef<HTMLInputElement>(null);
 const [dragId,setDragId]=useState(""),[dropMark,setDropMark]=useState("");
 useEffect(()=>{if(!open)return;const target=open==="library"?library.current:customInput.current;target?.focus({preventScroll:true});},[open]);
 const shared=d.tests.filter(t=>t.source==="standard"),customs=d.tests.filter(t=>t.source==="custom");
 const types=Array.from(new Set([...ALT_PRODUCT_TYPES,...shared.map(t=>t.productType),filter].filter((v):v is string=>!!v)));
 const standards=shared.filter(t=>!filter||t.productType===filter);
 const projectStandards=shared.filter(t=>d.projectType&&t.productType?.toLowerCase()===d.projectType.toLowerCase());
 function typeFilter(){
  return <div className="space-y-2"><p className="text-xs font-semibold text-slate-600">Product type</p>
   <div className="flex flex-wrap gap-1">{["",...types].map(v=><button key={v} type="button" aria-pressed={filter===v} className={"rounded-full px-3 py-1.5 text-xs font-medium "+(filter===v?"bg-[#172238] text-white":"bg-slate-100 text-slate-600")} onClick={()=>setFilter(v)}>{v||"All"}</button>)}
   <button type="button" className={button} onClick={()=>setNewType("")}>+ New type</button></div>
   {newType!==null&&<div className="flex gap-2"><input autoFocus aria-label="New product type" maxLength={80} value={newType} onChange={e=>setNewType(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs" placeholder="Product type name"/>
    <button type="button" className={button} disabled={!newType.trim()} onClick={()=>{setFilter(types.find(v=>v.toLowerCase()===newType.trim().toLowerCase())??newType.trim());setNewType(null);}}>Use type</button></div>}</div>;
 }

 const options=(tests:AltTest[])=>tests.map(t=>({value:t.id,label:[t.productType,t.category,t.standard,t.name].filter(Boolean).join(" · ")}));
 function picker(tests:AltTest[],label:string,showSelectAll=false){
  const ids=new Set(tests.map(t=>t.id));
  const selected=d.selected.filter(id=>ids.has(id)),all=selected.length===ids.size;
  const select=(next:string[])=>{
   const off=new Set(selected.filter(id=>!next.includes(id)));
   const hide=new Set((d.caseRows??[]).filter(r=>off.has(r.caseId)).map(r=>r.id));
   change({...d,selected:[...d.selected.filter(id=>!ids.has(id)&&!hide.has(id)),...next]});
  };
  const menu=<AppleMultiSelect showTruncatedLabel ariaLabel={label} options={options(tests)} values={selected} emptyLabel="None selected" summaryPrefix="Cases" onChange={select}/>;
  if(!showSelectAll)return menu;
  return <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">{menu}
   <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
    <input type="checkbox" aria-label="Select all standard test cases" className="h-4 w-4 accent-slate-900" checked={all}
     ref={el=>{if(el)el.indeterminate=selected.length>0&&!all;}} onChange={e=>select(e.target.checked?[...ids]:[])}/>Select all
   </label></div>;
 }
 function move(id:string,to:number){
  const from=standards.findIndex(t=>t.id===id);
  if(busy||from<0||to<0||to>=standards.length||from===to)return;
  const ordered=[...standards];ordered.splice(to,0,ordered.splice(from,1)[0]);let i=0;
  change({...d,tests:d.tests.map(t=>t.source==="standard"&&(!filter||t.productType===filter)?ordered[i++]:t)});
 }
 function finishDrag(){setDragId("");setDropMark("");}
 function addStandard(){
  const id="standard-"+crypto.randomUUID();
  change({...d,tests:[{id,source:"standard",productType:filter||"Phone",...blank},...d.tests]});setActiveId(id);
 }
 const title=open==="library"?"Edit standard library":"Add test case";
 const offset={opacity:0,x:reduced?0:24,scale:reduced?1:0.985};
 return <AnimatePresence>{open&&<motion.aside id="alt-case-panel" role="dialog" aria-labelledby="alt-case-title" initial={offset} animate={{opacity:1,x:0,scale:1}} exit={offset} transition={{type:"spring",bounce:0,duration:reduced?0:0.34}} onKeyDown={e=>{if(e.key==="Escape"&&!e.currentTarget.querySelector('[role="combobox"][aria-expanded="true"]')){e.stopPropagation();close();}}}
  className="fixed bottom-36 right-5 top-[92px] z-[65] flex w-[min(520px,calc(100vw-40px))] flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white/92 text-[#172238] shadow-[0_30px_90px_-32px_rgba(11,18,32,0.38)] backdrop-blur-2xl sm:bottom-24">
  <header className="flex items-start justify-between border-b border-black/[0.06] px-5 py-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">ALT/DVT Summary</p><h2 id="alt-case-title" className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0B1220]">{title}</h2></div>
   <button type="button" aria-label={"Close "+title} onClick={close} className="grid h-8 w-8 place-items-center rounded-full bg-[#F0F3F8] text-[#64738A] active:scale-[0.94]"><X size={16} weight="bold"/></button></header>
  <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5"><fieldset disabled={busy} className="min-w-0 space-y-3">
  {open==="library"?<div className="space-y-3">
    <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Shared library <span className="ml-1 text-xs font-normal text-slate-500">{standards.length}</span></h3>
     <button type="button" ref={library} className={button+" inline-flex items-center gap-1"} onClick={addStandard}><Plus size={14}/>Add standard case</button></div>
    <p className="text-xs leading-relaxed text-slate-500">Select a case to edit it. Drag its handle to reorder, or focus the handle and use ↑ / ↓. Save applies changes to all projects.</p>
    {typeFilter()}
    <ol aria-label="Shared standard cases" className="space-y-1">{standards.map((t,i)=><li key={t.id}
     className={"rounded-xl border bg-white "+(dropMark===t.id+"before"?"border-t-blue-500":dropMark===t.id+"after"?"border-b-blue-500":"border-slate-100")+(dragId===t.id?" opacity-55":"")}
     onDragOver={e=>{if(!dragId||busy)return;e.preventDefault();e.dataTransfer.dropEffect="move";const rect=e.currentTarget.getBoundingClientRect();setDropMark(t.id+(e.clientY<rect.top+rect.height/2?"before":"after"));}}
     onDrop={e=>{if(!dragId)return;e.preventDefault();const rect=e.currentTarget.getBoundingClientRect();const slot=i+Number(e.clientY>=rect.top+rect.height/2);move(dragId,slot-Number(standards.findIndex(s=>s.id===dragId)<slot));finishDrag();}}>
     <div className="flex items-center gap-2 px-2"><button type="button" draggable={!busy} aria-label={"Reorder "+(t.name||"new case")}
      className="grid h-9 w-8 shrink-0 cursor-grab place-items-center rounded-lg text-slate-400 hover:bg-slate-100 active:cursor-grabbing"
      onDragStart={e=>{e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",t.id);if(e.currentTarget.parentElement)e.dataTransfer.setDragImage(e.currentTarget.parentElement,18,18);setDragId(t.id);}} onDragEnd={finishDrag}
      onKeyDown={e=>{if(e.key==="ArrowUp"||e.key==="ArrowDown"){e.preventDefault();move(t.id,i+(e.key==="ArrowUp"?-1:1));}}}><DotsSixVertical size={20}/></button>
      <span className="w-6 text-right text-xs tabular-nums text-slate-400">{i+1}</span>
      <button type="button" aria-expanded={activeId===t.id} className="min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-slate-50" onClick={()=>setActiveId(activeId===t.id?"":t.id)}>
       <span className="block break-words text-sm font-semibold">{t.name||"New standard case"}</span><span className="block break-words text-xs text-slate-500">{[t.productType,t.category,t.standard].filter(Boolean).join(" · ")}</span></button></div>
     {activeId===t.id&&<div className="space-y-3 border-t border-slate-100 p-3"><div className="grid gap-1 text-xs text-slate-600">Product type<AppleSelect ariaLabel="Standard product type" options={types.map(value=>({value,label:value}))} value={t.productType??""} onChange={value=>change({...d,tests:d.tests.map(s=>s.id===t.id?{...s,productType:value}:s)})}/></div><CaseFields label="Standard" values={t} change={(k,v)=>change({...d,tests:d.tests.map(s=>s.id===t.id?{...s,[k]:v}:s)})}/></div>}
    </li>)}</ol>
   </div>:<>
  <section className={panel} aria-label="Shared standard test cases">
   <div><h3 className="text-sm font-semibold">Standard test cases</h3><p className="mt-1 text-xs text-slate-500">Select cases from the shared library for this project.</p></div>
   <p className="text-xs font-medium text-slate-600">Roadmap product type · {d.projectType||"Not set"}</p>
   {projectStandards.length?picker(projectStandards,"Standard cases for this project",true):<p className="text-xs text-slate-500">{d.projectType?"No shared standards for this product type yet.":"Set Product Family in Roadmap to see matching standards."}</p>}
  </section>
  <section className={panel} aria-label="Project custom test cases"><h3 className="text-sm font-semibold">Custom test cases</h3><p className="text-xs text-slate-500">Added manually for this project only. These cases are not shared.</p>
   {customs.length>0&&picker(customs,"Custom cases for this project")}
   <CaseFields label="Custom" firstInput={customInput} values={custom} change={(k,v)=>setCustom({...custom,[k]:v})}/>
   <button type="button" className={button} disabled={fields.some(k=>!custom[k].trim())} onClick={()=>{const id="custom-"+crypto.randomUUID();change({...d,tests:[...d.tests,{id,...custom,source:"custom"}],selected:[...d.selected,id]},true);setCustom(blank);}}>Add custom case</button>
  </section>
  <CaseVariants data={d} change={change}/>
  <section className={panel}><p className="text-xs font-semibold">Suppliers per HW stage</p><div className="flex flex-wrap gap-3">{d.stages.map(stage=><label key={stage} className="grid gap-1 text-xs text-slate-600">{stage}<input className={"w-20 rounded-xl border border-slate-200 bg-white px-3 py-2"} aria-label={stage+" supplier count"} type="number" min={0} max={99} value={d.suppliers[stage]??0} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=0&&n<=99)change({...d,suppliers:{...d.suppliers,[stage]:n}});}}/></label>)}{!d.stages.length&&<p className="text-xs text-slate-500">No EVT / DVT / PVT stages selected in HW Schedule.</p>}</div></section>
  <AltTemplateExport project={project} data={d}/></>}
  </fieldset></div></motion.aside>}</AnimatePresence>;
}
