"use client";
import {useLayoutEffect,useRef,type ReactNode,type RefObject} from "react";
import {dragPreview} from "./drag-preview";

export default function QuickAccessRope({managing,children,onUnpin,onPosition,positions}:{managing:boolean;children:ReactNode;onUnpin:(id:string,point?:{x:number;y:number})=>void;onPosition:(id:string,slot:number)=>void;positions:RefObject<Map<string,number>>}) {
  const rail=useRef<HTMLDivElement>(null), cord=useRef<SVGPathElement>(null);
  useLayoutEffect(()=>{
    const host=rail.current!, cards=Array.from(host.querySelectorAll("li"));
    const quiet=matchMedia("(prefers-reduced-motion: reduce)");
    const slots=positions.current;
    const n=64, heights=new Float64Array(n+1), speeds=new Float64Array(n+1);
    const angle=cards.map(()=>0), spin=cards.map(()=>0);
    let width=0, frame=0, last=0, blockedClick=-1, topCard=-1;
    let drag:{id:number;i:number;start:number;startY:number;home:number;moving:boolean}|null=null;
    let preview:ReturnType<typeof dragPreview>|null=null;
    const clamp=(v:number,a:number,b:number)=>Math.min(b,Math.max(a,v));
    const slot=(i:number)=>slots.get(cards[i].dataset.entryId!)??((i+1)/(cards.length+1));
    const x=(i:number)=>clamp(width*slot(i),cards[i].offsetWidth/2,width-cards[i].offsetWidth/2);
    function draw(dt:number,instant=false){
      if(width<1)return false;
      const span=width-16, clips=cards.map((_,i)=>(x(i)-8)/span);
      const self=Math.min(31,span*.038), load=Math.min(130,span*.19)/Math.sqrt(Math.max(1,clips.length));
      let moving=false, path="";
      for(let j=0;j<=n;j++){
        const t=j/n, target=4*self*t*(1-t)+load*clips.reduce((s,p,i)=>s+(preview&&drag?.i===i?0:Math.min(t,p)*(1-Math.max(t,p))),0);
        if(instant||quiet.matches){heights[j]=target;speeds[j]=0;}
        else{
          speeds[j]+=((target-heights[j])*175-speeds[j]*15)*dt;
          heights[j]+=speeds[j]*dt;
          moving ||= Math.abs(target-heights[j])>.04||Math.abs(speeds[j])>.1;
        }
        path+=(j?" L":"M")+(8+t*span).toFixed(2)+" "+(12+heights[j]).toFixed(2);
      }
      cord.current?.setAttribute("d",path);
      cards.forEach((card,i)=>{
        const u=clamp(clips[i]*n,0,n), j=Math.min(n-1,Math.floor(u));
        const y=heights[j]+(heights[j+1]-heights[j])*(u-j);
        if(quiet.matches){angle[i]=0;spin[i]=0;}
        else{spin[i]+=(-angle[i]*85-spin[i]*7)*dt;angle[i]+=spin[i]*dt;}
        moving ||= Math.abs(angle[i])>.04||Math.abs(spin[i])>.1;
        card.style.transform=`translate(${x(i)-card.offsetLeft-card.offsetWidth/2}px,${y}px) rotate(${angle[i]}deg)`;
        card.style.zIndex=i===topCard?"2":"";
      });
      return moving;
    }
    function tick(now:number){
      const dt=Math.min(1/40,Math.max(.001,(now-last)/1000));last=now;
      frame=draw(dt)?requestAnimationFrame(tick):0;
    }
    const wake=()=>{if(!frame){last=performance.now();frame=requestAnimationFrame(tick);}};
    const moveTo=(i:number,pos:number)=>{
      const prev=x(i), next=clamp(pos,cards[i].offsetWidth/2,width-cards[i].offsetWidth/2);
      slots.set(cards[i].dataset.entryId!,next/width);
      spin[i]=clamp(spin[i]+(next-prev)*.85,-85,85);
      draw(0);wake();
    };
    const cardIndex=(e:Event)=>e.target instanceof Element&&!e.target.closest("button")?cards.indexOf(e.target.closest("li")!):-1;
    const down=(e:PointerEvent)=>{
      if(!managing||!e.isPrimary||drag)return;
      blockedClick=-1;
      const i=cardIndex(e);if(i<0||e.button!==0)return;
      topCard=i;drag={id:e.pointerId,i,start:e.clientX,startY:e.clientY,home:x(i),moving:false};
    };
    const move=(e:PointerEvent)=>{
      if(!drag||e.pointerId!==drag.id)return;
      const dx=e.clientX-drag.start,dy=e.clientY-drag.startY;
      if(!drag.moving&&Math.hypot(dx,dy)<6)return;
      if(!drag.moving){cards[drag.i].setPointerCapture(e.pointerId);drag.moving=true;cards[drag.i].dataset.dragging="true";}
      const face=cards[drag.i].querySelector("a")!;
      if(dy>=34){
        if(!preview){const rect=face.getBoundingClientRect();preview=dragPreview(face,drag.start-rect.left,drag.startY-rect.top);face.style.opacity="0";wake();}
        preview.move(e.clientX,e.clientY);return;
      }
      if(preview){preview.remove();preview=null;face.style.opacity="";wake();}
      moveTo(drag.i,drag.home+dx);
    };
    const end=(e:PointerEvent)=>{
      if(!drag||e.pointerId!==drag.id)return;
      if(drag.moving){
        blockedClick=drag.i;delete cards[drag.i].dataset.dragging;
        if(cards[drag.i].hasPointerCapture(e.pointerId))cards[drag.i].releasePointerCapture(e.pointerId);
      }
      const remove=preview&&e.type==="pointerup"&&e.clientY-drag.startY>=34;
      const card=cards[drag.i];preview?.remove();preview=null;card.querySelector("a")!.style.opacity="";
      if(!remove&&drag.moving&&e.type==="pointerup")onPosition(card.dataset.entryId!,slot(drag.i));
      drag=null;wake();
      if(remove)onUnpin(card.dataset.entryId!,{x:e.clientX,y:e.clientY});
    };
    const click=(e:MouseEvent)=>{if(e.detail&&blockedClick!==-1){e.preventDefault();e.stopPropagation();}blockedClick=-1;};
    const key=(e:KeyboardEvent)=>{
      if(!managing)return;
      const i=cardIndex(e);if(i<0)return;
      if(e.altKey&&e.key==="ArrowDown"){e.preventDefault();onUnpin(cards[i].dataset.entryId!);return;}
      if(!(e.key==="ArrowLeft"||e.key==="ArrowRight"))return;
      e.preventDefault();topCard=i;moveTo(i,x(i)+(e.key==="ArrowLeft"?-24:24));
      onPosition(cards[i].dataset.entryId!,slot(i));
    };
    const nativeDrag=(e:DragEvent)=>e.preventDefault();
    const resize=()=>{
      width=host.clientWidth;
      host.style.setProperty("--cord-clearance",Math.ceil(26+Math.min(31,width*.038)+Math.min(130,width*.19)*Math.sqrt(cards.length)/4)+"px");
      draw(0,true);
    };
    resize();const ro=new ResizeObserver(resize);ro.observe(host);
    host.addEventListener("pointerdown",down);window.addEventListener("pointermove",move);
    window.addEventListener("pointerup",end);window.addEventListener("pointercancel",end);
    host.addEventListener("click",click,true);host.addEventListener("keydown",key);host.addEventListener("dragstart",nativeDrag);
    return ()=>{preview?.remove();if(drag)cards[drag.i].querySelector("a")!.style.opacity="";ro.disconnect();cancelAnimationFrame(frame);host.removeEventListener("pointerdown",down);
      window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",end);window.removeEventListener("pointercancel",end);
      host.removeEventListener("click",click,true);host.removeEventListener("keydown",key);host.removeEventListener("dragstart",nativeDrag);};
  },[children,onUnpin,onPosition,positions,managing]);
  return <div className="tpm-rope-scroll"><div ref={rail} className="tpm-rope-rail">
    <svg className="tpm-cord" aria-hidden="true" focusable="false">
      <defs>
        <path id="tpm-cord-line" ref={cord}/>
        <pattern id="tpm-twist" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(32)">
          <rect width="8" height="8" fill="#e4b64e"/><path d="M1 0v8" stroke="#f8d777" strokeWidth="2.3"/><path d="M5 0v8" stroke="#bb8836" strokeWidth="1.3"/>
        </pattern>
      </defs>
      <g fill="none" strokeLinecap="round">
        <use href="#tpm-cord-line" transform="translate(0 3)" stroke="#72532e" opacity=".09" strokeWidth="7"/>
        <use href="#tpm-cord-line" transform="translate(0 1.2)" stroke="#825d2f" opacity=".29" strokeWidth="6"/>
        <use href="#tpm-cord-line" stroke="#b38841" strokeWidth="5.8"/>
        <use href="#tpm-cord-line" stroke="url(#tpm-twist)" strokeWidth="4.8"/>
        <use href="#tpm-cord-line" transform="translate(0 -1.3)" stroke="#fff3b4" opacity=".52" strokeWidth="1"/>
        <use href="#tpm-cord-line" transform="translate(0 .9)" stroke="#9f7138" opacity=".36" strokeDasharray="2 5" strokeWidth=".8"/>
      </g>
      <g fill="#b69865" stroke="#8c724e"><circle cx="8" cy="12" r="4.6"/><circle cx="100%" cy="12" r="4.6" transform="translate(-8)"/></g>
      <g fill="#f9ebce"><circle cx="7" cy="10.5" r="1.1"/><circle cx="100%" cy="10.5" r="1.1" transform="translate(-9)"/></g>
    </svg>
    <ul className="tpm-rope" aria-label="Pinned work entries">{children}</ul>
  </div></div>;
}
