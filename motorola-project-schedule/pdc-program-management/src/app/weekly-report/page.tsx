"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { DownloadSimple, EnvelopeSimple, X } from "@phosphor-icons/react";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import AppleSelect from "@/components/AppleSelect";
import { IssueBlockHeading, IssueDocumentView } from "@/components/IssueDocumentView";
import "@/components/IssueEditor.css";
import { RoadmapProjectSearch } from "@/components/ScheduleGeneratorProjectPicker";
import { currentStatusWeek, savedStatusWeeks, statusWeekLabel, statusWeekNumber } from "@/lib/status-week";
import { weeklyContent, type WeeklyVersions } from "@/lib/project-weekly-report";
import type {HeatmapTemplate} from "@/lib/heatmap-standards";
import { heatmapRiskStyle } from "@/lib/schedule-dashboard";
import { readPlan, signedGap, type Plan } from "@/lib/schedule-generator-model";
import { weeklyHeading as heading, WeeklyQuality, type ReportQuality } from "@/components/WeeklyReportSections";
import GapBadge from "@/components/GapBadge";
import { emailWidth, embedWeeklyCharts, weeklyEmailHtml } from "@/lib/weekly-chart-images";
import { formatRecipients, weeklyProgramName, weeklyProjectLabel, weeklyRecipients, weeklySubject, type WeeklyOdmDetails } from "@/lib/weekly-email";
import { embedWeeklyBanner } from "@/lib/weekly-banner";
import WeeklyReportBanner from "@/components/WeeklyReportBanner";
import WeeklyRecipientField from "@/components/WeeklyRecipientField";

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(response.status === 403 ? "Product Status view access is required." : "Unable to load Product Status. Please retry.");
  return response.json();
}

type Snapshot = Partial<ReportQuality & { plan: {schedule:Plan;phase:string}; versions: WeeklyVersions }>;
const sourceFor: Record<string, keyof Snapshot> = {
  "Summary":"versions", "Schedule":"plan", "Integrated Plan":"plan",
  "HW Heatmap":"versions", "SW Heatmap":"versions", "Camera Heatmap":"versions",
  "ALT/DVT Summary":"alt", "FTY/FPY":"fty", "TITC":"titc", "eDart/iDart":"dart",
};
const moduleNames = Object.keys(sourceFor);
const summaryLabel = "Executive Summary";
const moduleOptions = moduleNames.map(value=>({value,label:value==="Summary"?summaryLabel:value}));
const sources = {plan:"project-schedule", versions:"status-history", alt:"alt-dvt", fty:"fty", titc:"titc", dart:"edart"};

