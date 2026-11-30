"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import ApplePopover from "@/components/ApplePopover";
import { matchProjectOptions } from "@/lib/schedule-generator-projects";

export default function ScheduleGeneratorProjectPicker({ value, disabled, onChange, required=false, context = "schedule-generator" }: { required?:boolean; context?: "schedule-generator" | "project-milestones"; value: string; disabled: boolean; onChange: (value: string) => void }) {
  const [projects, setProjects] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/projects?context=${context}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Roadmap projects unavailable. Please reload to retry.");
      const data = await response.json(); setProjects(data.projects ?? []);
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [context]);
  return <RoadmapProjectSearch options={projects.map(name=>({value:name,label:name}))} {...{value,disabled,onChange,loading,error,required}}/>;
}

export function RoadmapProjectSearch({options,value,disabled,onChange,loading=false,error="",required=false}: {
  options:{value:string;label:string}[]; value:string; disabled:boolean; onChange:(value:string)=>void; loading?:boolean; error?:string; required?:boolean;
}){
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null), listId = useId();
  const text = query ?? (options.find(p=>p.value===value)?.label ?? value), matches = matchProjectOptions(options, text, p=>p.label);
  function choose(project: string) { onChange(project); setQuery(null); setOpen(false); setActive(0); }
  return <div className="sg-field sg-project-picker" ref={root} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(null); } }}>
    <label htmlFor={`${listId}-input`}>Project{required?" *":""}</label>
    <div className="sg-search-input"><input ref={inputRef} id={`${listId}-input`} role="combobox" aria-label="Roadmap project" autoComplete="off" aria-required={required} placeholder={required&&!options.length?"No Roadmap projects available":"Search…"} disabled={disabled} value={text} aria-expanded={open && !!text.trim()} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined} onFocus={() => setOpen(!!text.trim())} onChange={event => { setQuery(event.target.value); setActive(0); setOpen(!!event.target.value.trim()); if (!event.target.value || (required && value)) onChange(""); }} onKeyDown={event => {
      if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); setQuery(null); }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(!!text.trim()); setActive(index => Math.max(0, Math.min(matches.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))); }
      if (event.key === "Enter" && open && !event.nativeEvent.isComposing) { event.preventDefault(); if(matches[active]) choose(matches[active].value); }
    }} />{!!text && <button type="button" className="sg-icon" aria-label="Clear Roadmap project" disabled={disabled} onClick={() => { choose(""); root.current?.querySelector("input")?.focus(); }}><X size={13} /></button>}</div>
    <ApplePopover open={open && !!text.trim() && !disabled} anchorRef={inputRef} onClose={() => { setOpen(false); setQuery(null); }} id={listId} role="listbox" ariaLabel="Matching Roadmap projects" minWidth={220} className="apple-select-options">{loading || error || !matches.length ? <p className="apple-picker-status" role="status">{loading ? "Searching Roadmap…" : error || "No matching projects"}</p> : matches.map((project, index) => <button type="button" className={`apple-option${index === active ? " is-highlighted" : ""}`} role="option" id={`${listId}-${index}`} key={project.value} aria-selected={index === active} onPointerDown={event => event.preventDefault()} onPointerMove={() => setActive(index)} onClick={() => choose(project.value)}>{project.label}</button>)}</ApplePopover>
    {value && <small className="sg-project-source">Linked to Roadmap</small>}
  </div>;
}
