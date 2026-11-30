"use client";

import { useId, useRef, useState } from "react";
import { Check } from "@phosphor-icons/react";
import ApplePopover from "@/components/ApplePopover";
import { templateKey, templateName, type ScheduleTemplate } from "@/lib/schedule-templates";
import { searchScheduleTemplates } from "@/lib/schedule-template-search";

export default function ScheduleGeneratorTemplatePicker({ templates, value, disabled, onChoose, onOpen }: {
  templates: ScheduleTemplate[]; value: string; disabled: boolean; onChoose: (key: string) => void; onOpen: () => void;
}) {
  const [query, setQuery] = useState<string | null>(null), [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null), listId = useId();
  const selected = templates.find(source => templateKey(source) === value);
  const matches = searchScheduleTemplates(templates, query ?? "");
  const showMatches = open && !disabled && Boolean(query?.trim());
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));
  function close() { setOpen(false); setQuery(null); }
  function reveal() { setQuery(""); setActive(0); setOpen(true); onOpen(); }
  function choose(source: ScheduleTemplate) { close(); onChoose(templateKey(source)); }
  function highlight(index: number) {
    setActive(index);
    requestAnimationFrame(() => document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: "nearest" }));
  }
  return <div className="sg-field sg-project-picker">
    <label htmlFor={`${listId}-input`}>From template</label>
    <input ref={inputRef} id={`${listId}-input`} role="combobox" aria-label="Search schedule templates" autoComplete="off" placeholder="Search…" disabled={disabled} value={query ?? (selected ? templateName(selected) : "")} aria-expanded={showMatches} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && matches[activeIndex] ? `${listId}-${activeIndex}` : undefined} onFocus={reveal} onClick={() => { if (!open) reveal(); }} onBlur={close} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); if (!open) { reveal(); return; } highlight(Math.max(0, Math.min(matches.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1)))); }
      if (event.key === "Enter" && open) { event.preventDefault(); if (matches[activeIndex]) choose(matches[activeIndex]); }
    }} />
    <ApplePopover open={showMatches} anchorRef={inputRef} onClose={close} id={listId} role="listbox" ariaLabel="Matching schedule templates" minWidth={260} className="apple-select-options">
      {matches.length ? matches.map((source, index) => <button type="button" role="option" tabIndex={-1} id={`${listId}-${index}`} key={templateKey(source)} aria-selected={templateKey(source) === value} className={`apple-option can-wrap${index === activeIndex ? " is-highlighted" : ""}`} onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(source)}><span>{templateName(source)}</span>{templateKey(source) === value && <Check size={14} aria-hidden="true" />}</button>) : <p className="apple-picker-status" role="status">No matching templates</p>}
    </ApplePopover>
  </div>;
}
