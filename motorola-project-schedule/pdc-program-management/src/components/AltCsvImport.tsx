"use client";
import {useEffect,useRef,useState} from "react";
import {previewAltCsv} from "@/lib/alt-case-transfer";
import type {AltData} from "@/lib/alt-dvt";

export default function AltCsvImport({project,data,dirty,close,apply}:{project:string;data:AltData;dirty:boolean;close:()=>void;apply:(next:AltData,latest:AltData)=>void}){
 const [review,setReview]=useState<ReturnType<typeof previewAltCsv>|null>(null),[latest,setLatest]=useState<AltData|null>(null),[err,setErr]=useState(""),[loading,setLoading]=useState(false);
 const file=useRef<HTMLInputElement>(null),controller=useRef<AbortController|null>(null);
 useEffect(()=>{file.current?.focus();return()=>controller.current?.abort();},[]);
 async function read(f?:File){
  controller.current?.abort();setReview(null);setLatest(null);setErr("");setLoading(false);if(!f)return;
  if(f.size>4*1024*1024){setErr("Choose a CSV smaller than 4 MB.");return;}
  const c=new AbortController();controller.current=c;setLoading(true);
  try{const [text,r]=await Promise.all([f.text(),fetch("/api/alt-dvt?project="+encodeURIComponent(project),{signal:c.signal,cache:"no-store"})]);
   if(!r.ok)throw Error("Could not check the current project before import.");
   const fresh:AltData=await r.json();if(c.signal.aborted)return;
   if(dirty&&fresh.version!==data.version)throw Error("Another editor saved this project while you had unsaved changes. Review the latest project before importing.");
   setReview(previewAltCsv(project,dirty?data:fresh,text));setLatest(fresh);
  }catch(e){if(!c.signal.aborted)setErr(e instanceof Error?e.message:"Invalid CSV.");}
  finally{if(!c.signal.aborted)setLoading(false);}
 }
 return <div className="fixed inset-0 z-[75] flex justify-end bg-slate-950/15 p-4" onKeyDown={e=>{if(e.key==="Escape")close();if(e.key==="Tab"){const focusable=e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled),input");const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}}>
 <section role="dialog" aria-modal="true" aria-labelledby="alt-import-heading" className="flex w-full max-w-lg flex-col gap-4 overflow-auto rounded-3xl bg-white p-6 text-sm shadow-xl">
  <header className="flex items-center justify-between"><h2 id="alt-import-heading" className="text-lg font-semibold">Import test results</h2><button type="button" onClick={close} aria-label="Close CSV import">✕</button></header>
  <p className="text-slate-600">{project} · Upload the exported Test cases CSV. Blank results and omitted rows or columns keep their existing data.</p>
  <input ref={file} type="file" accept=".csv,text/csv" aria-label="Test cases CSV" onChange={e=>void read(e.target.files?.[0])}/>
  {loading&&<p role="status">Checking current project…</p>}{err&&<p role="alert" className="text-red-700">{err}</p>}
  {review&&(review.issues.length?<div role="alert" className="text-red-700"><strong>Resolve these issues before importing</strong><ul>{review.issues.map((s,i)=><li key={i}>{s}</li>)}</ul></div>:<>
   <p role="status" className="rounded-xl bg-slate-50 p-3 font-semibold">{review.draft.selected.length} included · {review.added.length} added · {review.removed.length} removed · {review.changes.length} results updated</p>
   {review.added.map((n,i)=><p key={"a"+i}>Include: {n}</p>)}{review.removed.map((n,i)=><p key={"r"+i}>Remove from view (results retained): {n}</p>)}
   {review.changes.map((c,i)=><p key={i}>{c.name} · {c.column}: {c.before===""?"—":c.before} → <strong>{c.after}</strong></p>)}
   <p className="text-xs text-slate-500">Apply adds these changes to the editor. Save publishes them; Cancel discards them.</p>
  </>)}
  <footer className="sticky bottom-0 mt-auto flex justify-end gap-3 bg-white py-3"><button type="button" onClick={close}>Cancel</button><button type="button" disabled={!review||!!review.issues.length||!latest||loading} className="rounded-full bg-slate-900 px-5 py-2 text-white disabled:opacity-40" onClick={()=>{if(review&&latest)apply(review.draft,latest);}}>Apply to draft</button></footer>
 </section></div>;
}
