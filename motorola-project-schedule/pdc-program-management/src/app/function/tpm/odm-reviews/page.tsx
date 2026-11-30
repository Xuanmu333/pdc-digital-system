"use client";
import {useEffect,useState,type ReactNode} from "react";
import {GearSix,PencilSimple,Plus,ChartBar,X} from "@phosphor-icons/react";
import AppleSelect from "@/components/AppleSelect";
import TablePagination from "@/components/TablePagination";
import {RoadmapProjectSearch} from "@/components/ScheduleGeneratorProjectPicker";
import {Modal} from "@/components/automation/ui";
import {calculateReview,draftError,emptyReview,fiscalPeriod,periodLabel,scoreText,validateRules,type Rules,type Review,type ReviewDraft,type ReviewType,type Supplier,type OdmMode} from "@/lib/odm-reviews";
import s from "./reviews.module.css";
import PerformanceCard from "./PerformanceCard";

export type Entry=Pick<Review,"id"|"period"|"supplierId"|"projectIds"> & {mode:OdmMode|null;productGroup?:string|null;pd:number|null;sw:number|null;technical:number|null;total:number|null;rank:number|null;dimensions:{id:string;name:string;weight:number;score:number|null}[]};
export type TrendPoint={supplierId:string;group:string;period:string;total:number;rank:number;peers:number};
type Index={history?:TrendPoint[];rules:Rules;suppliers:Supplier[];projects:{value:string;label:string}[];periods:string[];entries:Entry[];count:number;pages:number;page:number;completed:number;canEdit:boolean};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const pct=(n:number)=>`${Math.round(n*10000)/100}%`;
async function request(url:string,method="GET",body?:unknown){
  const res=await fetch(url,{method,headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined});
  const data=await res.json();if(!res.ok)throw Error(data.error||"Unable to complete this request.");return data;
}
function Field({label,children}:{label:string;children:ReactNode}){return <div className={s.field}><span>{label}</span>{children}</div>;}
function ScoreInput({label,value,onChange,disabled}:{label:string;value:number|null;onChange:(n:number|null)=>void;disabled:boolean}){
  return <input aria-label={label} type="number" inputMode="decimal" min="0" max="100" step="0.01" placeholder="—" value={value??""} disabled={disabled} onChange={e=>onChange(e.target.value===""?null:Number(e.target.value))}/>;
}
function PeriodPicker({type,value,onChange}:{type:ReviewType;value:string;onChange:(p:string)=>void}){
  const fy=fiscalPeriod(value),year=type==="QBR"?fy.year:Number(value.slice(0,4));
  const years=[...new Set([...Array.from({length:12},(_,i)=>new Date().getFullYear()-6+i),year])].sort((a,b)=>a-b);
  function choose(y:number,m:number){onChange(`${y}-${String(m).padStart(2,"0")}-01`);}
  return <div className={s.period}>
    <AppleSelect ariaLabel={type==="QBR"?"Fiscal year":"Year"} value={String(year)} options={years.map(y=>({value:String(y),label:type==="QBR"?`FY ${y}/${String(y+1).slice(-2)}`:String(y)}))} onChange={v=>choose(Number(v)+(type==="QBR"&&fy.quarter===4?1:0),Number(value.slice(5,7)))}/>
    <AppleSelect ariaLabel={type==="QBR"?"Fiscal quarter":"Month"} value={String(type==="QBR"?fy.quarter:Number(value.slice(5,7)))} options={type==="QBR"?["Q1 · Apr–Jun","Q2 · Jul–Sep","Q3 · Oct–Dec","Q4 · Jan–Mar"].map((label,i)=>({value:String(i+1),label})):Array.from({length:12},(_,i)=>({value:String(i+1),label:new Intl.DateTimeFormat("en",{month:"long"}).format(new Date(2026,i,1))}))} onChange={v=>{const n=Number(v);choose(year+(type==="QBR"&&n===4?1:0),type==="QBR"?n===4?1:n*3+1:n);}}/>
  </div>;
}
export default function Reviews(){
  const [selection,select]=useState(""),[group,setGroup]=useState("");
  const [type,setType]=useState<ReviewType>("MTR"),[period,setPeriod]=useState(""),[supplier,setSupplier]=useState(""),[search,setSearch]=useState(""),[query,setQuery]=useState(""),[page,setPage]=useState(1),[tick,reload]=useState(0);
  const [data,setData]=useState<Index|null>(null),[error,setError]=useState(""),[loadedKey,setLoadedKey]=useState(""),[opening,setOpening]=useState(false);
  const requestKey=JSON.stringify([type,group,period,supplier,query,page,tick]),loading=requestKey!==loadedKey;
  const [editor,setEditor]=useState<{draft:ReviewDraft;rules:Rules;id:string;revision:string|null;readonly:boolean}|null>(null),[settings,setSettings]=useState(false);
  useEffect(()=>{const timer=setTimeout(()=>{setQuery(search);setPage(1);},250);return()=>clearTimeout(timer);},[search]);
  useEffect(()=>{const c=new AbortController();
    fetch(`/api/odm-reviews?${new URLSearchParams({type,group,period,supplier,q:query,page:String(page)})}`,{signal:c.signal}).then(async r=>{const body=await r.json();if(!r.ok)throw Error(body.error);return body;}).then(body=>{if(!c.signal.aborted){setData(body);setError("");}}).catch(e=>{if(e.name!=="AbortError"){setData(null);setError(e.message);}}).finally(()=>{if(!c.signal.aborted)setLoadedKey(requestKey);});return()=>c.abort();
  },[type,group,period,supplier,query,page,requestKey]);
  async function open(id:string){setOpening(true);setError("");try{const {review,rules}=await request(`/api/odm-reviews?id=${encodeURIComponent(id)}`);setEditor({draft:review,rules,id,revision:review.revision,readonly:!data?.canEdit});}catch(e){setError((e as Error).message);}finally{setOpening(false);}}
  const name=(id:string)=>data?.suppliers.find(s=>s.id===id)?.name??id;
  const focus=data?.entries.find(r=>r.id===selection)??data?.entries.find(r=>r.dimensions.length&&r.productGroup)??data?.entries[0];
  return <main className={`workspace-page-frame ${s.root}`}><section className={`workspace-content-surface ${s.surface}`}>
    <header className={s.header}><div><h1>MTR &amp; QBR</h1><p>Supplier performance, from monthly execution to quarterly outcomes.</p></div>{data?.canEdit&&<button className={s.button} onClick={()=>setSettings(true)}><GearSix size={17}/>Scoring settings</button>}</header>
    <div className={s.toolbar}><div className={s.tabs} role="tablist" aria-label="Review type">{(["MTR","QBR"] as const).map(t=><button key={t} role="tab" aria-selected={type===t} onClick={()=>{setType(t);setPeriod("");setPage(1);}}>{t}<small>{t==="MTR"?"Monthly review":"Quarterly review"}</small></button>)}</div>
      <div className={s.filters}><AppleSelect ariaLabel="Product group" value={group} onChange={v=>{setGroup(v);setPage(1);}} options={[{value:"",label:"All groups"},{value:"IoT",label:"IoT"},{value:"Phone",label:"Phone"}]}/><input aria-label="Search supplier or project" placeholder="Search supplier or project…" value={search} onChange={e=>setSearch(e.target.value)}/><AppleSelect ariaLabel="Supplier" value={supplier} onChange={v=>{setSupplier(v);setPage(1);}} options={[{value:"",label:"All suppliers"},...(data?.suppliers??[]).map(x=>({value:x.id,label:x.name}))]}/><AppleSelect ariaLabel="Period" value={period} onChange={v=>{setPeriod(v);setPage(1);}} options={[{value:"",label:"All periods"},...(data?.periods??[]).map(v=>({value:v,label:periodLabel(type,v)}))]}/></div>
    </div>
    {error&&<div role="alert" className={s.error}>{error} <button onClick={()=>reload(t=>t+1)}>Retry</button></div>}
    {!loading&&focus&&<PerformanceCard row={focus} name={name(focus.supplierId)} type={type} history={data?.history??[]}/>}
    <div className={s.tableScroll} aria-busy={loading||opening}>{loading?<p className={s.empty}>Loading reviews…</p>:!data?.entries.length?<div className={s.empty}><ChartBar size={36}/><h2>No {type} reviews yet</h2><p>{data?.canEdit?"Add a supplier in Scoring settings, then create a review.":"Saved supplier reviews will appear here."}</p></div>:<table><thead><tr>{["Supplier","Period","Projects","Mode","PD","SW",...(type==="QBR"?data.rules.dimensions.map(d=>d.name):[]),"Total","Rank"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.entries.map(e=><tr key={e.id} data-focused={focus?.id===e.id}>{e.productGroup?<><td><button onClick={()=>select(e.id)} aria-label={name(e.supplierId)+" "+periodLabel(type,e.period)+" scorecard"}>{name(e.supplierId)}</button><small className={s.historyLabel}>{e.productGroup} · Historical total</small></td><td>{periodLabel(type,e.period)}</td><td className={s.note} colSpan={4}>{e.dimensions.length?"Published scorecard":"Published total only"}</td>{type==="QBR"&&data.rules.dimensions.map(d=><td key={d.id}>{scoreText(e.dimensions.find(x=>x.id===d.id)?.score??null)}</td>)}</>:<><td><button disabled={opening} onClick={()=>{select(e.id);open(e.id);}}>{name(e.supplierId)}</button></td><td>{periodLabel(type,e.period)}</td><td className={s.projectNames}>{e.projectIds.map(id=>data.projects.find(p=>p.value===id)?.label??"Unavailable project").join(", ")}</td><td><span className={s.badge}>{e.mode}</span></td><td>{scoreText(e.pd)}</td><td>{scoreText(e.sw)}</td>{type==="QBR"&&e.dimensions.map(d=><td key={d.id}>{scoreText(d.score)}</td>)}</>}<td><b>{scoreText(e.total)}</b></td><td>{e.rank??"—"}{e.productGroup&&` · ${e.productGroup}`}</td></tr>)}</tbody></table>}</div>
    <TablePagination compact label="Review pages" page={data?.page??1} pages={data?.pages??1} canPrevious={!loading&&(data?.page??1)>1} canNext={!loading&&(data?.page??1)<(data?.pages??1)} onPrevious={()=>setPage(p=>p-1)} onNext={()=>setPage(p=>p+1)}/>
  </section>{data?.canEdit&&!editor&&!settings&&<button className={`workspace-floating-actions ${s.add}`} onClick={()=>setEditor({draft:emptyReview(type,data.rules,today()),rules:data.rules,id:crypto.randomUUID(),revision:null,readonly:false})}><PencilSimple/>Edit</button>}
    {editor&&data&&<ReviewEditor key={editor.id} {...editor} suppliers={data.suppliers} projects={data.projects} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);reload(t=>t+1);}}/>}
    {settings&&data&&<Settings rules={data.rules} suppliers={data.suppliers} onClose={()=>setSettings(false)} onSaved={()=>{setSettings(false);reload(t=>t+1);}}/>}
  </main>;
}
function ReviewEditor({draft:initial,rules,id,revision,readonly,suppliers,projects,onClose,onSaved}:{draft:ReviewDraft;rules:Rules;id:string;revision:string|null;readonly:boolean;suppliers:Supplier[];projects:Index["projects"];onClose:()=>void;onSaved:()=>void}){
  const [draft,edit]=useState(initial),[saving,setSaving]=useState(false),[error,setError]=useState("");const locked=readonly||saving,result=calculateReview(draft,rules);
  const weights=rules.modes[draft.mode],patch=(change:Partial<ReviewDraft>)=>edit(d=>({...d,...change}));
  async function save(){const invalid=draftError(draft,rules);if(invalid){setError(invalid);return;}setSaving(true);setError("");try{await request("/api/odm-reviews","POST",{id,before:revision,draft});onSaved();}catch(e){setError((e as Error).message);}finally{setSaving(false);}}
  return <Modal title={`${draft.type} review`} className={s.drawer} busy={saving} onClose={onClose}>
    <header><div><small>{revision?"Saved scoring rules":"New assessment"}</small><h2>{draft.type} review</h2></div><button aria-label="Close review" disabled={saving} onClick={onClose}><X size={20}/></button></header>
    <div className={s.drawerBody}><fieldset disabled={locked}>
      <div className={s.formGrid}><Field label="Supplier *"><AppleSelect disabled={locked} ariaLabel="Review supplier" value={draft.supplierId} options={[{value:"",label:"Choose supplier"},...suppliers.filter(x=>x.active||x.id===draft.supplierId).map(x=>({value:x.id,label:x.name}))]} onChange={supplierId=>patch({supplierId})}/></Field><Field label="ODM mode *"><AppleSelect disabled={locked} ariaLabel="ODM mode" value={draft.mode} onChange={v=>patch({mode:v as OdmMode})} options={["ODM1","ODM2","Mix"].map(value=>({value,label:value}))}/></Field></div>
      <Field label="Reporting period *"><PeriodPicker type={draft.type} value={draft.period} onChange={period=>patch({period})}/></Field>
      <RoadmapProjectSearch required disabled={locked} options={projects.filter(p=>!draft.projectIds.includes(p.value))} value="" onChange={projectId=>{if(projectId)patch({projectIds:[...draft.projectIds,projectId]});}}/>
      <div className={s.chips}>{draft.projectIds.map(id=><button key={id} type="button" aria-label={`Remove ${projects.find(p=>p.value===id)?.label??id}`} onClick={()=>patch({projectIds:draft.projectIds.filter(p=>p!==id)})}>{projects.find(p=>p.value===id)?.label??"Unavailable project"}{!readonly&&<X/>}</button>)}</div>
      <div className={s.summary}><div><small>PD · {pct(weights.pd)}</small><b>{scoreText(result.pd)}</b></div><div><small>SW · {pct(weights.sw)}</small><b>{scoreText(result.sw)}</b></div><div><small>{draft.type==="QBR"?"Technical":"MTR total"}</small><b>{scoreText(result.technical)}</b></div>{draft.type==="QBR"&&<div><small>QBR total</small><b>{scoreText(result.total)}</b></div>}</div>
      <p className={s.note}>Scores: 0–100. Empty fields remain unscored. {draft.type==="QBR"?"PD is scored independently from MTR. Technical is calculated from PD and SW.":"Each criterion combines the two teams using the selected ODM weights."}</p>
      {rules.categories.map(cat=><section key={cat.id} className={s.group}><h3>{cat.name}<span>{pct(cat.weight)}</span></h3>{rules.criteria.filter(c=>c.categoryId===cat.id).map(c=>{const row=draft.scores.find(x=>x.criterionId===c.id)!;const update=(value:Partial<typeof row>)=>patch({scores:draft.scores.map(x=>x.criterionId===c.id?{...x,...value}:x)});return <div className={s.criterion} key={c.id}><h4>{c.name}<small>{pct(c.weight)} of category</small></h4><details><summary>Scoring criterion</summary><p>{c.criterion}</p></details><div className={s.scoreGrid}>
        <Field label="PD score"><ScoreInput label={`${c.name} PD score`} value={row.pd} disabled={locked} onChange={pd=>update({pd})}/></Field><Field label="PD comments"><textarea aria-label={`${c.name} PD comments`} value={row.pdComments} onChange={e=>update({pdComments:e.target.value})}/></Field>
        {draft.type==="MTR"&&<><Field label="SW score"><ScoreInput label={`${c.name} SW score`} value={row.sw} disabled={locked} onChange={sw=>update({sw})}/></Field><Field label="SW comments"><textarea aria-label={`${c.name} SW comments`} value={row.swComments} onChange={e=>update({swComments:e.target.value})}/></Field></>}
      </div>{draft.type==="MTR"&&<><p className={s.note}>Integrated · {scoreText(row.pd===null||row.sw===null?null:row.pd*weights.pd+row.sw*weights.sw)}</p><Field label="Integrated comments"><textarea aria-label={`${c.name} integrated comments`} value={row.comments} onChange={e=>update({comments:e.target.value})}/></Field></>}</div>;})}</section>)}
      {draft.type==="QBR"&&<><section className={s.group}><h3>Software assessment<span>{pct(weights.sw)} of Technical</span></h3><div className={s.criterion}><div className={s.scoreGrid}><Field label="SW score"><ScoreInput label="QBR SW score" value={draft.sw} disabled={locked} onChange={sw=>patch({sw})}/></Field><Field label="SW comments"><textarea aria-label="QBR SW comments" value={draft.swComments} onChange={e=>patch({swComments:e.target.value})}/></Field></div></div></section><section className={s.group}><h3>QBR scorecard<span>7 dimensions</span></h3>{rules.dimensions.map(dim=><div className={s.criterion} key={dim.id}><h4>{dim.name}<small>{pct(dim.weight)}</small></h4>{dim.id==="technical"?<p>Calculated · {scoreText(result.technical)}</p>:<div className={s.scoreGrid}><Field label="Score"><ScoreInput label={`${dim.name} score`} value={draft.qbr.find(q=>q.dimensionId===dim.id)!.score} disabled={locked} onChange={score=>patch({qbr:draft.qbr.map(q=>q.dimensionId===dim.id?{...q,score}:q)})}/></Field><Field label="Comments"><textarea aria-label={`${dim.name} comments`} value={draft.qbr.find(q=>q.dimensionId===dim.id)!.comments} onChange={e=>patch({qbr:draft.qbr.map(q=>q.dimensionId===dim.id?{...q,comments:e.target.value}:q)})}/></Field></div>}</div>)}</section></>}
      <Field label="Overall comments"><textarea aria-label="Overall comments" value={draft.comments} onChange={e=>patch({comments:e.target.value})}/></Field>
    </fieldset></div>
    <footer>{error&&<p role="alert" className={s.error}>{error}</p>}<span>{result.total===null?"Incomplete scores · saved as draft":"All scores completed"}</span><button disabled={saving} className={s.button} onClick={onClose}>{readonly?"Close":"Cancel"}</button>{!readonly&&<button className={s.primary} disabled={saving} onClick={save}>{saving?"Saving…":"Save"}</button>}</footer>
  </Modal>;
}
function Settings({rules:original,suppliers,onClose,onSaved}:{rules:Rules;suppliers:Supplier[];onClose:()=>void;onSaved:()=>void}){
  const [rules,setRules]=useState(()=>structuredClone(original)),[list,setList]=useState(suppliers),[newName,setNewName]=useState(""),[newActive,setNewActive]=useState(true),[supplierId,setSupplierId]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const selected=list.find(s=>s.id===supplierId),weightsChanged=JSON.stringify(rules)!==JSON.stringify(original);
  const changes=list.flatMap(item=>{
    const before=suppliers.find(s=>s.id===item.id)??null;
    return before?.name===item.name&&before.active===item.active?[]:[{...item,before}];
  });
  function addSupplier(){
    const name=newName.normalize("NFKC").trim();
    if(!name||list.some(s=>s.name.normalize("NFKC").trim().toLowerCase()===name.toLowerCase())){setError("Enter a unique supplier name.");return;}
    setList([...list,{id:crypto.randomUUID(),name,active:newActive}]);setNewName("");setNewActive(true);setError("");setNotice(name+" added to draft.");
  }
  function editSupplier(change:Partial<Pick<Supplier,"name"|"active">>){
    setList(list.map(item=>item.id===supplierId?{...item,...change}:item));setNotice("");setError("");
  }
  async function save(){
    if(newName.trim()){setError("Click Add supplier to include the new name, or clear it before saving.");setSupplierId("");return;}
    if(weightsChanged){try{validateRules(rules);}catch{setError("Each group must total 100%. Category, sub-item and QBR weights must be greater than zero.");return;}}
    setBusy(true);setError("");
    try{await request("/api/odm-reviews","PATCH",{action:"settings",suppliers:changes,...(weightsChanged?{before:original.id,rules}:{})});onSaved();}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  function weightInput(label:string,value:number,change:(v:number)=>void){return <label className={s.weight}><span>{label}</span><div><input aria-label={label} type="number" min="0" max="100" step="0.1" value={Math.round(value*10000)/100} onChange={e=>change(Number(e.target.value)/100)}/>%</div></label>;}
  return <Modal title="Scoring settings" className={s.drawer} busy={busy} onClose={onClose}><header><h2>Scoring settings</h2><button aria-label="Close settings" disabled={busy} onClick={onClose}><X/></button></header><div className={s.drawerBody}><fieldset disabled={busy}>
    <section className={s.group}><h3>Suppliers</h3><div className={s.criterion}><AppleSelect ariaLabel="Manage supplier" disabled={busy} value={supplierId} options={[{value:"",label:"New supplier"},...list.map(x=>({value:x.id,label:(x.name||"Unnamed supplier")+(x.active?"":" · Inactive")}))]} onChange={id=>{setSupplierId(id);setError("");setNotice("");}}/><Field label="Supplier name"><input aria-label="Supplier name" value={selected?selected.name:newName} maxLength={160} onChange={e=>selected?editSupplier({name:e.target.value}):setNewName(e.target.value)}/></Field><label className={s.check}><input type="checkbox" checked={selected?selected.active:newActive} onChange={e=>selected?editSupplier({active:e.target.checked}):setNewActive(e.target.checked)}/>Available for new reviews</label>{!selected&&<button type="button" className={s.button} disabled={!newName.trim()||busy} onClick={addSupplier}><Plus/>Add supplier</button>}<p role="status" className={s.note}>{notice}</p></div></section>
    <p className={s.note}>Supplier and percentage changes stay in this draft until you save. Existing reviews keep their original weights.</p>
    <section className={s.group}><h3>PD / SW split</h3>{(["ODM1","ODM2","Mix"] as const).map(mode=><div className={s.criterion} key={mode}><h4>{mode}</h4><div className={s.formGrid}>{(["pd","sw"] as const).map(team=><div key={team}>{weightInput(`${mode} ${team.toUpperCase()}`,rules.modes[mode][team],v=>setRules(r=>({...r,modes:{...r.modes,[mode]:{...r.modes[mode],[team]:v}}})))}</div>)}</div></div>)}</section>
    <section className={s.group}><h3>PD / MTR scoring weights</h3>{rules.categories.map(cat=><div className={s.criterion} key={cat.id}>{weightInput(cat.name,cat.weight,v=>setRules(r=>({...r,categories:r.categories.map(c=>c.id===cat.id?{...c,weight:v}:c)})))}<div className={s.subweights}>{rules.criteria.filter(c=>c.categoryId===cat.id).map(c=><div key={c.id}>{weightInput(c.name,c.weight,v=>setRules(r=>({...r,criteria:r.criteria.map(x=>x.id===c.id?{...x,weight:v}:x)})))}</div>)}</div></div>)}</section>
    <section className={s.group}><h3>QBR dimensions</h3><div className={s.criterion}>{rules.dimensions.map(d=><div key={d.id}>{weightInput(`QBR ${d.name}`,d.weight,v=>setRules(r=>({...r,dimensions:r.dimensions.map(x=>x.id===d.id?{...x,weight:v}:x)})))}</div>)}</div></section>
  </fieldset></div><footer>{error&&<p className={s.error} role="alert">{error}</p>}<button className={s.button} disabled={busy} onClick={onClose}>Cancel</button><button className={s.primary} disabled={busy||(!weightsChanged&&!changes.length&&!newName.trim())} onClick={save}>{busy?"Saving…":"Save changes"}</button></footer></Modal>;
}
