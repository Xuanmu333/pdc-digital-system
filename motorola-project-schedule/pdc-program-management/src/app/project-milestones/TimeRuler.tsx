import {useLayoutEffect,useMemo,useRef,useState} from "react";
import {X} from "@phosphor-icons/react";
import {parseCalendarDate} from "@/lib/apple-calendar";
import type {SavedMilestone} from "@/lib/project-milestones";
import {milestoneDate} from "./dates";
import "./time-ruler.css";

const day=86400000;
const wrap=(n:number,span:number)=>((n%span)+span)%span;
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const detailFields=[["issue","Issue"],["solution","Optimization Opportunity"],["impact","Impact"],["remarks","Remarks"],["report","Report"],["tpm","TPM"],["owner","Owner"]] as const;
function buildStops(rows:SavedMilestone[]){
  const groups=new Map<string,SavedMilestone[]>();
  for(const row of rows){
    const key=parseCalendarDate(row.date)!==null?row.date:"";
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(row);
  }
  let x=0,previous:number|null=null;
  return [...groups.keys()].sort().reverse().map((date,i)=>{
    const time=parseCalendarDate(date);
    // Make adjacent days legible without making a year-long gap miles of dragging.
    if(i)x+=time!==null&&previous!==null?clamp(345+80*Math.sqrt((previous-time)/day),400,2700):600;
    previous=time;
    return {date,time,x,label:date?milestoneDate(date):"Undated",events:groups.get(date)!};
  });
}
export default function TimeRuler({rows,onYear,startAtEnd=false,nextArchivePage}:{rows:SavedMilestone[];onYear:(year:string)=>void;startAtEnd?:boolean;nextArchivePage?:(dir:number)=>void}){
  const dates=useMemo(()=>buildStops(rows),[rows]);
  const stage=useRef<HTMLDivElement>(null), step=useRef<(dir:number)=>void>(()=>{});
  const suppressClick=useRef(false),dialog=useRef<HTMLDialogElement>(null);
  const [selection,select]=useState<SavedMilestone|null>(null);
  useLayoutEffect(()=>{
    if(selection!==null)dialog.current?.showModal();
  },[selection]);
  useLayoutEffect(()=>{
    const el=stage.current!,canvas=el.querySelector("canvas")!,ctx=canvas.getContext("2d");
    let previousYear="",leaving=false;
    function cross(dir:number){if(nextArchivePage&&!leaving){leaving=true;nextArchivePage(dir);}return !!nextArchivePage;}
    const groups=Array.from(el.querySelectorAll(".tr-stack"),g=>Array.from(g.querySelectorAll("button")));
    const layer=el.querySelector<HTMLElement>(".tr-cards")!,toolbar=el.closest(".ev-canvas")!.querySelector<HTMLElement>(".ev-toolbar")!;
    let stops:{x:number;time:number|null;label:string;items:{button:HTMLButtonElement;offset:number;fit:number}[]}[]=[];
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    let pos=0,target=0,width=0,cycle=1,frame=0,last=0,pointer:number|null=null,origin=0,base=0,prevX=0,prevTime=0,speed=0;
    function paint(){
      if(nextArchivePage&&(pos< -90||pos>stops[stops.length-1].x+90)){cross(pos<0?-1:1);return;}
      const focus=width*(width<640?.12:.24),p=nextArchivePage?clamp(pos,0,stops.at(-1)!.x):wrap(pos,cycle);
      const lastStop=stops[stops.length-1];
      let i=0;while(i+1<stops.length&&stops[i+1].x<=p)i++;
      const a=stops[i],b=stops[i+1];
      const t=b?(p-a.x)/(b.x-a.x):0;
      const time=b&&a.time!==null&&b.time!==null?a.time+(b.time-a.time)*t:(p>(lastStop.x+cycle)/2?stops[0].time:a.time);
      const year=time===null?"—":String(new Date(Math.round(time/day)*day).getUTCFullYear());
      if(year!==previousYear){previousYear=year;onYear(year);}
      let nearest=0,best=Infinity;
      const cardWidth=Math.min(350,width*.78);
      if(ctx){
        ctx.clearRect(0,0,width,65);
        for(let x=focus-wrap(pos,8)-Math.ceil(focus/8)*8;x<width;x+=8){
          const tick=Math.round((pos+x-focus)/8),dist=(x-focus)/125;
          const h=(tick%10===0?20:tick%5===0?13:6)*(1+.8*Math.exp(-dist*dist));
          ctx.fillStyle=tick%5===0?"#7697ba":"#b7ccdf";ctx.fillRect(Math.round(x),38-h,1,h);
        }
        ctx.fillStyle="#497baa";ctx.fillRect(focus,40,1,9);
      }
      stops.forEach((s,j)=>{
        let dx=wrap(s.x-p+focus+cardWidth,cycle)-cardWidth-focus;
        if(nextArchivePage)dx=s.x-pos;
        else if(stops.length===1)dx=0;
        const screen=dx+focus,vis=screen>=-cardWidth&&screen<=width;
        const alpha=dx<0?clamp(1+dx/(focus+cardWidth*.8),0,1):clamp(1-.42*dx/width,.48,1);
        const scale=reduced.matches?1:dx<0?clamp(1+dx/(cardWidth*5),.73,1):clamp(1-.58*dx/(width*.85),.45,1);
        for(const {button,offset,fit} of s.items){
          button.tabIndex=-1;button.style.visibility=vis?"visible":"hidden";
          if(!vis)continue;
          button.style.transform=`translate3d(${screen}px,${-offset*scale}px,0) scale(${scale*fit})`;button.style.opacity=String(alpha);
          button.style.zIndex=String(2000-Math.min(1999,Math.round(Math.abs(dx))));
        }
        if(!vis)return;
        if(Math.abs(dx)<best){best=Math.abs(dx);nearest=j;}
        if(ctx){
          const emphasis=Math.max(0,1-Math.abs(dx)/160);
          ctx.fillStyle="#52769e";ctx.fillRect(screen,9,1,29);
          ctx.fillStyle=emphasis>.5?"#375572":"#52769e";
          ctx.font=`${Math.round(400+300*emphasis)} ${10+6*emphasis}px system-ui`;
          ctx.fillText(s.label,screen+4,60);
        }
      });
      if(best!==Infinity)for(const {button} of stops[nearest].items)button.tabIndex=0;
    }
    function tick(now:number){
      const dt=clamp(now-last,1,48);last=now;
      pos+=(target-pos)*(1-Math.exp(-dt/92));
      if(Math.abs(pos-target)<.12)pos=target;
      paint();frame=pos===target?0:requestAnimationFrame(tick);
    }
    function wake(){
      if(reduced.matches){pos=target;paint();}
      else if(!frame){last=performance.now();frame=requestAnimationFrame(tick);}
    }
    function stop(){cancelAnimationFrame(frame);frame=0;target=pos;}
    function measure(){
      width=el.clientWidth;
      const area=el.getBoundingClientRect(),top=Math.min(area.top,toolbar.getBoundingClientRect().bottom+8);
      layer.style.setProperty("--clip-top",`${top-area.top}px`);
      const available=Math.max(1,area.bottom-parseFloat(getComputedStyle(groups[0][0]).bottom)-top);
      const active=stops.findLast(s=>s.x<=wrap(pos,cycle))?.items[0].button;
      stops=[];let extra=0;
      dates.forEach((date,i)=>{
        let room=available;
        groups[i].forEach((button,j)=>{
          const height=button.offsetHeight,fit=Math.min(1,available/Math.max(1,height));
          if(!j||height>room){
            if(j)extra+=Math.min(350,width*.78)+32;
            stops.push({x:date.x+extra,time:date.time,label:date.label,items:[]});room=available;
          }
          stops[stops.length-1].items.push({button,offset:room-height*fit,fit});room-=height*fit+10;
        });
      });
      // Bottom-align each column with its date tick.
      for(const {items} of stops){const shift=items[items.length-1].offset;for(const item of items)item.offset-=shift;}
      cycle=stops[stops.length-1].x+Math.max(640,width*.95);
      if(!active&&startAtEnd)pos=target=stops.at(-1)!.x;
      if(active)pos=target=stops.find(s=>s.items.some(item=>item.button===active))?.x??0;
      const ratio=Math.min(2,window.devicePixelRatio||1);
      canvas.width=Math.round(width*ratio);canvas.height=65*ratio;ctx?.setTransform(ratio,0,0,ratio,0,0);paint();
    }
    step.current=dir=>{
      if(nextArchivePage&&((dir<0&&target<=1)||(dir>0&&target>=stops.at(-1)!.x-1))){cross(dir);return;}
      if(stops.length<2)return;
      const p=wrap(target,cycle);
      const dest=dir>0?stops.find(s=>s.x>p+1)?.x??cycle:[...stops].reverse().find(s=>s.x<p-1)?.x??stops[stops.length-1].x-cycle;
      target+=dest-p;wake();
    };
    function wheel(e:WheelEvent){
      if(e.ctrlKey||(!nextArchivePage&&stops.length<2)||dialog.current?.open)return;
      e.preventDefault();target+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?width:1);wake();
    }
    function down(e:PointerEvent){
      if(!e.isPrimary||e.button!==0||(!nextArchivePage&&stops.length<2))return;
      stop();pointer=e.pointerId;base=pos;origin=prevX=e.clientX;prevTime=e.timeStamp;speed=0;suppressClick.current=false;
    }
    function move(e:PointerEvent){
      if(e.pointerId!==pointer)return;
      if(!suppressClick.current&&Math.abs(origin-e.clientX)<4)return;
      suppressClick.current=true;el.setPointerCapture(e.pointerId);el.dataset.dragging="true";
      speed=clamp((prevX-e.clientX)/Math.max(8,e.timeStamp-prevTime),-3,3);prevX=e.clientX;prevTime=e.timeStamp;
      pos=target=base+origin-e.clientX;paint();
    }
    function up(e:PointerEvent){
      if(e.pointerId!==pointer)return;pointer=null;delete el.dataset.dragging;
      if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
      if(e.type==="pointerup"&&suppressClick.current&&!reduced.matches&&e.timeStamp-prevTime<90){target+=speed*185;wake();}
    }
    measure();const ro=new ResizeObserver(measure);ro.observe(el);ro.observe(toolbar);for(const group of groups)for(const button of group)ro.observe(button);
    el.addEventListener("wheel",wheel,{passive:false});el.addEventListener("pointerdown",down);el.addEventListener("pointermove",move);
    window.addEventListener("pointerup",up);window.addEventListener("pointercancel",up);
    return ()=>{stop();ro.disconnect();el.removeEventListener("wheel",wheel);el.removeEventListener("pointerdown",down);el.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);window.removeEventListener("pointercancel",up);};
  },[dates,onYear,startAtEnd,nextArchivePage]);
  return <><div className="tr-stage" ref={stage} role="region" aria-label="Interactive event time ruler" tabIndex={0}
    onKeyDown={e=>{if(["ArrowLeft","ArrowRight"].includes(e.key)){e.preventDefault();step.current(e.key==="ArrowLeft"?-1:1);}}}>
    <div className="tr-cards">{dates.map(s=><div className="tr-stack" key={s.date} role="group" aria-label={s.label}>
      {s.events.map((r,i)=><button type="button" className="tr-card" key={r.id||i} aria-label={`Open event: ${r.project}, ${s.label}`}
        onClick={e=>{if(e.detail===0||!suppressClick.current)select(r);}}>
      <span className="tr-plate">
        <span className="tr-kicker"><span className="tr-dateline">{s.label}</span><span className="ms-category" data-category={r.category}>{r.category||"—"}</span></span>
        <strong className="tr-project">{r.project||"Unnamed project"}</strong>
        {([["Issue",r.issue],["Optimization Opportunity",r.solution]] as const).map(([label,value])=>
          <span className="tr-field" key={label}><small>{label}</small><span>{value||"—"}</span></span>)}
        <span className="tr-people">{([["TPM",r.tpm],["Owner",r.owner]] as const).map(([label,value])=>
          <span key={label}><small>{label}</small><span>{value||"—"}</span></span>)}</span>
      </span>
    </button>)}
    </div>)}</div>
    <canvas aria-hidden="true"/>
  </div>
  {selection!==null&&<dialog ref={dialog} className="tr-detail" aria-label="Event details" onClose={()=>select(null)}>
    <header><div><span className="ev-eyebrow">EVENT DETAILS</span><h2>{milestoneDate(selection.date)}</h2></div><button aria-label="Close event details" onClick={()=>dialog.current?.close()}><X/></button></header>
    <article><span className="ms-category" data-category={selection.category}>{selection.category}</span><h3>{selection.project}</h3><dl>{detailFields.filter(([k])=>selection[k]).map(([k,label])=><div key={k}><dt>{label}</dt><dd>{selection[k]}</dd></div>)}</dl></article>
  </dialog>}</>;
}