// One request per distinct project/source, even when several modules use it.
function LoadSource({project,source,onLoad}:{project:string;source:keyof Snapshot;onLoad:(project:string,part:Snapshot)=>void}) {
  const [failure,setFailure]=useState(""),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const c=new AbortController(), url="/api/"+sources[source]+"?project="+encodeURIComponent(project);
    async function load():Promise<Snapshot>{
      if(source==="plan"){
        const {plan,phase}=await read<{plan:Plan;phase:string}>(url,c.signal);
        return {plan:{schedule:readPlan(plan),phase}};
      }
      if(source==="versions") return {versions:(await read<{versions:WeeklyVersions}>(url,c.signal)).versions};
      return {[source]:await read<ReportQuality[typeof source]>(url,c.signal)};
    }
    load().then(part=>{if(!c.signal.aborted)onLoad(project,part)}).catch(e=>{if(!c.signal.aborted)setFailure(e.message)});
    return ()=>c.abort();
  },[project,source,onLoad,attempt]);
  return failure?<p role="alert" className="mt-2 text-xs text-red-700">{project} · {sources[source]}: {failure} <button className="cursor-pointer underline" onClick={()=>{setFailure("");setAttempt(n=>n+1)}}>Retry</button></p>:null;
}
const heatmapColumns = 6;
const cell = { padding: "8px 5px", borderBottom: "1px solid #e1e7ec", textAlign: "center" as const, fontVariantNumeric:"tabular-nums" as const };
const rowLabel = {...cell, textAlign:"left" as const, color:"#29445a",backgroundColor:"#f2f5f7"};
const muted = { color: "#596980", fontSize: "8.75pt" };
const eyebrow = {fontSize:"6.5pt",fontWeight:700,letterSpacing:"1.6px",lineHeight:1.4,color:"#3e626e"};
const groupDivider = <hr style={{border:0,borderTop:"1px solid #bdcdd1",margin:"32px 0 0"}}/>;
const reportDate = new Intl.DateTimeFormat("en-US",{year:"numeric",month:"short",day:"numeric",timeZone:"UTC"});
function ScheduleTable({columns,label}:{columns:ReturnType<typeof weeklyContent>["schedule"];label:string}) {
  return <div className="max-w-full overflow-x-auto">
    <table aria-label={label} style={{borderCollapse:"collapse",width:"100%",fontSize:"8.75pt",marginBottom:12}}>
      <thead style={{backgroundColor:"#eaf0f4",color:"#29445a",fontSize:"8pt"}}><tr><th scope="col" style={{...cell,textAlign:"left",padding:"8px 3px"}}>Milestone</th>{columns.map((m,j)=><th key={j} scope="col" style={{...cell,padding:"8px 3px"}}>{m.name}</th>)}</tr></thead>
      <tbody>{(["POR","CWV"] as const).map(plan=><tr key={plan}><th scope="row" style={rowLabel}>{plan}</th>{columns.map((m,j)=><td key={j} style={cell}>{m[plan]}</td>)}</tr>)}
        <tr><th scope="row" style={rowLabel}>Gap</th>{columns.map(({gap},j)=><td key={j} style={cell}><GapBadge tone={gap===null?null:gap>0?"red":"green"}>{gap===null?"—":signedGap(gap)}</GapBadge></td>)}</tr>
      </tbody>
    </table>
  </div>;
}

function ProjectDetails({content,data,modules}:{content:ReturnType<typeof weeklyContent>;data:Snapshot;modules:string[]}) {
  const maps=content.maps.filter(m=>modules.includes(m.name));
  return <>
    {(modules.includes("Schedule")||modules.includes("Integrated Plan"))&&groupDivider}
    {modules.includes("Schedule")&&<><h3 style={heading}>Schedule</h3>
    {content.schedule.length ? <ScheduleTable columns={content.schedule} label="Milestone schedule"/> : <p style={muted}>No HW milestones recorded.</p>}</>}
    {modules.includes("Integrated Plan")&&<section><h3 style={heading}>Integrated Plan</h3>
      {content.integratedPlan.length ? content.integratedPlan.map(lane=><section key={lane.id}>
        <h4 style={{fontSize:"9.5pt",fontWeight:650,margin:"16px 0 6px"}}>{lane.name}</h4>
        {lane.columns.length ? <ScheduleTable columns={lane.columns} label={lane.name+" schedule"}/> : <p style={muted}>No milestones recorded.</p>}
      </section>) : <p style={muted}>No additional visible timelines.</p>}
    </section>}
    {maps.length>0&&groupDivider}
    {maps.map(({ name, cells:all, groups }) => <section key={name}><h3 style={heading}>{name}</h3>
      {!all.length ? <p style={muted}>No visible heatmap items for this week.</p> : groups.filter(g=>g.cells.length).map(({title,cells})=><div key={title}>
        {title&&<h4 style={{fontSize:"9.5pt",margin:"12px 0 4px",fontWeight:650}}>{title}</h4>}
        <table data-weekly-heatmap="" aria-label={title?name+" · "+title:name} style={{borderCollapse:"collapse",width:"100%",tableLayout:"fixed",fontSize:"8pt",lineHeight:1.25}}>
          <colgroup>{Array.from({length:heatmapColumns},(_,i)=><col key={i} style={{width:100/heatmapColumns+"%"}}/>)}</colgroup>
          <tbody>{Array.from({length:Math.ceil(cells.length/heatmapColumns)},(_,i)=><tr key={i}>{cells.slice(i*heatmapColumns,(i+1)*heatmapColumns).map((entry,j)=>{
            const style=heatmapRiskStyle(entry.risk);
            return <td key={j} align="center" aria-label={entry.label+": "+style.label} style={{textAlign:"center",verticalAlign:"middle",padding:"5px 6px",border:"2px solid white",backgroundColor:style.tint,color:"#253247",overflowWrap:"anywhere"}}>
              <strong>{entry.label}</strong>
            </td>;
          })}</tr>)}</tbody>
        </table>
        {cells.filter(entry=>entry.note).map((entry,i)=><p key={i} style={{fontSize:"8pt",margin:"4px 0",whiteSpace:"pre-wrap"}}><strong>{entry.label}: </strong>{entry.note}</p>)}
      </div>)}
    </section>)}
    {modules.some(m=>["ALT/DVT Summary","FTY/FPY","TITC","eDart/iDart"].includes(m))&&groupDivider}
    <WeeklyQuality quality={{alt:modules.includes("ALT/DVT Summary")?data.alt:undefined,fty:modules.includes("FTY/FPY")?data.fty:undefined,titc:modules.includes("TITC")?data.titc:undefined,dart:modules.includes("eDart/iDart")?data.dart:undefined}}/>
  </>;
}

