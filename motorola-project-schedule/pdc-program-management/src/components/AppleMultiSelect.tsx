"use client";

import { useClassificationOrder } from "@/lib/use-classification-order";

import { useId, useRef, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";
import ApplePopover from "@/components/ApplePopover";
import type { AppleSelectOption } from "@/components/AppleSelect";

export default function AppleMultiSelect({ values, options: sourceOptions, classificationKind, onChange, ariaLabel, summaryPrefix, emptyLabel = "All", className = "h-10", showTruncatedLabel = false }: {
  values: string[]; options: AppleSelectOption[]; onChange: (values: string[]) => void; ariaLabel: string; summaryPrefix?: string; emptyLabel?: string; className?: string; showTruncatedLabel?: boolean;
  classificationKind?: "team"|"family";
}) {
  const options=useClassificationOrder(sourceOptions,classificationKind);
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null), id = useId();
  const selected = options.filter(option => values.includes(option.value)).map(option => option.label);
  const summary = selected.length === 0 ? emptyLabel : selected.length === 1 ? selected[0] : `${selected.length} selected`;
  function choose(index: number) { if (index === 0) onChange([]); else { const value = options[index - 1].value; onChange(values.includes(value) ? values.filter(item => item !== value) : [...values, value]); } }
  return <div className="apple-select min-w-0"><button ref={trigger} type="button" role="combobox" className={`apple-control ${className}`} aria-label={ariaLabel} aria-haspopup="listbox" aria-controls={id} aria-expanded={open} aria-activedescendant={open ? `${id}-${active}` : undefined} onClick={() => setOpen(value => !value)} onKeyDown={event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const next = Math.max(0, Math.min(options.length, active + (event.key === "ArrowDown" ? 1 : -1))); setOpen(true); setActive(next); requestAnimationFrame(() => document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" })); }
    if ((event.key === "Enter" || event.key === " ") && open) { event.preventDefault(); choose(active); }
    if (event.key === "Tab") setOpen(false);
  }}><span className="apple-control-value">{summaryPrefix ? `${summaryPrefix} · ${summary}` : summary}</span><CaretDown size={13} aria-hidden="true" className={open ? "apple-caret is-open" : "apple-caret"} /></button>
  <ApplePopover open={open} anchorRef={trigger} onClose={() => setOpen(false)} role="listbox" ariaLabel={ariaLabel} id={id} multiSelect className="apple-select-options">
    {[{value:"",label:emptyLabel},...options].map((option,index) => { const checked = index === 0 ? values.length === 0 : values.includes(option.value); return <button type="button" role="option" tabIndex={-1} key={index} id={`${id}-${index}`} aria-selected={checked} onPointerDown={event => event.preventDefault()} onPointerEnter={showTruncatedLabel && index > 0 ? event => {
      const row = event.currentTarget, label = row.firstElementChild;
      if (label && label.scrollWidth > label.clientWidth) row.title = option.label;
      else row.removeAttribute("title");
    } : undefined} onPointerMove={() => setActive(index)} onClick={() => choose(index)} className={`apple-option${active === index ? " is-highlighted" : ""}`}><span>{option.label}</span><span className={`apple-option-check${checked ? " is-checked" : ""}`}>{checked && <Check size={11} weight="bold" aria-hidden="true" />}</span></button>; })}
  </ApplePopover></div>;
}
