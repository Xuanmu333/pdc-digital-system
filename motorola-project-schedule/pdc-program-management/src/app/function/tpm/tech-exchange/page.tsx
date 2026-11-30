"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Check,MagnifyingGlass,PencilSimple} from "@phosphor-icons/react";
import TablePagination from "@/components/TablePagination";
import {Modal} from "@/components/automation/ui";
import {fields,validDraft,type Entry,type Exchange,type exchangeStats} from "@/lib/tech-exchange";
import ExchangeOverview from "./ExchangeOverview";
import ExchangeTable,{ExchangeField} from "./ExchangeTable";

type Data={stats:ReturnType<typeof exchangeStats>;filteredStats:ReturnType<typeof exchangeStats>;entries:Entry[];pages:number;page:number;count:number;canEdit:boolean};
const api="/api/tech-exchange";
export default function TechExchange(){
  const [data,setData]=useState<Data|null>(null),[page,go]=useState(1),[month,setMonth]=useState(""),[functions,setFunctions]=useState<string[]>([]);
  const [query,setQuery]=useState(""),[keyword,setKeyword]=useState("");
  const [editing,edit]=useState(false),[saving,saveState]=useState(false),[error,fail]=useState(""),[formError,formFail]=useState(""),[version,reload]=useState(0);
  const lock=useRef(false);
  useEffect(()=>{
    if(query.trim()===keyword)return;
    const timer=setTimeout(()=>{setKeyword(query.trim());go(1);},250);
    return ()=>clearTimeout(timer);
  },[query,keyword]);
  function reset(){setQuery("");setKeyword("");setMonth("");setFunctions([]);go(1);}
  useEffect(()=>{
    const abort=new AbortController();
    const params=new URLSearchParams({page:String(page),month,q:keyword});functions.forEach(f=>params.append("function",f));
    (async()=>{const r=await fetch(api+"?"+params,{cache:"no-store",signal:abort.signal});
      if(!r.ok)throw Error();const body=await r.json();if(!abort.signal.aborted){setData(body);fail("");}
    })().catch(()=>{if(!abort.signal.aborted)fail("Unable to load exchanges.");});return ()=>abort.abort();
  },[page,month,functions,keyword,version]);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(lock.current)return;lock.current=true;saveState(true);formFail("");
    try{const draft=Object.fromEntries(new FormData(e.currentTarget)) as Exchange;
      if(!validDraft(draft))throw Error("Check the required fields, date and reference link.");
      const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
      if(!r.ok)throw Error((await r.json()).error||"Unable to save exchange.");
      edit(false);reset();reload(n=>n+1);
    }catch(e){formFail(e instanceof Error?e.message:"Check the register before retrying.");}finally{lock.current=false;saveState(false);}
  }
  return <div className="workspace-page-frame"><section className="workspace-content-surface overflow-hidden">
    <header className="workspace-fixed-header border-b border-slate-100 px-6 py-4"><h1 className="text-xl font-semibold tracking-tight">Tech Exchange</h1><p className="mt-1 text-sm text-slate-500">Supplier meetings, technical discussions and outcomes.</p></header>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
    <aside aria-label="Exchange filters" className="max-h-[28dvh] shrink-0 overflow-y-auto border-b border-black/[0.06] bg-white p-3.5 md:max-h-none md:w-[250px] md:border-r md:border-b-0">
      <h2 className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#697890]">Filters</h2>
      <div className="grid gap-3">
        <label className="relative block"><MagnifyingGlass aria-hidden="true" size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8794AA]"/><input type="search" aria-label="Search all exchanges" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search all exchanges…" className="h-10 w-full rounded-xl border border-black/[0.075] bg-white pr-2 pl-9 text-xs text-[#34425B] outline-none focus:border-[#0066FF]/35 focus:ring-4 focus:ring-[#0066FF]/[0.08]"/></label>
        <fieldset className="min-w-0">
          <legend className="mb-1 text-xs font-semibold text-[#40506B]">Function</legend>
          <div className="grid grid-cols-2 gap-1 md:grid-cols-1">
            <button type="button" aria-pressed={!functions.length} onClick={()=>{if(functions.length){setFunctions([]);go(1);}}} className={`col-span-full cursor-pointer rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-300 ${!functions.length?"bg-[#0B1220] text-white":"text-[#40506B] hover:bg-black/[0.045]"}`}>All functions</button>
            {data?.stats.functions.map(([value])=><label key={value} className={`relative flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-blue-300 ${functions.includes(value)?"bg-[#0B1220] text-white":"text-[#40506B] hover:bg-black/[0.045]"}`}>
              <input type="checkbox" checked={functions.includes(value)} onChange={()=>{setFunctions(current=>current.includes(value)?current.filter(f=>f!==value):[...current,value]);go(1);}} className="sr-only"/>
              <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border border-black/[0.13] bg-white text-[#0B1220]">{functions.includes(value)&&<Check size={10} weight="bold"/>}</span>{value}
            </label>)}
          </div>
        </fieldset>
      </div>
      {(query||functions.length>0||month)&&<button type="button" onClick={reset} className="mt-2 cursor-pointer text-xs font-medium text-[#1262C7]">Reset filters</button>}
    </aside>
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#FBFCFE]">
    <div key={data?.page} role="region" aria-label="Exchange overview and register" tabIndex={0} className="workspace-scroll-region px-5 pb-4">
    {error?<p role="alert">{error} <button onClick={()=>reload(n=>n+1)} className="text-blue-600">Retry</button></p>:!data?<p>Loading exchanges…</p>:<>
      <ExchangeOverview stats={data.filteredStats} month={month} functions={functions} filtered={!!(keyword||month||functions.length)} chooseMonth={v=>{setMonth(month===v?"":v);go(1);}} chooseFunction={v=>{setFunctions(functions.includes(v)?functions.filter(f=>f!==v):[v]);go(1);}}/>
      <header className="my-3 flex shrink-0 flex-wrap items-center gap-3"><h2 className="text-base font-semibold">Exchange register</h2><span aria-live="polite" className="text-sm text-slate-500">{data.count} {data.count===1?"record":"records"}</span>
        {month&&<button type="button" aria-label={"Remove month filter "+month} onClick={()=>{setMonth("");go(1);}} className="cursor-pointer rounded-lg bg-[#EAF3FF] px-2 py-1 text-xs text-[#1262C7]">{month} ×</button>}</header>
      {!data.count&&<p className="py-8 text-slate-500">No exchanges match these filters.</p>}
      {!!data.count&&<ExchangeTable entries={data.entries} canEdit={data.canEdit} onSaved={entry=>{setData(prev=>prev&&({...prev,entries:prev.entries.map(r=>r.exchange_id===entry.exchange_id?entry:r)}));reload(n=>n+1);}}/>}
      <datalist id="exchange-functions">{data.stats.functions.map(([k])=><option key={k} value={k}/>)}</datalist>
    </>}</div>
      {data&&!error&&data.pages>1&&<TablePagination compact label="Exchange pages" page={data.page} pages={data.pages} canPrevious={data.page>1} canNext={data.page<data.pages} onPrevious={()=>go(data.page-1)} onNext={()=>go(data.page+1)}/>}
      {data?.canEdit&&!error&&!editing&&<button onClick={()=>{formFail("");edit(true);}} className="workspace-floating-actions flex h-12 items-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-semibold text-white shadow-lg"><PencilSimple/>Edit</button>}
    </div></div></section>
    {editing&&<Modal title="Add tech exchange" busy={saving} onClose={()=>edit(false)} className="fixed inset-auto top-20 right-4 bottom-4 m-0 w-[min(520px,calc(100vw-32px))] max-h-none rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-900/15">
      <form onSubmit={submit} className="flex h-full flex-col"><h2 className="border-b border-slate-100 px-6 py-5 text-lg font-semibold">Add tech exchange</h2><fieldset disabled={saving} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
        {fields.map(([k])=><ExchangeField key={k} name={k} inDialog/>)}</fieldset>
        {formError&&<p className="px-6 text-sm text-red-700" role="alert">{formError}</p>}
        <footer className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4"><button type="button" disabled={saving} onClick={()=>edit(false)}>Cancel</button><button disabled={saving} className="rounded-xl bg-slate-900 px-5 py-2 text-white">{saving?"Saving…":"Save"}</button></footer>
      </form></Modal>}
  </div>;
}