export default function WeeklyReportPage() {
  const {data:session,status}=useSession();
  return <WeeklyReportEditor key={session?.user?.email??""} account={session?.user?.email?.trim().toLowerCase()??""} sessionLoading={status==="loading"}/>;
}

type PersonalDraft={id:string;name:string;to:string;cc:string};
function WeeklyReportEditor({account,sessionLoading}:{account:string;sessionLoading:boolean}) {
  const [projects,setProjects]=useState<string[]|null>(null);
  const [selections,setSelections]=useState<{project:string;modules:string[]}[]>([]);
  const [groups,setGroups]=useState<Record<string,string>>({});
  const [odmProjects,setOdmProjects]=useState<Record<string,WeeklyOdmDetails>>({});
  const [families,setFamilies]=useState<Record<string,string>>({});
  const [heatmapSettings,setHeatmapSettings]=useState<{heatmapTemplates?:HeatmapTemplate[];heatmapScopes?:Record<string,string>}>({});
  const [to,setTo]=useState(""),[cc,setCc]=useState("");
  const [input,setInput]=useState({to:"",cc:""});
  const people=weeklyRecipients(to,cc);
  const recipients=weeklyRecipients(to+";"+input.to,cc+";"+input.cc);
  const [draftState,setDraftState]=useState<"loading"|"ready"|"saving"|"saved"|"load-error"|"save-error">("loading");
  const [draftRetry,setDraftRetry]=useState(0);
  const [drafts,setDrafts]=useState<PersonalDraft[]>([]),[draftId,setDraftId]=useState("new"),[draftName,setDraftName]=useState("My draft");
  const [switchTo,setSwitchTo]=useState<string|null>(null),[saveError,setSaveError]=useState("");
  const busy=["saving","loading","load-error"].includes(draftState);
  const editingLocked=sessionLoading||draftState==="saving";
  const editedLocally=useRef(false);
  const original=drafts.find(d=>d.id===draftId);
  const dirty=to!==(original?.to??"") || cc!==(original?.cc??"") || !!(input.to||input.cc) || draftName!==(original?.name??(drafts.length?"":"My draft"));
  const openDraft=useCallback((d:PersonalDraft|undefined,newName="")=>{
    setDraftId(d?.id??"new");setDraftName(d?.name??newName);setTo(d?.to??"");setCc(d?.cc??"");
    setInput({to:"",cc:""});setSwitchTo(null);setSaveError("");setDraftState("ready");
  },[]);
  useEffect(()=>{
    if(!account)return;
    const ctrl=new AbortController();
    fetch("/api/weekly-report-draft",{signal:ctrl.signal,cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error();
      const draft=await response.json();
      if(draft.owner!==account)throw Error();
      if(ctrl.signal.aborted)return;
      setDrafts(draft.drafts);
      if(editedLocally.current)setDraftState("ready");
      else openDraft(draft.drafts[0],"My draft");
    }).catch(()=>{if(!ctrl.signal.aborted)setDraftState("load-error")});
    return ()=>ctrl.abort();
  },[account,draftRetry,openDraft]);
  async function saveDraft(){
    setDraftState("saving");
    try{
      const savedTo=formatRecipients(recipients.to),savedCc=formatRecipients(recipients.cc);
      const response=await fetch("/api/weekly-report-draft",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner:account,id:draftId==="new"?null:draftId,name:draftName.trim(),to:savedTo,cc:savedCc})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Could not save. Please try again.");
      const d:PersonalDraft=result.draft;
      setDrafts(prev=>[d,...prev.filter(item=>item.id!==d.id)]);openDraft(d);
      setDraftState("saved");
    }catch(e){setSaveError(e instanceof Error?e.message:"Could not save. Please try again.");setDraftState("save-error")}
  }
  function change(){
    editedLocally.current=true;
    if(draftState==="saved"||draftState==="save-error")setDraftState("ready");
  }
  function add(field:"to"|"cc",text:string){
    if(!text.trim())return;
    change();
    const next=weeklyRecipients(field==="to"?to+";"+text:to,field==="cc"?cc+";"+text:cc);
    setTo(formatRecipients(next.to));setCc(formatRecipients(next.cc));
    setInput(prev=>({...prev,[field]:next.invalid.join("; ")}));
  }
  const [week,setWeek]=useState(currentStatusWeek);
  const [error,setError]=useState(""),[retry,setRetry]=useState(0);
  const [data,setData]=useState<Record<string,Snapshot>>({});
  const [exportError,setExportError]=useState(""),[exporting,setExporting]=useState(false);
  const preview=useRef<HTMLDivElement>(null);
  const onLoad=useCallback((project:string,part:Snapshot)=>setData(prev=>({...prev,[project]:{...prev[project],...part}})),[]);
  useEffect(() => {
    const ctrl = new AbortController();
    read<{projects:string[];groups:Record<string,string>;families:Record<string,string>;odmProjects:Record<string,WeeklyOdmDetails>}&typeof heatmapSettings>("/api/projects?context=weekly-report",ctrl.signal).then(body=>{if(!ctrl.signal.aborted){setHeatmapSettings({heatmapTemplates:body.heatmapTemplates,heatmapScopes:body.heatmapScopes});setGroups(body.groups??{});setFamilies(body.families??{});setOdmProjects(body.odmProjects??{});setProjects(body.projects)}}).catch(e=>{if(!ctrl.signal.aborted)setError(e.message)});
    return ()=>ctrl.abort();
  },[retry]);
  const included=selections.filter(s=>s.modules.length).map(s=>{
    const needed=new Set(s.modules.map(name=>sourceFor[name]));
    if(odmProjects[s.project])needed.add("plan");
    return {...s,needed:[...needed]};
  });
  const selected=included.map(s=>s.project);
  const ready=!!included.length&&included.every(({project,needed})=>needed.every(k=>data[project]?.[k]!==undefined));
  const current=currentStatusWeek(), weeks=[...new Set([current,week,...savedStatusWeeks(current,...selected.flatMap(p=>Object.values(data[p]?.versions??{})))])].sort().reverse();
  const reports=included.flatMap(({project,modules})=>{
    const snapshot=data[project];
    if(!snapshot)return [];
    const loaded=modules.filter(name=>snapshot[sourceFor[name]]!==undefined);
    return loaded.length?[{project,modules:loaded,content:weeklyContent(snapshot.plan?.schedule??{timelines:[]},snapshot.versions??{},week,families[project],heatmapSettings.heatmapTemplates,heatmapSettings.heatmapScopes?.[project])}]:[];
  });
  const summaries=reports.filter(r=>r.modules.includes("Summary"));
  const labelFor=(p:string)=>weeklyProjectLabel(p,odmProjects[p],data[p]?.plan?.phase);
  const project=selected.map(labelFor).join(", ");
  const subject=weeklySubject(selected,groups,week);
  const program=weeklyProgramName(selected,groups);
  async function download() {
    const article = preview.current;
    if (!article || !ready || exporting || recipients.invalid.length) return;
    setExporting(true);
    const copy = article.cloneNode(true) as HTMLElement, plain = article.innerText;
    try {
      const [{ outlookTemplate }, artwork, charts] = await Promise.all([import("@/lib/outlook-template"), embedWeeklyBanner(copy), embedWeeklyCharts(article,copy)]);
      const html = weeklyEmailHtml(copy, article);
      const url = URL.createObjectURL(new Blob([outlookTemplate(subject, plain, html, undefined, [...artwork,...charts], recipients)], { type: "application/vnd.ms-outlook" }));
      const link = document.createElement("a"); link.href = url; link.download = ((selected.length===1?selected[0]:selected.length+" projects") + " Weekly Report " + week).replace(/[<>:"/\\|?*]/g, "_") + ".oft";
      link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); setExportError("");
    } catch { setExportError("The draft could not be generated. Please try again."); } finally { setExporting(false); }
  }
  return <main className="flex h-[calc(100dvh-72px)] min-h-0 flex-col overflow-hidden p-3 sm:p-5">
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
        <h1 className="text-xl font-semibold tracking-tight">Weekly Report</h1>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Download Outlook draft">
          <button type="button" disabled={!ready||exporting||recipients.invalid.length>0} className="flex cursor-pointer items-center gap-2 rounded-full bg-[#0b1220] px-4 py-2 text-sm font-semibold text-white disabled:cursor-default disabled:opacity-50" onClick={download}><DownloadSimple size={17}/>{exporting?"Preparing draft…":"New Outlook (.oft)"}</button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside aria-label="Report editor" className="max-h-[42%] shrink-0 overflow-y-auto border-b border-slate-100 p-5 md:max-h-none md:w-[300px] md:border-r md:border-b-0">
          <h2 className="text-base font-semibold">Report editor</h2>
          <h3 className="mt-5 mb-2 text-sm font-semibold">Projects</h3>
          <div className="[&_label]:sr-only [&_.sg-search-input]:relative [&_input]:w-full [&_input]:rounded-xl [&_input]:border [&_input]:border-slate-200 [&_input]:bg-slate-50 [&_input]:py-2 [&_input]:pl-3 [&_input]:pr-9 [&_input]:text-sm [&_.sg-icon]:absolute [&_.sg-icon]:inset-y-0 [&_.sg-icon]:right-3">
            <RoadmapProjectSearch value="" options={(projects??[]).filter(p=>!selections.some(s=>s.project===p)).map(value=>({value,label:value}))} disabled={!projects?.length} onChange={p=>{if(p)setSelections(prev=>prev.some(s=>s.project===p)?prev:[...prev,{project:p,modules:[...moduleNames]}])}}/>
          </div>
          {error?<p role="alert" className="text-xs">{error} <button className="underline" onClick={()=>{setError("");setRetry(n=>n+1)}}>Retry</button></p>:!projects?.length&&<p role="status" className="text-xs text-slate-500">{projects?"No Roadmap projects available.":"Loading projects…"}</p>}
          {selections.length>0&&<div className="mt-4">
            <h3 className="mb-2 text-sm font-semibold">Report modules</h3>
            <ul className="space-y-2">{selections.map(({project:p,modules})=><li key={p} className="rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
              <div className="mb-1 flex items-center justify-between gap-2"><span className="break-words text-xs font-semibold text-slate-800">{p}</span>
                <button type="button" aria-label={"Remove "+p} onClick={()=>setSelections(prev=>prev.filter(s=>s.project!==p))} className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-slate-500 hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-slate-400"><X size={13}/></button>
              </div>
              <AppleMultiSelect ariaLabel={"Report modules for "+p} emptyLabel="None" options={moduleOptions} values={modules} onChange={values=>setSelections(prev=>prev.map(s=>s.project===p?{...s,modules:values}:s))}/>
              {!modules.length&&<p className="mt-1.5 text-xs text-slate-500">Not included in this report.</p>}
            </li>)}</ul>
          </div>}
          <h3 className="mt-6 mb-2 text-sm font-semibold">Reporting week</h3>
          <AppleSelect ariaLabel="Reporting week" value={week} onChange={setWeek} options={weeks.map(w=>({value:w,label:statusWeekNumber(w)+" · "+statusWeekLabel(w)}))}/>
          <fieldset className="mt-6 space-y-2">
            <legend className="mb-1 text-sm font-semibold">Email draft</legend>
            {drafts.length>0&&<div className="space-y-1"><span className="block text-xs font-semibold">My drafts</span>
              <AppleSelect ariaLabel="My drafts" disabled={busy} value={draftId} options={[...drafts.map(d=>({value:d.id,label:d.name})),{value:"new",label:"+ New draft"}]} onChange={id=>{
                if(id!==draftId){if(dirty)setSwitchTo(id);else openDraft(drafts.find(d=>d.id===id));}
              }}/></div>}
            {switchTo!==null&&<div className="rounded-xl bg-slate-50 p-2 text-xs">Discard unsaved changes to switch drafts?
              <div className="mt-1 flex gap-3 font-semibold"><button type="button" onClick={()=>setSwitchTo(null)}>Keep editing</button><button type="button" onClick={()=>openDraft(drafts.find(d=>d.id===switchTo))}>Discard and switch</button></div></div>}
            <label className="block text-xs font-semibold">Draft name<input value={draftName} disabled={editingLocked} maxLength={80} placeholder="e.g. IoT core team" className="mt-1 block w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-normal" onChange={e=>{change();setDraftName(e.target.value)}}/></label>
            {(["to","cc"] as const).map(field=><WeeklyRecipientField key={draftId+field} label={field==="to"?"To":"Cc"} people={people[field]} input={input[field]} disabled={editingLocked}
              onInput={text=>{change();setInput(prev=>({...prev,[field]:text}))}} onAdd={text=>add(field,text)}
              onRemove={address=>{change();(field==="to"?setTo:setCc)(formatRecipients(people[field].filter(p=>p.address!==address)))}}/>)}
            <p className="text-xs text-slate-500">Paste an Outlook recipient list, or enter an email and press Enter.</p>
            {recipients.invalid.length>0&&<p role="alert" className="break-words text-xs text-red-700">Check email address: {recipients.invalid.join(", ")}</p>}
            {subject&&<p className="break-words text-sm leading-5 text-slate-700"><strong className="block">Subject</strong>{subject}</p>}
            <button type="button" disabled={!account||busy||draftState==="saved"||!draftName.trim()||recipients.invalid.length>0} className="cursor-pointer rounded-full bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:cursor-default disabled:opacity-50" onClick={saveDraft}>{draftState==="saving"?"Saving…":"Save my draft"}</button>
            <p role="status" className="text-xs text-slate-500">{draftState==="saved"?"Recipients saved to your account.":draftState==="save-error"?saveError:draftState==="load-error"?<>Saved drafts are unavailable. You can still enter recipients and download this report. <button className="cursor-pointer underline" onClick={()=>{setDraftState("loading");setDraftRetry(n=>n+1)}}>Retry</button></>:"Each named draft keeps its own To and Cc list."}</p>
          </fieldset>
          <p className="mt-6 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Review your draft in Outlook before sending. New Outlook requires a qualifying Microsoft 365 subscription. If the .oft opens in preview, use Settings → Mail → Templates → Add OFT, then New → Mail from template.</p>
          {included.flatMap(({project:p,needed})=>needed.filter(k=>data[p]?.[k]===undefined).map(k=><LoadSource key={JSON.stringify([p,k])} project={p} source={k} onLoad={onLoad}/>))}
        </aside>
        <section aria-label="Report preview" className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#edf1f3] px-2 py-3">
          <div style={{maxWidth:emailWidth}} className="mx-auto mb-3 flex justify-between text-xs font-semibold text-slate-600"><span className="tracking-widest">REPORT PREVIEW</span><span>{selected.length} {selected.length===1?"project":"projects"} · {statusWeekNumber(week)}</span></div>
          {exportError&&<p role="alert" className="text-center text-red-700">{exportError}</p>}
          {!ready&&reports.length>0&&<p role="status" className="mx-auto mb-2 text-center text-xs text-slate-600">Showing available modules. Download is available once all selected modules load.</p>}
          {!reports.length?<div role="status" className="grid min-h-44 place-content-center justify-items-center gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-500"><EnvelopeSimple size={28}/>{!selections.length?"Search for a project to start your report.":!included.length?"Select a module for at least one project to preview and download.":"Waiting for selected report data…"}</div>:
          <div ref={preview} style={{maxWidth:emailWidth}} className="mx-auto w-full overflow-hidden bg-white shadow-sm [&_table]:table-fixed">
            <article style={{fontFamily:"Segoe UI, Arial, sans-serif",color:"#263746",backgroundColor:"#ffffff",fontSize:"9.5pt",lineHeight:1.5,overflowWrap:"anywhere"}}>
              <WeeklyReportBanner program={program}/>
              <div style={{padding:"24px 22px 28px"}}>
              <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{width:"100%",borderCollapse:"collapse",tableLayout:"fixed"}}><tbody><tr>
                <td style={{verticalAlign:"middle"}}>
                  <p style={{...eyebrow,margin:"0 0 7px"}}>TPM &nbsp;/&nbsp; WEEKLY REPORT</p>
                  <h2 style={{fontSize:"23pt",lineHeight:1.12,letterSpacing:"-1px",fontWeight:700,margin:0,color:"#102a3b"}}>{selected.length===1?project:"Program progress"}</h2>
                  <p style={{...muted,margin:"7px 0 0"}}>{reportDate.formatRange(new Date(week+"T00:00:00Z"),new Date(Date.parse(week+"T00:00:00Z")+6*86400000))}{selected.length>1?" · "+project:""}</p>
                </td>
                <td width={72} style={{width:72,verticalAlign:"top",textAlign:"right"}}><span style={{...eyebrow,color:"#62777f"}}>WEEK</span><br/><strong style={{fontSize:"17pt",color:"#284c58",letterSpacing:"-1px"}}>{statusWeekNumber(week)}</strong></td>
              </tr></tbody></table>
              {summaries.length>0&&<section style={{marginTop:20}}>
                <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} style={{width:"100%",borderCollapse:"collapse"}}><tbody><tr><td style={{backgroundColor:"#eef4f4",borderLeft:"3px solid #467681",padding:"15px 18px"}}>
                <h3 style={{...heading,margin:0}}>{summaryLabel}</h3>
                <p aria-hidden="true" style={{margin:0,fontSize:"9.5pt",lineHeight:"14.25pt"}}>&nbsp;</p>
                {summaries.map(({project:p,content},index)=><div key={p} style={index?{marginTop:14,borderTop:"1px solid #cfdcdd",paddingTop:12}:undefined}>
                  {selected.length>1&&<h4 style={{margin:"0 0 4px",fontSize:"14pt",color:"#183c4a",fontWeight:700}}>{labelFor(p)}</h4>}
                  {content.summary.length?content.summary.map((b,i)=><div key={i} style={{marginTop:i?10:0,color:"#2c4952"}}><IssueBlockHeading title={b.title} risk={b.risk} fontSize={selected.length>1?"11pt":"12pt"}/><div data-weekly-summary="" style={{marginTop:2}}><IssueDocumentView doc={b.doc}/></div></div>):<p style={{...muted,margin:0}}>No summary recorded for this week.</p>}
                </div>)}</td></tr></tbody></table>
              </section>}
              {reports.filter(r=>r.modules.some(m=>m!=="Summary")).map(({project:p,content,modules})=><section key={p} aria-label={p+" project details"}>
                {selected.length>1&&<h2 style={{margin:"32px 0 0",padding:"8px 12px",backgroundColor:"#1e3948",color:"#ffffff",fontSize:"14pt",lineHeight:1.3,fontWeight:700}}>{labelFor(p)}</h2>}
                <ProjectDetails content={content} data={data[p]} modules={modules}/>
              </section>)}
              </div>
            </article>
          </div>}
        </section>
      </div>
    </section>
  </main>;
}
