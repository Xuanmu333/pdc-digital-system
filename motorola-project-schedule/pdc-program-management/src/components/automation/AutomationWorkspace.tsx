'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal,flushSync} from 'react-dom';
import {PencilSimple} from '@phosphor-icons/react';
import {validateTools} from '@/lib/automation/validation.mjs';
import gsap from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {useGSAP} from '@gsap/react';
import AppleSelect from '@/components/AppleSelect';
import {Cover,Icon,Modal,WeightTitle} from './ui';
import {CategoryEditor,ToolEditor} from './Editors';
import Gantt,{type GanttHandle} from './Gantt';
import {stages,buildToolCards,request,message,type Collection,type Plan,type Tool,type ToolPlan} from './model';
import './workspace.css';
import './loading.css';
import {dateProgress} from '@/lib/automation/progress.mjs';
import {usePlanToday} from './usePlanToday';
gsap.registerPlugin(useGSAP,ScrollTrigger);
export default function AutomationWorkspace(){
 const day=usePlanToday();
 const gantt=useRef<GanttHandle>(null);
 const root=useRef<HTMLDivElement>(null),delivery=useRef<HTMLElement>(null);
 const [collection,setCollection]=useState<Collection|null>(null),[plan,setPlan]=useState<Plan|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[stage,setStage]=useState('');
 const [categoryEditor,setCategoryEditor]=useState(false),[toolEditor,setToolEditor]=useState<Tool|null>(null),[detail,setDetail]=useState<Tool|null>(null);
 const [saving,setSaving]=useState(false);
 const categories=useMemo(()=>collection?.categories||[],[collection]),canManage=collection?.canManage===true,canEdit=collection?.canEdit===true,ready=collection!==null&&plan!==null;
 const tasks=useMemo(()=>(plan?.tasks||[]).map(task=>({...task,progress:dateProgress(task.startDate,task.endDate,day)})),[plan,day]),roots=tasks.filter(t=>!t.parentId),subtasks=tasks.filter(t=>t.parentId);
 const tools=useMemo(()=>buildToolCards(tasks,collection?.tools||[],categories),[tasks,collection,categories]);
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean),matches=tools.filter(t=>(!category||t.category===category)&&(!stage||t.status===stage)&&words.every(w=>[t.name,t.summary,t.description,t.problem,t.benefits,t.owner,t.tags,t.version,t.language].join(' ').toLowerCase().includes(w)));
 const load=useCallback((signal?:AbortSignal,refresh=false)=>request<{collection:Collection;plan:Plan}>(refresh?'workspace?refresh=1':'workspace',undefined,signal).then(({collection:nextCollection,plan:nextPlan})=>{
  if(signal?.aborted)return;setCollection(nextCollection);setPlan(nextPlan);setError('');setCategory(previous=>nextCollection.categories.includes(previous)?previous:'');
 }).catch(e=>{if(!signal?.aborted)setError(message(e))}).finally(()=>{if(!signal?.aborted)setLoading(false)}),[]);
 useEffect(()=>{const controller=new AbortController();void load(controller.signal);return()=>controller.abort()},[load]);
 useGSAP(()=>{
  const media=gsap.matchMedia();media.add('(prefers-reduced-motion: no-preference)',()=>{
   gsap.to('.showcase-atmosphere',{y:100,ease:'none',scrollTrigger:{trigger:root.current?.querySelector('.catalog-section'),start:'top top',end:'bottom top',scrub:1}});
   gsap.from('.chapter-heading',{y:45,autoAlpha:0,ease:'none',scrollTrigger:{trigger:delivery.current,start:'top 95%',end:'top 55%',scrub:.6}});
   gsap.from('.plan',{y:55,autoAlpha:.35,ease:'none',scrollTrigger:{trigger:delivery.current,start:'top 85%',end:'top 30%',scrub:.65}});
  });let alive=true;document.fonts.ready.then(()=>{if(alive)ScrollTrigger.refresh()});return()=>{alive=false;media.revert()};
 },{scope:root});
 useEffect(()=>{ScrollTrigger.refresh()},[matches.length,loading]);
 function viewPlan(ids:string[]=[]){flushSync(()=>setDetail(null));gantt.current?.focusSubtasks(ids)}
 function editTool(tool?:Tool){
  if(saving)return;
  setDetail(null);setToolEditor(tool?{...tool,id:collection?.tools.some(existing=>existing.id===tool.id)?tool.id:crypto.randomUUID(),workstreamIds:[...tool.workstreamIds]}:{id:crypto.randomUUID(),name:'',summary:'',description:'',category:categories[0],status:'Planned',owner:'',tags:'',url:'',cover:'',workstreamIds:[]});
 }
 async function applyTool(tool:Tool,toolPlan:ToolPlan|null){
  if(!collection||!plan)throw new Error('Refresh the workspace before saving.');
  const clean=validateTools([tool],categories)[0] as Tool;
  setSaving(true);
  try{
   const saved=await request<{collection:Pick<Collection,'tools'|'categories'|'revision'|'warning'>;plan:Plan}>('tools',{tool:clean,plan:toolPlan,collectionRevision:collection.revision,planRevision:plan.revision});
   setCollection({...collection,...saved.collection});setPlan(saved.plan);setError(saved.collection.warning||'');
  }finally{setSaving(false)}
 }
 async function applyCategories(rows:{name:string;original:string|null}[]){
  if(!collection||!plan)throw new Error('Refresh the workspace before saving.');
  setSaving(true);
  try{
   const saved=await request<{collection:Pick<Collection,'tools'|'categories'|'revision'|'warning'>;plan:Plan}>('categories',{categories:rows,collectionRevision:collection.revision,planRevision:plan.revision});
   setCollection({...collection,...saved.collection});setPlan(saved.plan);setCategory('');setError(saved.collection.warning||'');
  }finally{setSaving(false)}
 }
 const refresh=()=>{if(saving||loading)return;setLoading(true);void load(undefined,true)};
 function clear(){setQuery('');setCategory('');setStage('')}
 return <div className="automation-workspace" ref={root}><div className="workspace-main"><section className="catalog-section" aria-label="Automation collection" aria-busy={loading}><div className="showcase-atmosphere" aria-hidden="true"><div className="showcase-orbit"/><div className="showcase-orbit orbit-two"/></div><div className="showcase-heading"><div><div className="eyebrow">AUTOMATION COLLECTION</div><WeightTitle/><p>Discover the tools that move our teams forward.<br/>Explore what we do. See what comes next.</p></div><div className="showcase-summary"><div className="collection-metrics"><div><b>{ready?String(tools.length).padStart(2,'0'):'—'}</b><span>Tools</span></div><div><b>{ready?String(tools.filter(t=>t.status==='Live').length).padStart(2,'0'):'—'}</b><span>Live</span></div><div><b>{ready?String(categories.length).padStart(2,'0'):'—'}</b><span>Workstreams</span></div></div><div className="showcase-actions"><button className="text-button" disabled={!ready} onClick={()=>viewPlan()}>Delivery plan ↓</button>{canEdit&&<button className="button primary" disabled={loading||saving} onClick={()=>editTool()}><Icon name="plus"/>Add tool</button>}</div></div></div>
 <div className="catalog-toolbar"><label className="tool-search"><Icon name="search"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search tools, teams or capabilities…" aria-label="Search tools"/></label><div className="stage-select"><span>Stage</span><AppleSelect ariaLabel="Filter tools by stage" value={stage} options={[{value:'',label:'All stages'},...stages.map(value=>({value,label:value}))]} onChange={setStage}/></div><button className="icon-button" aria-label="Refresh tools" disabled={loading||saving} onClick={refresh}><Icon name="refresh"/></button></div>
 <div className="catalog-filter-row"><div className="category-filters" role="group" aria-label="Filter tools by category">{['',...categories].map(c=><button key={c} className={c===category?'active':''} aria-pressed={c===category} onClick={()=>setCategory(c)}>{c||'All tools'}</button>)}</div><div className="catalog-results"><span aria-live="polite">{ready?`${matches.length} of ${tools.length} tools`:loading?'Loading tools…':'Tools unavailable'}</span>{(query||category||stage)&&<button onClick={clear}>Clear filters</button>}</div></div>
 {canManage&&typeof document!=='undefined'&&createPortal(<div className="workspace-floating-actions" role="group" aria-label="Workspace editing"><button type="button" disabled={loading||saving||!collection||!plan} onClick={()=>setCategoryEditor(true)} className="flex h-12 items-center gap-2 rounded-full bg-[#2563EB] px-6 text-[14px] font-semibold text-white shadow-[0_12px_30px_-8px_rgba(15,23,42,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#1d4ed8] disabled:opacity-60"><PencilSimple size={15} weight="bold" aria-hidden="true"/>Edit</button></div>,document.body)}
 {!ready&&loading&&<div className="tool-grid" role="status" aria-label="Loading tools"><span className="sr-only">Loading tools and delivery plan…</span>{Array.from({length:12},(_,i)=><div className="tool-card tool-skeleton" aria-hidden="true" key={i}><div className="tool-cover"/><div className="tool-card-copy"><i/><i/><i/></div><div className="tool-card-footer"><i/></div></div>)}</div>}
 <div className="tool-grid">{matches.map((t,i)=><article className="tool-card" key={`${t.workstreamIds[0]||'standalone'}:${t.id}`}><button className="tool-open" aria-label={`View ${t.name}`} onClick={()=>setDetail(t)}><Cover tool={t} index={Math.max(0,categories.indexOf(t.category))} priority={i<6}/><div className="tool-card-copy"><div className="card-overline"><span>{t.category}</span><span className={`stage stage-${stages.indexOf(t.status)}`}><i/>{t.status}</span></div><h3>{t.name}<span>↗</span></h3><p>{t.summary}</p></div></button><div className="tool-card-footer"><span className="tool-owner"><Icon name="layers"/>{t.owner||'Owner not assigned'}</span></div></article>)}</div>{ready&&!matches.length&&<div className="catalog-empty"><h2>No tools found.</h2><p>Try another keyword or clear your filters.</p><button className="button secondary" onClick={clear}>Clear filters</button></div>}{error&&<p className="catalog-status" role="alert">{error} <button className="text-button" disabled={loading} onClick={refresh}>Retry</button></p>}</section>
 <section ref={delivery} className="delivery-section" aria-label="Delivery plan"><div className="chapter-heading"><div><span className="eyebrow">FROM VISION TO DELIVERY</span><h2>Make progress visible.</h2></div></div>{ready?<Gantt ref={gantt} tasks={tasks} tools={tools} categories={categories} title="" loading={loading||saving} onRefresh={refresh}/>:<div className="plan empty-plan">{loading?'Loading delivery plan…':'Delivery plan unavailable.'}</div>}</section><footer className="page-footer"><span>PDC DIGITAL SYSTEM</span><span>Designed for a more connected way of working.</span></footer></div>
 {detail&&<Modal title={detail.name} className="tool-detail-dialog" onClose={()=>setDetail(null)}><button className="icon-button tool-dialog-close" aria-label="Close tool details" onClick={()=>setDetail(null)}><Icon name="close"/></button><Cover tool={detail} index={Math.max(0,categories.indexOf(detail.category))}/><div className="tool-detail-copy"><div className="card-overline"><span>{detail.category}</span><span>{detail.status}</span></div><h2>{detail.name}</h2><p className="tool-lead">{detail.summary}</p><div className="tool-profile-sections">{[['Problem & scenario',detail.problem],['Solution & design',detail.description],['Benefits & time savings',detail.benefits]].map(([label,value])=>value&&<section key={label}><h3>{label}</h3><p>{value}</p></section>)}</div><div className="tool-tags">{detail.tags.split(',').filter(Boolean).map((tag,i)=><span key={i}>{tag.trim()}</span>)}</div><dl className="tool-facts"><div><dt>CONTRIBUTORS / OWNER</dt><dd>{detail.owner||'Not assigned'}</dd></div>{detail.version&&<div><dt>VERSION</dt><dd>{detail.version}</dd></div>}{detail.language&&<div><dt>LANGUAGE / PLATFORM</dt><dd>{detail.language}</dd></div>}{detail.workstreamIds.length>0&&<div><dt>LINKED SUBTASKS</dt><dd>{subtasks.filter(t=>detail.workstreamIds.includes(t.id)).map(t=>`${roots.find(parent=>parent.id===t.parentId)?.name||'Plan'} / ${t.name}`).join(', ')||'No linked subtasks yet.'}</dd></div>}</dl><div className="tool-detail-actions">{detail.url&&<a className="button primary" href={detail.url} target="_blank" rel="noopener noreferrer">Open tool<Icon name="external"/></a>}{detail.sopUrl&&<a className="button secondary" href={detail.sopUrl} target="_blank" rel="noopener noreferrer">SOP document<Icon name="external"/></a>}{detail.workstreamIds.length>0&&<button className="button secondary" disabled={!subtasks.some(task=>detail.workstreamIds.includes(task.id))} onClick={()=>viewPlan(detail.workstreamIds)}>View delivery plan</button>}{canEdit&&<button className="text-button" onClick={()=>editTool(detail)}>Edit tool</button>}</div></div></Modal>}
 {toolEditor&&collection&&<ToolEditor tool={toolEditor} categories={categories} tasks={tasks} onClose={()=>setToolEditor(null)} onSave={applyTool}/>}
 {categoryEditor&&canManage&&<CategoryEditor categories={categories} tools={tools} onClose={()=>setCategoryEditor(false)} onSave={applyCategories}/>}
 </div>
}
