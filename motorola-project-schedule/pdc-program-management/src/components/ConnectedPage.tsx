"use client";
import { useEffect, useState } from "react";
import { ArrowClockwise, ArrowSquareOut } from "@phosphor-icons/react";
import { integrationUrl, usesLenovoSignIn, type PageIntegration } from "@/lib/page-integrations";

const usualSandbox="allow-scripts allow-same-origin allow-forms allow-popups";

export default function ConnectedPage({id}:{id:string}) {
  const [page,setPage]=useState<PageIntegration|null>(null),[error,setError]=useState(""),[attempt,retry]=useState(0);
  const [frameVersion,reloadFrame]=useState(0);
  const lenovoSignIn=page && usesLenovoSignIn(page);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/page-integrations/"+encodeURIComponent(id),{cache:"no-store",signal:controller.signal})
      .then(async res=>{
        if(!res.ok) throw new Error(res.status===401?"Sign in to view this page.":res.status===403?"Page access required.":res.status===404?"This page does not exist.":"Could not load the page settings.");
        const {page}=await res.json();
        if(!integrationUrl(page.url,window.location.origin)) throw new Error("This source is not an external HTTPS page.");
        if(!controller.signal.aborted) setPage(page);
      }).catch(e=>{if(!controller.signal.aborted)setError(e.message);});
    return ()=>controller.abort();
  },[id,attempt]);
  return <div className="h-[calc(100dvh-72px)] p-3 sm:p-5">
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[22px] border border-black/[0.06] bg-white">
      {page ? <>
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-3">
          <div><h1 className="text-base font-semibold text-slate-900">{page.name}</h1>
            {lenovoSignIn && <p className="mt-1 text-xs text-slate-600">If the sign-in button below does not respond, open Swift AI in a new tab to sign in. Then return here and reload.</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href={page.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">{lenovoSignIn?"Sign in with Lenovo":"Open in new tab"} <ArrowSquareOut size={15}/></a>
            {lenovoSignIn && <button type="button" onClick={()=>reloadFrame(n=>n+1)} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700"><ArrowClockwise size={15}/> Reload Swift AI</button>}
          </div>
        </header>
        <iframe key={frameVersion} title={page.name} src={page.url} referrerPolicy="no-referrer" sandbox={lenovoSignIn?usualSandbox+" allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation allow-storage-access-by-user-activation":usualSandbox} className="min-h-0 w-full flex-1 border-0"/>
      </> : <div className="m-auto p-5 text-sm text-slate-600" role="status">{error||"Loading page…"} {error&&<button onClick={()=>{setError("");retry(n=>n+1);}} className="underline">Retry</button>}</div>}
    </section>
  </div>;
}
