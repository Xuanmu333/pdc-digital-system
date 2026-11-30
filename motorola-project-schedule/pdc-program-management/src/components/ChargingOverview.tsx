"use client";

import {useMemo,useState} from "react";
import AppleSelect from "./AppleSelect";
import {chargingRecords,phoneDurations} from "@/lib/bb-charging";

export default function ChargingOverview({category,headers,rows}:{category:string;headers:string[];rows:string[][]}) {
  const phone=category==="phone-charging", earbuds=category==="earbuds-charging";
  const [group,setGroup]=useState(""),[duration,setDuration]=useState(phoneDurations[0].value);
  const records=useMemo(()=>chargingRecords(category,headers,rows,duration),[category,headers,rows,duration]);
  const groups=[...new Set(records.map(r=>r.group).filter(Boolean))].sort();
  const shown=records.filter(r=>!group||r.group===group).sort((a,b)=>a.project.localeCompare(b.project)||a.group.localeCompare(b.group));
  const max=Math.max(1,...shown.map(r=>r.minutes??0));
  const points=phone?[15,30]:[5,15,30];
  const durationLabel=phone?phoneDurations.find(d=>d.value===duration)!.label:"Time to UI 100%";
  return <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#f7f9fc] p-4 sm:p-5">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[10px] font-semibold uppercase tracking-[.15em] text-slate-500">{phone?"Phone":earbuds?"Earbuds":"Watch"} Charging</p><h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">Charging performance</h2></div>
      <div className="flex flex-wrap gap-2">
        {(phone||earbuds)&&<div><p className="mb-1 text-xs text-slate-600">{phone?"Charging mode":"Component"}</p><AppleSelect ariaLabel={phone?"Charging mode":"Component"} value={group} onChange={setGroup} options={[{value:"",label:phone?"All modes":"Earbuds and case"},...[...new Set([...groups,...(group?[group]:[])])].map(g=>({value:g,label:g}))]}/></div>}
        {phone&&<div><p className="mb-1 text-xs text-slate-600">Duration metric</p><AppleSelect ariaLabel="Duration metric" value={duration} onChange={setDuration} options={phoneDurations}/></div>}
      </div>
    </header>
    <dl className="my-4 grid grid-cols-3 gap-2 sm:gap-3">
      {[["Projects",new Set(shown.map(r=>r.project)).size],["Test records",shown.length],["Recorded durations",shown.filter(r=>r.minutes!==null).length]].map(([k,n])=><div key={k} className="rounded-2xl border border-slate-200/80 bg-white px-3 py-3 sm:px-4"><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{n}</dd></div>)}
    </dl>
    <section className="overflow-hidden rounded-[18px] border border-slate-200 bg-white">
      <header className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold">Charge level and duration by project</h3><p className="mt-1 text-xs text-slate-500">{phone?"Wired and wireless tests are shown separately.":earbuds?"Earbuds and their charging case are separate measurements.":"Compare watches at the same three charging checkpoints."} A dash means no numeric reading.</p></header>
      {!shown.length?<p className="px-4 py-10 text-center text-sm text-slate-500">No charging records match these filters.</p>:<div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-xs">
        <thead className="bg-slate-50 text-slate-600"><tr><th rowSpan={2} scope="col" className="px-4 py-3 font-medium">Project / test setup</th><th colSpan={points.length} scope="colgroup" className="px-3 pt-3 text-center font-medium">Charge level (%)</th><th rowSpan={2} scope="col" className="w-[26%] px-4 py-3 font-medium">{durationLabel} (min)</th></tr><tr>{points.map(p=><th key={p} scope="col" className="px-3 pb-2 pt-1 text-center font-normal">{p} min</th>)}</tr></thead>
        <tbody>{shown.map((r,i)=><tr key={i} className="border-t border-slate-100"><th scope="row" className="px-4 py-2.5"><span className="font-semibold text-slate-900">{r.project}</span>{r.group&&<span className="ml-2 inline-block rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{r.group}</span>}<span className="mt-0.5 block font-normal text-slate-500">{r.spec}</span></th>
          {r.levels.map((n,j)=><td key={j} className="px-3 py-2 text-center tabular-nums">{n===null?"—":<span className="relative inline-block w-[4.25rem] overflow-hidden rounded-md bg-slate-50 py-1 text-slate-800"><span aria-hidden="true" className="absolute inset-y-0 left-0 bg-emerald-100" style={{width:n+"%"}}/><span className="relative">{n}%</span></span>}</td>)}
          <td className="px-4 py-2 tabular-nums">{r.minutes===null?"—":<div className="flex items-center gap-2"><span aria-hidden="true" className="h-1.5 flex-1 rounded-full bg-slate-100"><span className="block h-full origin-left rounded-full bg-blue-400 motion-safe:transition-transform" style={{transform:"scaleX("+r.minutes/max+")"}}/></span><span className="min-w-9 text-right">{r.minutes}</span></div>}</td></tr>)}</tbody>
      </table></div>}
    </section>
  </div>;
}
