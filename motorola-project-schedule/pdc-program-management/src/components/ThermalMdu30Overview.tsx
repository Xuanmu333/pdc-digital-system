"use client";
import {useMemo,useState} from "react";
import {SURFACES,readingStatus,summarizeThermalReadings,type ThermalScenario} from "@/lib/thermal-mdu30";
import {ThermalSelect} from "./ThermalMdu30Editor";

export default function ThermalMdu30Overview({headers,rows,templates}:{headers:string[];rows:string[][];templates:ThermalScenario[]}){
 const [version,setVersion]=useState(""),[position,setPosition]=useState(""),[risk,setRisk]=useState("");
 const [surface,setSurface]=useState("");
 const snapshot=useMemo(()=>{
   const at=(r:string[],h:string)=>r[headers.indexOf(h)]?.trim()??"";
   return rows.map(r=>{
     const project=at(r,"Project"),v=at(r,"Scenarios"),name=at(r,"Test scenarios"),category=at(r,"Category"),id=at(r,"Scenario ID"),slot=at(r,"Slot");
     const form=at(r,"Form factor"),posture=form==="Foldable"?at(r,"Posture"):form;
     const matches=templates.filter(s=>s.version===v&&(id?s.id===id:s.name.trim()===name&&s.category.trim()===category));
     const cells=SURFACES.map(label=>{const value=at(r,label);return {value,...readingStatus(value,matches.length===1?matches[0].fields:[],label,slot)};});
     return {project,v,name,category,slot,posture:posture||"Not recorded",cells};
   });
 },[rows,headers,templates]);
 const context=useMemo(()=>snapshot.filter(r=>(!version||r.v===version)&&(!position||r.posture===position)),[snapshot,version,position]);
 const {surfaces,exceptions}=useMemo(()=>summarizeThermalReadings(context),[context]);
 const selected=SURFACES.indexOf(surface);
 const shown=context.filter(r=>selected<0?(!risk||r.cells.some(c=>c.status==="over")):(risk?r.cells[selected].status==="over":!!r.cells[selected].value));
 const largest=exceptions.filter(e=>!surface||e.surface===surface).slice(0,3);
 const comparable=surfaces.some(s=>(!surface||surface===s.label)&&s.rated>0);
 const stats=[["Projects",new Set(context.map(r=>r.project)).size],["Recorded readings",surfaces.reduce((n,s)=>n+s.recorded,0)],["Above limit",exceptions.length],["No comparable limit",surfaces.reduce((n,s)=>n+s.recorded-s.rated,0)]];
 return <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#f7f9fc] p-4 sm:p-5">
   <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-slate-500">Thermal MDU30</p><h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Surface temperatures</h2></div>
   <div className="flex flex-wrap gap-2"><ThermalSelect label="Version" value={version} placeholder="All versions" options={["V09","V10"]} onChange={setVersion}/><ThermalSelect label="Device state" value={position} placeholder="All states" options={["Bar","Close","Open","Not recorded"]} onChange={setPosition}/></div></div>
   <dl className="my-4 grid grid-cols-2 gap-3 xl:grid-cols-4">{stats.map(([label,value])=><div key={label} className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd></div>)}</dl>
   <div className="mb-4 grid gap-4 xl:grid-cols-2">
     <section className="rounded-[18px] border border-slate-200 bg-white p-4">
       <div className="flex items-baseline justify-between gap-2"><h3 className="text-sm font-semibold">Above-limit rate by surface</h3>{surface&&<button type="button" onClick={()=>setSurface("")} className="rounded px-1 text-xs font-medium text-blue-700 hover:underline">Clear selection</button>}</div>
       <p className="mt-1 text-xs text-slate-500">Above limit / readings with a limit. Select a surface to inspect its results.</p>
       <div className="mt-3 space-y-0.5">{surfaces.map(s=>{
         const rate=s.rated?s.over/s.rated*100:null;
         return <button type="button" key={s.label} aria-pressed={surface===s.label} onClick={()=>setSurface(surface===s.label?"":s.label)} className={"grid w-full grid-cols-[minmax(80px,1.1fr)_minmax(28px,1fr)_minmax(82px,auto)] items-center gap-2 rounded-lg px-2 py-2 text-left text-xs focus-visible:outline-blue-500 active:bg-slate-100 "+(surface===s.label?"bg-blue-50 text-blue-900":"hover:bg-slate-50")}>
           <span className="font-medium">{s.label}</span><span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full origin-left rounded-full bg-rose-400 motion-safe:transition-transform" style={{transform:"scaleX("+((rate??0)/100)+")"}}/></span>
           <span className="text-right tabular-nums">{rate===null?<span className="text-slate-500">{s.recorded?"No limit":"No readings"}</span>:<><strong>{Math.round(rate)}%</strong> <span className="text-slate-500">· {s.over}/{s.rated}</span></>}</span>
         </button>})}</div>
     </section>
     <section className="min-w-0 rounded-[18px] border border-slate-200 bg-white p-4"><h3 className="text-sm font-semibold">Largest exceedances</h3><p className="mt-1 text-xs text-slate-500">Top three readings by degrees above their own limit · {surface||"All surfaces"}</p>
       {largest.length?<ol className="mt-3 divide-y divide-slate-100">{largest.map(({row,surface:label,value,limit,delta},i)=><li key={i} className="flex justify-between gap-3 py-2.5 text-xs">
         <div className="min-w-0"><p className="font-semibold text-slate-900">{row.project} <span className="font-normal text-slate-500">· {label}</span></p><p className="mt-0.5 break-words text-slate-700">{row.name}</p><p className="mt-0.5 text-[11px] text-slate-500">{row.v} · {row.posture}{row.slot&&" · Slot "+row.slot}</p></div>
         <div className="shrink-0 text-right tabular-nums"><strong className="text-rose-700">+{Number(delta.toFixed(3))} °C</strong><p className="mt-1 text-[11px] text-slate-500">{value} / {limit} °C</p></div>
       </li>)}</ol>:<p className="mt-6 text-sm text-slate-500">{comparable?"No readings exceed their limit.":"No readings with a comparable limit."}</p>}
     </section>
   </div>
   <section className="overflow-hidden rounded-[18px] border border-slate-200 bg-white"><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3"><div><h3 className="text-sm font-semibold">Measurements by test scenario{surface&&" · "+surface}</h3><p className="mt-1 text-xs text-slate-500">Measured / limit (°C). ↑ indicates above limit. Readings without a limit are not rated.</p></div><ThermalSelect label="Results" value={risk} placeholder="All readings" options={["Above-limit rows"]} onChange={setRisk}/></header>
   <div className="overflow-x-auto"><table className={"w-full text-left text-xs "+(!surface?"min-w-[850px]":"")}><thead className="bg-slate-50 text-slate-600"><tr>{["Project / template","Test scenario",...(surface?[surface]:SURFACES)].map(h=><th key={h} className="px-3 py-3 font-medium">{h}</th>)}</tr></thead><tbody>
   {shown.map((r,i)=><tr key={i} className="border-t border-slate-100"><th scope="row" className="px-3 py-3 font-semibold">{r.project}<span className="mt-1 block text-[10px] font-normal text-slate-500">{r.v} · {r.posture}</span></th><td className="max-w-[210px] px-3 py-2">{r.name}<span className="block text-[10px] text-slate-500">{r.category}{r.slot?" · Slot "+r.slot:""}</span></td>
     {r.cells.map((c,j)=>(selected<0||j===selected)&&<td key={j} className="px-3 py-2 tabular-nums">{!c.value?<span className="text-slate-400">—</span>:<span className={"inline-block whitespace-nowrap rounded-md px-2 py-1 "+(c.status==="over"?"bg-red-50 text-red-800":c.status==="within"?"bg-emerald-50 text-emerald-900":"bg-slate-100 text-slate-700")}>{c.value}{c.limit!==null?" / "+c.limit:""}{c.status==="over"?" ↑":""}</span>}</td>)}</tr>)}
   </tbody></table></div>{!shown.length&&<p className="p-8 text-center text-sm text-slate-500">No measurements match these filters.</p>}</section>
 </div>;
}
