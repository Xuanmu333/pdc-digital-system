'use client';
import {useEffect,useId,useImperativeHandle,useRef,useState,type CSSProperties,type Ref} from 'react';
import {flushSync} from 'react-dom';
import gsap from 'gsap';
import {useGSAP} from '@gsap/react';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import ApplePopover from '@/components/ApplePopover';
import {Cover,Icon} from './ui';
import {DAY,dateMs,iso,today,status,stateClass,stages,type Task,type Tool} from './model';
gsap.registerPlugin(useGSAP,ScrollTrigger);
export type GanttHandle={focusSubtasks:(ids:string[])=>void};
export default function Gantt({ref,tasks,tools,categories,title,loading,onRefresh}:{ref?:Ref<GanttHandle>;tasks:Task[];tools:Tool[];categories:string[];title:string;loading:boolean;onRefresh:()=>void}){
 const root=useRef<HTMLElement>(null);
 const [monthly,setMonthly]=useState(false),[collapsed,setCollapsed]=useState<Set<string>>(()=>new Set());
 const [highlighted,setHighlighted]=useState<string[]>([]);
 const [preview,setPreview]=useState<string|null>(null),anchor=useRef<HTMLButtonElement>(null),closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null),tooltipId=useId();
 const previewTool=tools.find(tool=>tool.workstreamIds.includes(preview||''));
 function keepPreview(){if(closeTimer.current)clearTimeout(closeTimer.current)}
 function closePreview(){keepPreview();setPreview(null)}
 function leavePreview(){keepPreview();closeTimer.current=setTimeout(()=>setPreview(null),180)}
 function showPreview(task:Task,element:HTMLButtonElement){keepPreview();if(!task.parentId){setPreview(null);return}anchor.current=element;setPreview(task.id)}
 useEffect(()=>{
  const clear=(event:PointerEvent)=>{const target=event.target as Element;if(root.current?.contains(target)&&target.closest('.bar,.task-label')||target.closest('[data-automation-preview]'))return;setHighlighted([])};
  document.addEventListener('pointerdown',clear);
  return()=>{document.removeEventListener('pointerdown',clear);if(closeTimer.current)clearTimeout(closeTimer.current)};
 },[]);
 useImperativeHandle(ref,()=>({focusSubtasks(ids){
  const linked=tasks.filter(task=>task.parentId&&ids.includes(task.id));
  flushSync(()=>{setHighlighted(linked.map(task=>task.id));setCollapsed(previous=>new Set([...previous].filter(id=>!linked.some(task=>task.parentId===id))));setPreview(null)});
  ScrollTrigger.refresh();
  const row=Array.from(root.current?.querySelectorAll<HTMLElement>('.child-row')||[]).find(element=>element.dataset.taskId===linked[0]?.id);
  const target=row||root.current;
  target?.focus({preventScroll:true});
  target?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:row?'center':'start'});
 }}),[tasks]);
 const parents=tasks.filter(t=>!t.parentId),min=tasks.length?Math.min(...tasks.map(t=>dateMs(t.startDate))):dateMs(today()),max=tasks.length?Math.max(...tasks.map(t=>dateMs(t.endDate))):min+28*DAY;
 const start=min-((new Date(min).getUTCDay()+6)%7)*DAY,days=Math.max(28,Math.ceil((max-start+DAY)/DAY/7)*7),end=start+days*DAY;
 const ticks:{label:string;position:number}[]=[];
 if(monthly){const date=new Date(start);date.setUTCDate(1);while(date.getTime()<end){const left=Math.max(start,date.getTime()),next=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1);ticks.push({label:date.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}).toUpperCase(),position:((left+Math.min(end,next))/2-start)/DAY/days*100});date.setTime(next)}}else{const count=Math.min(12,Math.ceil(days/7));for(let i=0;i<count;i++)ticks.push({label:iso(start+Math.floor(i*days/count/7)*7*DAY).slice(5).replace('-','.'),position:(i+.5)/count*100})}
 const now=(dateMs(today())-start)/DAY/days;
 useGSAP(()=>{const media=gsap.matchMedia();media.add('(prefers-reduced-motion: no-preference)',()=>{gsap.fromTo('.bar',{scaleX:0,opacity:0},{scaleX:1,opacity:1,transformOrigin:'left center',duration:.9,ease:'power3.out',stagger:.035,scrollTrigger:{trigger:root.current,start:'top 95%',once:true}})});return()=>media.revert()},{scope:root,dependencies:[tasks],revertOnUpdate:true});
 function details(task:Task){setHighlighted([task.id]);closePreview()}
 function bar(task:Task){return <button className={`bar ${stateClass(task)}`} aria-label={`${task.name}, ${status(task)}, ${task.progress}%`} aria-pressed={highlighted.includes(task.id)} aria-describedby={preview===task.id&&previewTool?tooltipId:undefined} onMouseEnter={event=>showPreview(task,event.currentTarget)} onMouseLeave={leavePreview} onFocus={event=>showPreview(task,event.currentTarget)} onBlur={leavePreview} style={{'--start':(dateMs(task.startDate)-start)/DAY/days*100+'%','--width':(dateMs(task.endDate)-dateMs(task.startDate)+DAY)/DAY/days*100+'%','--progress':task.progress+'%'} as CSSProperties} onClick={()=>details(task)}><span>{status(task)}{!task.parentId&&` · ${task.progress}%`}</span></button>}
 const month=(value:number)=>new Date(value).toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}).toUpperCase();
 return <section className="plan" ref={root} aria-label="Delivery roadmap"><div className="plan-header"><div className="plan-title"><div className="section-symbol"><Icon name="timeline"/></div><div><h2>{title||'Delivery roadmap'}</h2><p>{parents.length} workstreams · {tasks.length-parents.length} subtasks</p></div></div><div className="controls"><div className="segmented"><button className={!monthly?'chosen':''} aria-pressed={!monthly} onClick={()=>setMonthly(false)}>Weeks</button><button className={monthly?'chosen':''} aria-pressed={monthly} onClick={()=>setMonthly(true)}>Months</button></div><button className="icon-button" aria-label="Refresh delivery plan" disabled={loading} onClick={onRefresh}><Icon name="refresh"/></button></div></div><div className="timeline-toolbar"><span>{month(start)} — {month(end-1)} {new Date(end-1).getUTCFullYear()}</span><div className="legend"><span><i className="done"/>Complete</span><span><i className="active"/>In progress</span><span><i className="waiting"/>Planned</span></div></div>{!parents.length?<div className="empty-plan"><Icon name="timeline"/><h3>No linked workstreams yet.</h3><p>Add a tool and enter its delivery dates to create a plan.</p></div>:<div className="gantt"><div className="ghead"><div className="glabel">Workstream / task <span>Progress</span></div><div className="dates">{ticks.map(t=><span className={`tick ${monthly?'month-tick':''}`} key={t.position} style={{left:t.position+'%'}}>{t.label}</span>)}</div></div><div className="tracks"><div>{parents.map((task,i)=>{const children=tasks.filter(t=>t.parentId===task.id),open=!collapsed.has(task.id);return <div className="task-group" data-workstream-id={task.id} key={task.id}><div className={`row ${highlighted.includes(task.id)?'plan-highlighted':''}`} data-task-id={task.id}><div className="task"><button className="task-toggle" disabled={!children.length} aria-expanded={open} aria-label={`${open?'Collapse':'Expand'} ${task.name} subtasks`} onClick={()=>setCollapsed(previous=>{const next=new Set(previous);if(open)next.add(task.id);else next.delete(task.id);return next})}><Icon name="chevron"/></button><span className="task-icon"><Icon name={['integration','document','approval','report','alert','release'][i%6]}/></span><button className="task-label" onClick={()=>details(task)}>{task.name}</button><span className="percent">{task.progress}%</span></div><div className="track">{bar(task)}</div></div><div className={`children ${open?'expanded':''} ${children.some(child=>highlighted.includes(child.id))?'linked-children':''}`} inert={!open}><div className="children-inner">{children.map(child=><div className={`row child-row ${highlighted.includes(child.id)?'plan-highlighted':''}`} data-task-id={child.id} tabIndex={-1} aria-label={highlighted.includes(child.id)?`${child.name}, linked subtask`:undefined} key={child.id}><div className="task"><button className="task-label" onClick={()=>details(child)}>{child.name}</button><span className="percent">{child.progress}%</span></div><div className="track">{bar(child)}</div></div>)}</div></div></div>})}</div>{now>=0&&now<=1&&<div className="today" style={{'--today':now} as CSSProperties}><span>{today().slice(5).replace('-','.')}</span></div>}</div></div>}

 {previewTool&&<ApplePopover key={preview} open anchorRef={anchor} onClose={closePreview} id={tooltipId} role="tooltip" ariaLabel={`${previewTool.name} tool preview`} width={320} estimatedHeight={340} className="apple-tooltip automation-gantt-preview"><div className="automation-workspace" data-automation-preview onMouseEnter={keepPreview} onMouseLeave={leavePreview}><article className="tool-card"><Cover tool={previewTool} index={Math.max(0,categories.indexOf(previewTool.category))}/><div className="tool-card-copy"><div className="card-overline"><span>{previewTool.category}</span><span className={`stage stage-${stages.indexOf(previewTool.status)}`}><i/>{previewTool.status}</span></div><h3>{previewTool.name}</h3><p>{previewTool.summary}</p></div><div className="tool-card-footer"><span className="tool-owner"><Icon name="layers"/>{previewTool.owner||'Owner not assigned'}</span></div></article></div></ApplePopover>}
 </section>
}
