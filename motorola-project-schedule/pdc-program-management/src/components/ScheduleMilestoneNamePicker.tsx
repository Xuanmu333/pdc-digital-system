"use client";

import { useId, useRef, useState } from "react";
import ApplePopover from "@/components/ApplePopover";
import type { StandardCategory } from "@/lib/standard-milestone-library";
import { matchProjects } from "@/lib/schedule-generator-projects";

export default function ScheduleMilestoneNamePicker({ value, onChange, names, category, disabled = false, name, required = false }: {
  value: string; onChange: (name: string) => void; names: readonly string[]; category: StandardCategory; disabled?: boolean; name?: string; required?: boolean;
}) {
  const [query, setQuery] = useState<string | null>(null), [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null), listId = useId();
  const text = query ?? value;
  const choices = names;
  const matches = text.trim() ? matchProjects([...choices], text) : choices;
  function close() { setOpen(false); setQuery(null); }
  function choose(name: string) { onChange(name); close(); }
  function highlight(index: number) {
    setActive(index);
    requestAnimationFrame(() => document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: "nearest" }));
  }
  return <div className="apple-select min-w-0">
    {name && <input type="hidden" name={name} value={value} disabled={disabled} />}
    <input ref={inputRef} role="combobox" aria-label="Milestone name" autoComplete="off" placeholder="Search milestone…" className="apple-control" disabled={disabled} required={required} value={text} aria-expanded={open && !disabled} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined} onFocus={() => { setActive(0); setOpen(true); }} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(true); }} onBlur={close} onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); highlight(Math.max(0, Math.min(matches.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)))); }
      if (event.key === "Enter" && open) { event.preventDefault(); if (matches[active]) choose(matches[active]); }
    }} />
    <ApplePopover open={open && !disabled} anchorRef={inputRef} onClose={close} id={listId} role="listbox" ariaLabel={`Matching ${category} milestones`} className="apple-select-options">
      {matches.length ? matches.map((item, index) => <button type="button" role="option" tabIndex={-1} id={`${listId}-${index}`} key={item} aria-selected={item === value} className={`apple-option${index === active ? " is-highlighted" : ""}`} onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(item)}>{item}</button>) : <p className="apple-picker-status" role="status">No matching milestones</p>}
    </ApplePopover>
  </div>;
}
