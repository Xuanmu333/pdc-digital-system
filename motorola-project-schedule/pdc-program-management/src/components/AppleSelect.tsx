"use client";

import { useClassificationOrder } from "@/lib/use-classification-order";

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import ApplePopover from "@/components/ApplePopover";

export type AppleSelectOption = { value: string; label: string; icon?: ReactNode; labelStyle?: CSSProperties };

const wheelRow = 40;
function WheelRows({ options, initial, id, selectedValue, onPreview, onChoose }: {
  options: AppleSelectOption[]; initial: number; id: string; selectedValue: string;
  onPreview: (index:number)=>void; onChoose: (index:number)=>void;
}) {
  const viewport=useRef<HTMLDivElement>(null), first=useRef(initial);
  const drag=useRef<{id:number;y:number;top:number}|null>(null), dragged=useRef(false);
  const [position,setPosition]=useState(initial);
  useLayoutEffect(()=>{
    const el=viewport.current;
    if(!el)return;
    el.scrollTop=first.current*wheelRow;
    let last=-Infinity, direction=0, distance=0, stepped=false;
    function wheel(e:WheelEvent) {
      if(e.ctrlKey || !e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY))return;
      e.preventDefault();
      if(drag.current)return;
      const sign=Math.sign(e.deltaY);
      // A trackpad flick can send a tail of wheel events long after release.
      if(sign!==direction || e.timeStamp-last>100){distance=0;stepped=false;}
      direction=sign;last=e.timeStamp;
      distance+=Math.abs(e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?wheelRow:1);
      if(stepped || distance<6)return;
      stepped=true;
      el!.scrollTop=(Math.round(el!.scrollTop/wheelRow)+sign)*wheelRow;
    }
    el.addEventListener("wheel",wheel,{passive:false});
    return ()=>el.removeEventListener("wheel",wheel);
  },[]);
  function finishDrag(id:number) {
    if(drag.current?.id!==id)return;
    drag.current=null;
    const el=viewport.current;
    if(!el || !dragged.current)return;
    const nearest=Math.round(el.scrollTop/wheelRow)*wheelRow;
    delete el.dataset.dragging;
    el.scrollTop=nearest;
  }
  return <>
    <svg className="apple-wheel-scale" viewBox="0 0 68 200" aria-hidden="true">
      {Array.from({length:19},(_,i)=><path key={i} d={i%3===0?"M 31 100 h 6":"M 33 100 h 3"} transform={`rotate(${(i-9)*2.9} 252 100)`} stroke="currentColor"/>)}
    </svg>
    <span className="apple-wheel-index" aria-hidden="true"/>
    <div className="apple-wheel-scroll" ref={viewport}
      onPointerDown={e=>{
        dragged.current=false;
        if(e.pointerType!=="mouse" || e.button!==0)return;
        e.preventDefault();
        drag.current={id:e.pointerId,y:e.clientY,top:e.currentTarget.scrollTop};
        // Capture on the original option so a stationary press is still a click.
        (e.target as Element).setPointerCapture(e.pointerId);
      }}
      onPointerMove={e=>{
        const start=drag.current;
        if(!start || start.id!==e.pointerId)return;
        const delta=start.y-e.clientY;
        if(!dragged.current && Math.abs(delta)<5)return;
        dragged.current=true;
        e.currentTarget.dataset.dragging="true";
        e.currentTarget.scrollTop=start.top+delta;
      }}
      onPointerUp={e=>finishDrag(e.pointerId)} onPointerCancel={e=>finishDrag(e.pointerId)}
      onLostPointerCapture={e=>finishDrag(e.pointerId)}
      onClickCapture={e=>{if(dragged.current && e.detail>0){e.stopPropagation();dragged.current=false;}}}
      onScroll={e=>{
      const p=Math.max(0,Math.min(options.length-1,e.currentTarget.scrollTop/wheelRow));
      setPosition(p);onPreview(Math.round(p));
    }}>
      {options.map((o,i)=>{
        const distance=Math.min(2.5,Math.abs(i-position));
        return <button type="button" role="option" key={o.value} id={id+"-"+i} tabIndex={-1}
          aria-selected={o.value===selectedValue} data-center={i===Math.round(position)}
          onClick={()=>onChoose(i)} onMouseDown={e=>e.preventDefault()}>
          <span style={{...o.labelStyle,transform:`translateX(${distance*distance*3.5}px)`,opacity:1-distance*.25}}>{o.icon}{o.label}</span>
        </button>;
      })}
    </div>
  </>;
}

