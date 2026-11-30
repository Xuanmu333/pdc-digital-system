"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowSquareOut, Plus } from "@phosphor-icons/react";
import { integrationPath, integrationUrl, type PageIntegration } from "@/lib/page-integrations";

const api="/api/admin/page-integrations";
const input="mt-1.5 block h-10 w-full rounded-xl border border-black/[0.08] bg-[#f8f9fb] px-3 text-sm text-slate-900 focus:border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-100";
const button="rounded-full bg-[#101827] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40";
function PageForm({page,onSave,onCancel}:{page?:PageIntegration;onSave:(p:PageIntegration)=>void;onCancel?:()=>void}) {
  const [name,setName]=useState(page?.name??""),[url,setUrl]=useState(page?.url??""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const isSwift=page?.id==="swift-ai";
  const dirty=url.trim()!==page?.url || name.trim()!==page?.name;
  async function submit(event:FormEvent) {
    event.preventDefault();
    if(!integrationUrl(url,window.location.origin)){setMessage("Enter an external HTTPS URL without embedded credentials.");return;}
    setBusy(true);setMessage("");
    try {
      const res=await fetch(api,{method:page?"PATCH":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:page?.id,name:name.trim(),url:url.trim()})});
      const result=await res.json();
      if(!res.ok) throw new Error(result.error||"Could not save this page.");
      setName(result.page.name);setUrl(result.page.url);setMessage("Saved. Reopen the page to see the change.");onSave(result.page);
    } catch(e){setMessage(e instanceof Error?e.message:"Could not save this page.");}
    finally{setBusy(false);}
  }
  return <form onSubmit={submit} className="rounded-2xl border border-black/[0.07] bg-white p-5">
    <div className="mb-4 flex items-center justify-between gap-4">
      <h2 className="break-words font-semibold text-slate-900">{page?.name??"New embedded page"}</h2>
      {page&&<a href={integrationPath(page.id)} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#37649a]">Open page <ArrowSquareOut size={15}/></a>}
    </div>
    <div className="flex flex-wrap items-end gap-3">
      {!isSwift&&<label className="min-w-40 flex-1 text-xs font-medium text-slate-600">Page name<input className={input} value={name} onChange={e=>{setName(e.target.value);setMessage("");}} required maxLength={80} disabled={busy}/></label>}
      <label className="min-w-0 basis-full text-xs font-medium text-slate-600 sm:flex-[3]">Source URL<input className={input} type="url" value={url} onChange={e=>{setUrl(e.target.value);setMessage("");}} disabled={busy} placeholder="https://…" required maxLength={2048} spellCheck={false}/></label>
      {onCancel&&<button type="button" disabled={busy} onClick={onCancel} className="rounded-full px-4 py-2 text-xs text-slate-600">Cancel</button>}
      <button type="submit" className={button} disabled={busy||!dirty||!name.trim()||!url.trim()}>{busy?"Saving…":"Save"}</button>
    </div>
    <p className="mt-3 text-xs text-slate-500">{isSwift?"Linked to Swift AI in the navigation.":"This page has its own PDC link for signed-in members."}</p>
    {message&&<p role="status" className="mt-2 text-xs font-medium text-slate-700">{message}</p>}
  </form>;
}
export default function IntegrationsAdmin() {
  const [pages,setPages]=useState<PageIntegration[]|null>(null),[adding,setAdding]=useState(false),[failed,setFailed]=useState(false),[attempt,retry]=useState(0);
  useEffect(()=>{
    const c=new AbortController();
    fetch(api,{cache:"no-store",signal:c.signal}).then(async res=>{if(!res.ok)throw new Error();const {pages}=await res.json();if(!c.signal.aborted)setPages(pages);})
      .catch(()=>{if(!c.signal.aborted)setFailed(true);});
    return ()=>c.abort();
  },[attempt]);
  function saved(page:PageIntegration){setPages(all=>[...(all??[]).filter(p=>p.id!==page.id),page].sort((a,b)=>a.id==="swift-ai"?-1:b.id==="swift-ai"?1:a.name.localeCompare(b.name)));}
  return <section>
      <header>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-semibold tracking-tight">Page integrations</h1>
          <button type="button" disabled={!pages||adding} className={button+" inline-flex items-center gap-1"} onClick={()=>setAdding(true)}><Plus size={14}/> Add page</button></div>
        <p className="mt-2 text-sm text-slate-600">Change what an embedded page displays without changing its PDC link or redeploying.</p>
      </header>
      <div className="mt-5 space-y-4">
        {failed?<p role="alert">Could not load settings. <button className="underline" onClick={()=>{setFailed(false);retry(n=>n+1);}}>Retry</button></p>:!pages&&<p role="status">Loading settings…</p>}
        {adding&&<PageForm onCancel={()=>setAdding(false)} onSave={p=>{saved(p);setAdding(false);}}/>}
        {pages?.map(p=><PageForm key={p.id} page={p} onSave={saved}/>)}
        {pages&&<p className="text-xs leading-5 text-slate-500">Use a stable HTTPS address, not a temporary sign-in link. The source controls sign-in and whether it can be embedded.</p>}
      </div>
    </section>;
}
