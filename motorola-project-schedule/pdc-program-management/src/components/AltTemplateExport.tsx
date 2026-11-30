"use client";
import {useEffect,useState} from "react";
import Script from "next/script";
import AppleSelect from "./AppleSelect";
import {altTemplate} from "@/lib/alt-case-transfer";
import type {AltData} from "@/lib/alt-dvt";

type Grant={access_token?:string;error?:string};
type GoogleWindow=Window&{google?:{accounts?:{oauth2?:{initTokenClient:(options:{
 client_id:string;scope:string;login_hint:string;include_granted_scopes:boolean;callback:(r:Grant)=>void;error_callback:()=>void;
})=>{requestAccessToken:()=>void}}}}};
export default function AltTemplateExport({project,data}:{project:string;data:AltData}){
 const [full,setFull]=useState(false),[ready,setReady]=useState(false),[auth,setAuth]=useState<{clientId:string;email:string}|null>(null);
 const [busy,setBusy]=useState(false),[url,setUrl]=useState(""),[error,setError]=useState("");
 useEffect(()=>{const c=new AbortController();fetch("/api/alt-dvt/template-access",{signal:c.signal,cache:"no-store"}).then(async r=>{
  const b=await r.json();if(!r.ok)throw Error(b.error);setAuth(b);
 }).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[]);
 async function generate(){
  if(busy||!auth)return;setError("");setUrl("");setBusy(true);
  try{
   const sheet=altTemplate(project,data,full,auth.email),api=(window as GoogleWindow).google?.accounts?.oauth2;
   if(!api)throw Error("Google authorization could not load. Reopen the panel and try again.");
   const token=await new Promise<string>((resolve,reject)=>api.initTokenClient({client_id:auth.clientId,login_hint:auth.email,scope:"https://www.googleapis.com/auth/drive.file",include_granted_scopes:false,
    callback:r=>r.access_token&&!r.error?resolve(r.access_token):reject(Error("Google authorization was not granted.")),
    error_callback:()=>reject(Error("Google sign-in closed or pop-ups are blocked. Allow pop-ups and try again."))}).requestAccessToken());
   const res=await fetch("https://sheets.googleapis.com/v4/spreadsheets?fields=spreadsheetId",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(sheet)});
   if(!res.ok)throw Error("Google Sheets could not create the file ("+res.status+"). Check your Google account and Sheets API access.");
   const b=await res.json();if(typeof b.spreadsheetId!=="string")throw Error("Google did not return a file ID.");
   setUrl("https://docs.google.com/spreadsheets/d/"+encodeURIComponent(b.spreadsheetId)+"/edit");
  }catch(e){setError(e instanceof Error?e.message:"Could not generate template.");}finally{setBusy(false);}
 }
 return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
  <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={()=>setReady(true)} onError={()=>setError("Unable to load Google sign-in.")}/>
  <h3 className="text-sm font-semibold">Project template</h3>
  <div className="grid gap-1 text-xs text-slate-600">Template scope<AppleSelect disabled={busy} ariaLabel="Template scope" value={full?"all":"selected"}
   options={[{value:"selected",label:"Selected project cases"},{value:"all",label:"Full candidate list"}]} onChange={v=>{setFull(v==="all");setUrl("");}}/></div>
  <p className="text-xs text-slate-500">Creates a separate file in your Google Drive. Save project changes before sending it. Share the file with the testers, then export the Test cases tab as CSV.</p>
  <button type="button" disabled={!ready||!auth||busy} onClick={generate} className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy?"Creating…":"Generate Google Sheet"}</button>
  {url&&<a href={url} target="_blank" rel="noreferrer" className="block text-sm font-semibold text-blue-700">Open generated Google Sheet ↗</a>}
  {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
 </section>;
}