export default function AppleSelect({ value, defaultValue = "", options: sourceOptions, classificationKind, onChange, onOpen, ariaLabel, className = "h-10", wrapOptions = false, disabled = false, name, wheel = false }: {
  value?: string; defaultValue?: string; options: AppleSelectOption[]; onChange?: (value: string) => void;
  ariaLabel: string; className?: string; wrapOptions?: boolean; disabled?: boolean; name?: string;
  onOpen?: () => void; wheel?: boolean;
  classificationKind?: "team"|"family";
}) {
  const options=useClassificationOrder(sourceOptions,classificationKind);
  const [internal, setInternal] = useState(defaultValue);
  const selectedValue = value ?? internal;
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null), listboxId = useId(), search = useRef({ value: "", time: 0 });
  const selected = options.find(option => option.value === selectedValue) ?? options[0];
  const closing=useRef<Animation|null>(null);
  function close() {
    const panel=wheel && document.getElementById(listboxId);
    if(!panel || matchMedia("(prefers-reduced-motion: reduce)").matches) {setOpen(false);return;}
    if(closing.current)return;
    const shrink=panel.animate([{clipPath:"inset(0 round 16px)"},{clipPath:"inset(40% 14% round 12px)",opacity:.65}],{duration:140,easing:"ease-in",fill:"forwards"});
    closing.current=shrink;
    shrink.onfinish=()=>{closing.current=null;setOpen(false);};
  }
  function choose(index: number) {
    const option = options[index]; if (!option) return;
    if (value === undefined) setInternal(option.value);
    onChange?.(option.value); close(); trigger.current?.focus();
  }
  function reveal(index = Math.max(0, options.findIndex(option => option.value === selectedValue))) { if (!open) onOpen?.(); setOpen(true); focusOption(index); }
  function focusOption(index: number) {
    setActive(index); requestAnimationFrame(() => {
      const option=document.getElementById(`${listboxId}-${index}`);
      if(wheel && option?.parentElement) option.parentElement.scrollTop=index*wheelRow;
      else option?.scrollIntoView({ block: "nearest" });
    });
  }
  return <div className="apple-select min-w-0">
    {name && <input type="hidden" name={name} value={selectedValue} disabled={disabled} />}
    <button ref={trigger} type="button" role="combobox" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={listboxId} aria-activedescendant={open && options[active] ? `${listboxId}-${active}` : undefined} disabled={disabled} className={`apple-control ${className}`} onClick={() => open ? close() : reveal()} onKeyDown={event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); if (!open) reveal(); else focusOption(Math.max(0, Math.min(options.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)))); }
      else if (event.key === "Home" || event.key === "End") { event.preventDefault(); const index = event.key === "Home" ? 0 : options.length - 1; if (!open) reveal(index); else focusOption(index); }
      else if ((event.key === "Enter" || event.key === " ") && open) { event.preventDefault(); choose(active); }
      else if (event.key === "Tab") setOpen(false);
      else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && event.key !== " ") {
        event.preventDefault(); const now = Date.now(); search.current = { value: (now - search.current.time > 700 ? "" : search.current.value) + event.key.toLowerCase(), time: now };
        const index = options.findIndex(option => option.label.toLowerCase().startsWith(search.current.value)); if (index >= 0) { reveal(index); focusOption(index); }
      }
    }}>{wheel && <><span className="apple-wheel-pointer" aria-hidden="true"/>{selected?.icon}</>}<span className="apple-control-value" style={selected?.labelStyle}>{selected?.label ?? "Select"}</span>{!wheel && <CaretDown size={13} aria-hidden="true" className={open ? "apple-caret is-open" : "apple-caret"} />}</button>
    <ApplePopover open={open && !disabled} anchorRef={trigger} onClose={close} id={listboxId} role="listbox" ariaLabel={ariaLabel} centered={wheel} width={wheel?304:undefined} estimatedHeight={wheel?200:Math.min(360, options.length * 36 + 12)} className={wheel?"apple-wheel-panel":"apple-select-options"}>
      {wheel ? <WheelRows options={options} initial={active} id={listboxId} selectedValue={selectedValue} onPreview={setActive} onChoose={choose}/> : options.map((option, index) => <button id={`${listboxId}-${index}`} key={option.value} type="button" role="option" tabIndex={-1} aria-selected={option.value === selectedValue} className={`apple-option${active === index ? " is-highlighted" : ""}${wrapOptions ? " can-wrap" : ""}`} onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(index)}><span style={option.labelStyle}>{option.label}</span>{option.value === selectedValue && <Check size={14} weight="bold" aria-hidden="true" />}</button>)}
    </ApplePopover>
  </div>;
}
