"use client";
import {useId,useLayoutEffect, useRef, useState,type RefObject} from "react";
import ApplePopover from "@/components/ApplePopover";
import Matter from "matter-js";
import {ArrowDown, ArrowCounterClockwise} from "@phosphor-icons/react";
import {defaultTpmEntry,type TpmLink,type WorkPoint} from "@/lib/tpm-workspace";
import {dragPreview} from "./drag-preview";

// Gravity Gallery, adapted from the supplied Originkit example.
export function cover(id:string,url?:string) {
  url=defaultTpmEntry(id)?.url??url;
  if(url==="/function/tpm/odm-reviews")return "/tpm-workspace/odm-reviews.webp";
  if(url==="/function/tpm/project-resource")return "/tpm-workspace/project-resource.webp";
  if(url==="/project-milestones")return "/tpm-workspace/key-project-events.webp";
  if(url==="/weekly-report")return "/tpm-workspace/weekly-report.webp";
  if(url==="/new-requirement")return "/tpm-workspace/new-requirement.webp";
  const n=Array.from(id).reduce((a,c)=>(Math.imul(a,31)+c.charCodeAt(0))>>>0,0);
  return `/tpm-workspace/gravity/${n%14+1}.webp`;
}
const {Engine, Bodies, Body, Composite, Constraint, Sleeping} = Matter;
const step = 1000 / 60;
const freeSpinLimit = 2*Math.PI/60; // One turn per second without rolling momentum.
const preferredPitch = 124;

