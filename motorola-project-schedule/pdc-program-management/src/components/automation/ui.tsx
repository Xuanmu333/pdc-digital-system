'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {iconPaths,coverURL,type Tool} from './model';
export function Icon({name}:{name:string}){return <span data-icon={name}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{__html:iconPaths[name]||iconPaths.layers}}/></span>}
export function Cover({tool,index=0,priority=false}:{tool:Tool;index?:number;priority?:boolean}){
 return <div className="tool-cover"><div className={`tool-art art-${index%6}`} aria-hidden="true"><div className="art-orbit"/><div className="art-panel"><div className="art-panel-top"><i/><i/><i/></div><div className="art-lines"><i/><i/><i/></div><div className="art-chart"><i/><i/><i/><i/><i/></div></div><div className="art-emblem"><Icon name={['integration','document','approval','report','alert','release'][index%6]}/></div><span className="art-label">{tool.category.toUpperCase()}</span><span className="art-satellite"><Icon name="check"/></span></div>{tool.cover&&/* User-uploaded and external images need authenticated and arbitrary hosts. */<img key={tool.cover} src={coverURL(tool.cover)} alt={`${tool.name} cover`} loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"auto"} decoding="async" referrerPolicy="no-referrer" onError={event=>{event.currentTarget.style.display='none'}}/>}</div>
}
export function Modal({title,className='',onClose,busy=false,children}:{title:string;className?:string;onClose:()=>void;busy?:boolean;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current!,focus=document.activeElement as HTMLElement|null;const overflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.showModal();return()=>{dialog.close();document.body.style.overflow=overflow;focus?.focus({preventScroll:true})}},[]);
 return <dialog ref={ref} className={className} aria-label={title} aria-modal="true" onCancel={event=>{event.preventDefault();if(!busy)onClose()}}>{children}</dialog>
}
export function WeightTitle({lines=['Good work.','Great automation.']}:{lines?:readonly string[]} = {}){
 const ref=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  const title=ref.current!,letters=[...title.querySelectorAll<HTMLElement>('.weight-letter')],factors=letters.map(()=>0),motion=matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  let pointer:{x:number;y:number}|null=null,frame=0,last=0;
  const tick=(now:number)=>{frame=0;const ease=1-Math.exp(-Math.min(.1,(now-(last||now-16))/1000)/.3);last=now;const targets=letters.map(letter=>{if(!pointer||!motion.matches||document.hidden)return 0;const r=letter.getBoundingClientRect();return Math.max(0,1-Math.hypot(pointer.x-r.left-r.width/2,pointer.y-r.top-r.height/2)/200)});let settling=false;letters.forEach((letter,i)=>{const delta=targets[i]-factors[i];factors[i]=Math.abs(delta)<.001?targets[i]:factors[i]+delta*ease;settling||=Math.abs(delta)>=.001;letter.style.fontVariationSettings=`'wght' ${Math.round(400+factors[i]*500)}`});if(settling)frame=requestAnimationFrame(tick);else last=0};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(tick)};
  const reset=()=>{pointer=null;schedule()};
  const move=(event:PointerEvent)=>{if(!motion.matches||event.pointerType==='touch')return;const r=title.getBoundingClientRect();pointer=event.clientX<r.left-200||event.clientX>r.right+200||event.clientY<r.top-200||event.clientY>r.bottom+200?null:{x:event.clientX,y:event.clientY};schedule()};
  window.addEventListener('pointermove',move,{passive:true});window.addEventListener('scroll',reset,{passive:true});window.addEventListener('blur',reset);motion.addEventListener('change',reset);
  return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',move);window.removeEventListener('scroll',reset);window.removeEventListener('blur',reset);motion.removeEventListener('change',reset)};
 },[]);
 return <h1 ref={ref} aria-label={lines.join(" ")}>{lines.map((line,row)=><span className="weight-line" aria-hidden="true" key={line}>{line.split(" ").map((word,w,words)=><span key={w}>{w>0?" ":""}<span className="inline-block">{[...word].map((char,i)=><span className={`weight-letter${row===1&&w===words.length-1&&i===word.length-1?' title-accent':''}`} key={i}>{char}</span>)}</span></span>)}</span>)}</h1>
}