export default function GravityGallery({savedDrop,managing,rank,homes,onPlace,takeLanding,links,busy,onPin,captureDropRef,onDropping}:{savedDrop?:Record<string,WorkPoint>;managing:boolean;rank:string[];homes:RefObject<Map<string,WorkPoint>>;onPlace:(id:string,p:WorkPoint)=>void;takeLanding:()=>{id:string;point:WorkPoint;settled:(p:WorkPoint)=>void}|null;links:TpmLink[];busy:boolean;onPin:(id:string,slot?:number)=>void;captureDropRef:RefObject<(()=>Record<string,WorkPoint>|undefined)|null>;onDropping:(dropping:boolean)=>void}) {
  const stage = useRef<HTMLDivElement>(null);
  const tipAnchor=useRef<HTMLElement|null>(null),tipId=useId();
  const [tip,setTip]=useState<TpmLink|null>(null);
  const iconOnly=!managing&&!!savedDrop;
  const leaveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useLayoutEffect(()=>()=>clearTimeout(leaveTimer.current),[]);
  function showTip(link:TpmLink,anchor:HTMLAnchorElement){
    if(!iconOnly)return;
    clearTimeout(leaveTimer.current);tipAnchor.current=anchor.querySelector("i");setTip(link);
  }
  function leaveTip(){clearTimeout(leaveTimer.current);leaveTimer.current=setTimeout(()=>setTip(null),120);}
  const toggle = useRef<(() => void) | null>(null);
  const [fixed, setFixed] = useState(!savedDrop);
  const locked=useRef(!savedDrop), frozen=useRef(!!savedDrop), skipClick=useRef(false);
  const positions=useRef(new Map<string,{x:number;y:number;angle:number}>());
  const priority=new Map(rank.map((id,i)=>[id,i]));
  const ordered=[...links].sort((a,b)=>(priority.get(a.id)??Infinity)-(priority.get(b.id)??Infinity));
  const placeAction=useRef(onPlace);
  useLayoutEffect(()=>{placeAction.current=onPlace;},[onPlace]);
  const pinAction=useRef(onPin);
  useLayoutEffect(()=>{pinAction.current=onPin;},[onPin]);
  const membership=JSON.stringify([ordered.map(l=>l.id),rank]);
  useLayoutEffect(() => {
    const el = stage.current!;
    const rail=el.closest(".tpm-catalog")?.querySelector<HTMLElement>(".tpm-rope-rail");
    const line=rail?.querySelector<SVGPathElement>("#tpm-cord-line");
    let preview:ReturnType<typeof dragPreview>|null=null;
    let activeTile:HTMLElement|null=null;
    function ropeSlot(cx:number,cy:number){
      if(!line||!rail)return;
      const box=rail.getBoundingClientRect(),clip=rail.parentElement!.getBoundingClientRect();
      if(cx<Math.max(clip.left,box.left+4)||cx>Math.min(clip.right,box.right-4))return;
      const t=Math.max(0,Math.min(1,(cx-box.left-8)/(box.width-16)));
      if(Math.abs(cy-box.top-line.getPointAtLength(t*line.getTotalLength()).y)<=28)return (cx-box.left)/box.width;
    }
    const tiles = Array.from(el.children) as HTMLElement[];
    const icons=tiles.map(tile=>tile.querySelector<HTMLElement>(".tpm-hanging-icon")!);
    const radii=icons.map(icon=>icon.offsetWidth/2);
    const engine = Engine.create({enableSleeping:true});
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let pinned = locked.current, width = 0, height = 0;
    let balls:Matter.Body[] = [], walls:Matter.Body[] = [];
    let frame = 0, previous = 0, remainder = 0;
    let drag:Matter.Constraint | null = null, pointer:number | null = null;
    let grabOffset={x:0,y:0};
    let cols=1,rowHeight=1,rows=1,firstCenter=0,columnPitch=0;
    const slots:number[]=[];
    let sorting:{i:number;offsetX:number;offsetY:number}|null=null;
    function bounded(i:number,x:number,y:number){
      const rx=Math.min(width/2,radii[i]),ry=Math.min(height/2,radii[i]);
      return {x:Math.max(rx,Math.min(width-rx,x)),y:Math.max(ry,Math.min(height-ry,y))};
    }
    function cell(i:number,slot:number){
      return {x:firstCenter+(slot%cols)*columnPitch,y:radii[i]+3+Math.floor(slot/cols)*rowHeight};
    }
    function nearest(i:number,x:number,y:number,used:Set<number>,preferRow=false){
      let best=-1,distance=Infinity,bestRowDistance=Infinity;
      const targetRow=Math.round((y-radii[i]-3)/rowHeight);
      for(let s=0;s<cols*rows;s++){
        if(used.has(s))continue;
        const p=cell(i,s),d=(p.x-x)**2+(p.y-y)**2;
        const rowDistance=preferRow?Math.abs(Math.floor(s/cols)-targetRow):0;
        if(rowDistance<bestRowDistance||(rowDistance===bestRowDistance&&d<distance)){
          best=s;distance=d;bestRowDistance=rowDistance;
        }
      }
      return best;
    }
    function place(i:number,x:number,y:number,settled?:(p:WorkPoint)=>void){
      slots[i]=nearest(i,x,y,new Set(slots.filter((_,j)=>j!==i)));
      const p=cell(i,slots[i]), id=tiles[i].dataset.id!, point={x:p.x/width,y:p.y/height};
      homes.current.set(id,point);Body.setPosition(balls[i],p);Body.setVelocity(balls[i],{x:0,y:0});
      draw();if(settled)settled(point);else placeAction.current(id,point);
    }

    function draw() {
      balls.forEach(({position,angle}, i) => {
        tiles[i].style.transform = `translate3d(${position.x}px,${position.y}px,0) translate(-50%,-${radii[i]}px)`;
        icons[i].style.transform = `rotate(${angle}rad)`;
        tiles[i].style.visibility = "visible";
      });
    }
    function tick(now:number) {
      frame = 0;
      remainder += previous ? Math.min(now-previous, 50) : step;
      previous = now;
      while (remainder >= step) {
        Engine.update(engine,step);
        for(const ball of balls){
          if(ball.isSleeping)continue;
          const spin=Body.getAngularVelocity(ball);
          // Rolling speed is v/r. Do not brake a fast horizontal throw just to cap idle spin.
          const limit=Math.max(freeSpinLimit,Math.min(.45,Math.abs(ball.velocity.x)/(ball.circleRadius??29)));
          Body.setAngularVelocity(ball,Math.max(-limit,Math.min(limit,spin*.996)));
        }
        remainder-=step;
      }
      draw();
      if (drag || balls.some(b=>!b.isSleeping)) frame = requestAnimationFrame(tick);
      else previous = 0;
    }
    function start() {
      if (!pinned && !frozen.current && !document.hidden && !frame) { previous = 0; remainder = 0; frame = requestAnimationFrame(tick); }
    }
    function stop() { cancelAnimationFrame(frame); frame = 0; }
    function release() {
      preview?.remove();preview=null;if(activeTile)activeTile.style.opacity="";activeTile=null;rail?.removeAttribute("data-drop-ready");
      if(sorting){tiles[sorting.i].style.zIndex="";sorting=null;if(pinned)arrange();}
      if (drag) Composite.remove(engine.world,drag);
      const id=pointer; pointer=null; drag=null;
      if (id!==null) tiles.find(t=>t.hasPointerCapture(id))?.releasePointerCapture(id);
    }
    function assignSlots(landingId?:string) {
      const used=new Set<number>();
      // Keep untouched entries in their original cells, then fit saved positions to the current screen.
      tiles.forEach((tile,i)=>{
        const id=tile.dataset.id!;
        if(id!==landingId&&!homes.current.has(id)){slots[i]=i;used.add(slots[i]);}
      });
      tiles.forEach((tile,i)=>{
        const home=homes.current.get(tile.dataset.id!);
        if(home&&tile.dataset.id!==landingId){slots[i]=nearest(i,home.x*width,home.y*height,used,true);used.add(slots[i]);}
      });
      // Anchor the group to the heading even when a narrow-screen home maps several columns in.
      const assigned=tiles.flatMap((tile,i)=>tile.dataset.id===landingId?[]:[slots[i]]);
      if(assigned.length){
        const firstColumn=Math.min(...assigned.map(slot=>slot%cols));
        tiles.forEach((tile,i)=>{if(tile.dataset.id!==landingId)slots[i]-=firstColumn;});
      }
    }
    function arrange(landingId?:string) {
      assignSlots(landingId);
      tiles.forEach((tile,i) => {
        if(tile.dataset.id===landingId)return;
        if(sorting?.i===i&&skipClick.current)return;
        const b=balls[i];
        Body.setPosition(b,cell(i,slots[i]));
        Body.setVelocity(b,{x:0,y:0});
        Body.setAngle(b,0);Body.setAngularVelocity(b,0);
        Sleeping.set(b,false);
      });
      draw();
    }
    function resize() {
      const w=el.clientWidth;
      const tileWidth=tiles[0]?.offsetWidth??100;
      firstCenter=tileWidth/2+2;
      const span=Math.max(0,w-2*firstCenter);
      const gaps=Math.min(Math.round(span/preferredPitch),Math.floor(span/(tileWidth+8)));
      cols=gaps+1;
      columnPitch=gaps?span/gaps:0;
      rowHeight=Math.max(0,...tiles.map(tile=>tile.offsetHeight))+16;
      el.style.minHeight=`max(260px,35svh,${Math.ceil(tiles.length/cols)*rowHeight}px)`;
      const h=el.clientHeight;
      rows=Math.max(1,Math.floor((h+11)/rowHeight)); // Last row only needs the tile plus its edge insets.
      if (!w || !h || (w===width && h===height)) return;
      release();
      const oldW=width,oldH=height;
      width=w; height=h;
      Composite.remove(engine.world,walls);
      const wall=(x:number,y:number,w:number,h:number)=>Bodies.rectangle(x,y,w,h,{isStatic:true});
      walls=[wall(w/2,h+50,w+200,100),wall(w/2,-50,w+200,100),wall(-50,h/2,100,h),wall(w+50,h/2,100,h)];
      Composite.add(engine.world,walls);
      if (!balls.length) {
        balls=radii.map(radius=>Bodies.circle(0,0,radius,{friction:.24,frictionAir:0,restitution:.28},48));
        const drop=takeLanding();
        Composite.add(engine.world,balls); arrange(drop?.id);
        balls.forEach((b,i)=>{
          const id=tiles[i].dataset.id!,pos=positions.current.get(id)??savedDrop?.[id];
          if(!pinned && pos){Body.setPosition(b,bounded(i,pos.x*w,pos.y*h));Body.setAngle(b,"angle" in pos?Number(pos.angle):0);}
        });
        const i=drop?tiles.findIndex(t=>t.dataset.id===drop.id):-1;
        if(drop&&i>=0){const rect=el.getBoundingClientRect();place(i,drop.point.x-rect.left,drop.point.y-rect.top,drop.settled);}
        draw();
      } else {
        balls.forEach((b,i)=>{
          Body.setPosition(b,bounded(i,b.position.x*w/oldW,b.position.y*h/oldH));
          Sleeping.set(b,false);
        });
        if(pinned) arrange(); else {
          assignSlots();
          draw();
        }
      }
      start();
    }
    function pin(value:boolean) {
      frozen.current=false;
      release(); stop(); pinned=value; locked.current=value; setFixed(value);onDropping(!value);
      if (value) arrange(); else start();
    }
    let origin={x:0,y:0,offsetX:0,offsetY:0};
    const trail:{x:number;y:number;t:number}[]=[];
    function sample(e:PointerEvent){
      trail.push({x:e.clientX,y:e.clientY,t:e.timeStamp});
      while(trail.length>1&&trail[0].t<e.timeStamp-85)trail.shift();
    }
    function down(e:PointerEvent) {
      if ((!managing&&(!savedDrop||pinned)) || busy || pointer!==null || e.button!==0 || !(e.target instanceof HTMLElement)) return;
      skipClick.current=false;
      const tile=e.target.closest<HTMLAnchorElement>(".tpm-orb");
      if (!tile) return;
      const rect=tile.getBoundingClientRect();
      origin={x:e.clientX,y:e.clientY,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top};
      activeTile=tile;
      const body=balls[tiles.indexOf(tile)]; if (!body) return;
      const box=el.getBoundingClientRect(), point={x:e.clientX-box.left,y:e.clientY-box.top};
      if(pinned){
        sorting={i:tiles.indexOf(tile),offsetX:body.position.x-point.x,offsetY:body.position.y-point.y};
        pointer=e.pointerId;tile.setPointerCapture(pointer);return;
      }
      trail.length=0;sample(e);
      // Keep the grab offset visually, but pull the centre so the pointer cannot wind up the disc.
      grabOffset={x:body.position.x-point.x,y:body.position.y-point.y};
      pointer=e.pointerId; tile.setPointerCapture(pointer);
    }
    function move(e:PointerEvent) {
      if(pointer!==e.pointerId||!activeTile)return;
      if(Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>=7)skipClick.current=true;
      if(skipClick.current&&managing){
        const outside=pinned||e.clientY<el.getBoundingClientRect().top;
        if(outside){
          if(!preview){preview=dragPreview(activeTile,origin.offsetX,origin.offsetY);activeTile.style.opacity="0";}
          preview.move(e.clientX,e.clientY);
        }else if(preview){preview.remove();preview=null;activeTile.style.opacity="";}
        rail?.toggleAttribute("data-drop-ready",ropeSlot(e.clientX,e.clientY)!==undefined);
      }
      if(pointer===e.pointerId&&sorting){
        if(!skipClick.current&&Math.hypot(e.clientX-origin.x,e.clientY-origin.y)<7)return;
        skipClick.current=true;
        const {i,offsetX,offsetY}=sorting,box=el.getBoundingClientRect();
        const x=e.clientX-box.left+offsetX,y=e.clientY-box.top+offsetY;
        tiles[i].style.zIndex="1";Body.setPosition(balls[i],{x,y});draw();return;
      }
      if (!skipClick.current) return;
      if(!drag){
        const body=balls[tiles.indexOf(activeTile)];
        frozen.current=false;setTip(null);
        if(managing)placeAction.current(activeTile.dataset.id!,body.position);
        drag=Constraint.create({pointA:{...body.position},bodyB:body,length:0,stiffness:.28,damping:.12});
        Composite.add(engine.world,drag);Sleeping.set(body,false);start();
      }
      sample(e);
      if(Math.hypot(e.clientX-origin.x,e.clientY-origin.y)>6)skipClick.current=true;
      const box=el.getBoundingClientRect();
      drag.pointA=bounded(tiles.indexOf(activeTile),e.clientX-box.left+grabOffset.x,e.clientY-box.top+grabOffset.y);
    }
    const up=(e:PointerEvent)=>{
      if(pointer!==e.pointerId)return;
      const slot=managing&&e.type==="pointerup"&&skipClick.current?ropeSlot(e.clientX,e.clientY):undefined;
      if(activeTile&&slot!==undefined){const id=activeTile.dataset.id!;release();pinAction.current(id,slot);return;}
      if(drag?.bodyB&&e.type==="pointerup"&&skipClick.current){
        sample(e);
        const first=trail[0],dt=Math.max(step,e.timeStamp-first.t);
        const dx=e.clientX-first.x,dy=e.clientY-first.y;
        // Matter velocities are pixels per simulation step. Limit travel to less
        // than a radius per step so a fast flick still collides with other discs.
        const scale=Math.min(step/dt,(drag.bodyB.circleRadius??29)*.85/(Math.hypot(dx,dy)||1));
        Sleeping.set(drag.bodyB,false);Body.setVelocity(drag.bodyB,{x:dx*scale,y:dy*scale});start();
      }else if(sorting&&activeTile&&e.type==="pointerup"&&skipClick.current){
        const i=tiles.indexOf(activeTile),box=el.getBoundingClientRect();
        place(i,e.clientX-box.left-origin.offsetX+activeTile.offsetWidth/2,e.clientY-box.top-origin.offsetY+radii[i]);
      }
      release();
    };
    const preference=()=>{if(motion.matches)pin(true);};
    const visibility=()=>{if(document.hidden){release();stop();}else start();};
    toggle.current=()=>pin(!pinned);
    captureDropRef.current=()=>{
      if(pinned||!width||!height)return;
      stop();frozen.current=true;
      return Object.fromEntries(balls.map((b,i)=>{
        const p=bounded(i,b.position.x,b.position.y);
        return [tiles[i].dataset.id!,{x:p.x/width,y:p.y/height}];
      }));
    };
    resize();
    const observer=new ResizeObserver(resize); observer.observe(el);
    el.addEventListener("pointerdown",down); el.addEventListener("pointermove",move);
    el.addEventListener("pointerup",up); el.addEventListener("pointercancel",up); el.addEventListener("lostpointercapture",up);
    document.addEventListener("visibilitychange",visibility); motion.addEventListener("change",preference);
    return ()=>{
      positions.current=new Map(balls.map((b,i)=>[tiles[i].dataset.id!,{x:b.position.x/width,y:b.position.y/height,angle:b.angle}]));
      captureDropRef.current=null;toggle.current=null; observer.disconnect(); stop(); release();
      el.removeEventListener("pointerdown",down); el.removeEventListener("pointermove",move);
      el.removeEventListener("pointerup",up); el.removeEventListener("pointercancel",up); el.removeEventListener("lostpointercapture",up);
      document.removeEventListener("visibilitychange",visibility); motion.removeEventListener("change",preference);
      Composite.clear(engine.world,false); Engine.clear(engine);
    };
  },[membership,rank,homes,takeLanding,managing,busy,captureDropRef,onDropping,savedDrop]);
  return <section className="tpm-gallery" aria-label="Gravity gallery" data-fixed={fixed}>
    <header><div><h2>Work Entries</h2><span className="tpm-gallery-label">{links.length?(managing?"Drag to the nearest open spot · Drag onto cord to pin":"Select an entry to open"):"All entries are in Quick Access"}</span></div>
      {managing&&<button type="button" disabled={busy||(!links.length&&fixed)} className="button tpm-drop-toggle" onClick={()=>toggle.current?.()}>{fixed?<ArrowDown/>:<ArrowCounterClockwise/>}{fixed?"Drop":"Return"}</button>}</header>
    <div ref={stage} className="tpm-gallery-stage">
      {ordered.map(l=><a href={l.url} target="_blank" rel="noopener noreferrer" draggable={false} key={l.id} data-id={l.id} className="tpm-orb" aria-keyshortcuts={managing?"Alt+ArrowUp":undefined}
        aria-label={l.name} aria-describedby={iconOnly&&tip?.id===l.id?tipId:undefined}
        onPointerEnter={e=>{if(e.pointerType!=="touch")showTip(l,e.currentTarget);}} onPointerLeave={iconOnly?leaveTip:undefined}
        onFocus={e=>showTip(l,e.currentTarget)} onBlur={iconOnly?leaveTip:undefined}
        onClick={e=>{if(managing||(e.detail&&skipClick.current))e.preventDefault();skipClick.current=false;}}
        onKeyDown={e=>{if(managing&&!busy&&e.altKey&&e.key==="ArrowUp"){e.preventDefault();onPin(l.id);}}}
      ><i className="tpm-hanging-icon" aria-hidden="true" style={{backgroundImage:`url(${l.icon || cover(l.id,l.url)})`}}/><span>{l.name}</span></a>)}
    </div>
    {iconOnly&&tip&&<ApplePopover key={tip.id} open aboveCenter anchorRef={tipAnchor} onClose={()=>setTip(null)} role="tooltip" id={tipId} ariaLabel={tip.name} width={Math.min(240,Math.max(82,tip.name.length*8+28))} estimatedHeight={52} className="apple-tooltip text-center">
      <div className="apple-tooltip-content" onPointerEnter={()=>clearTimeout(leaveTimer.current)} onPointerLeave={leaveTip}>{tip.name}</div>
    </ApplePopover>}
  </section>;
}
