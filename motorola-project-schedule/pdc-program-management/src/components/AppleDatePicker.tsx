"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarBlank, CaretLeft, CaretRight } from "@phosphor-icons/react";
import ApplePopover from "@/components/ApplePopover";
import { calendarDate, calendarDays, parseCalendarDate, shiftCalendarMonth } from "@/lib/apple-calendar";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
export default function AppleDatePicker({ value, defaultValue = "", onChange, ariaLabel, disabled = false, name, className = "", required = false, min, max, calendarOnly = false, inlineCalendar = false, clearable = false, allowTbd = false, displayValue }: {
  value?: string; defaultValue?: string; onChange?: (value: string) => void; ariaLabel: string; disabled?: boolean; name?: string; className?: string; required?: boolean; min?: string; max?: string; calendarOnly?: boolean; inlineCalendar?: boolean; clearable?: boolean; allowTbd?: boolean; displayValue?: string;
}) {
  const [internal, setInternal] = useState(defaultValue), [open, setOpen] = useState(false);
  const selected = value ?? internal;
  const [cursor, setCursor] = useState(today), [draft, setDraft] = useState(""), [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null), id = useId();
  const month = parseCalendarDate(cursor) ?? parseCalendarDate(today())!, cells = calendarDays(month);
  const title = new Date(month).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const allowed = (date: string) => parseCalendarDate(date) !== null && (!min || date >= min) && (!max || date <= max);
  function choose(date: string) {
    date = date.trim();
    if (!(clearable && !required && date === "") && !(allowTbd && date==="TBD") && !allowed(date)) { setError("Enter a valid date in YYYY-MM-DD format."); return; }
    if (value === undefined) setInternal(date);
    onChange?.(date); setOpen(false); trigger.current?.focus();
  }
  function reveal() { const date = parseCalendarDate(selected) === null ? today() : selected; setCursor(date); setDraft(date); setError(""); setOpen(true); }
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => document.getElementById(`${id}-${cursor}`)?.focus());
    return () => cancelAnimationFrame(frame);
    // Initial focus only; arrow navigation explicitly follows the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const calendar = <>
      <div className="apple-calendar-heading"><button type="button" aria-label="Previous month" onClick={() => setCursor(shiftCalendarMonth(cursor, -1))}><CaretLeft size={16} /></button><strong aria-live="polite">{title}</strong><button type="button" aria-label="Next month" onClick={() => setCursor(shiftCalendarMonth(cursor, 1))}><CaretRight size={16} /></button></div>
      <div role="grid" aria-label={title} className="apple-calendar-grid" onKeyDown={event => {
        const time = parseCalendarDate(cursor)!; let next = "";
        if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) next = calendarDate(time + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key] ?? 0) * 86400000);
        if (event.key === "Home" || event.key === "End") { const day = (new Date(time).getUTCDay() + 6) % 7; next = calendarDate(time + (event.key === "Home" ? -day : 6 - day) * 86400000); }
        if (event.key === "PageUp" || event.key === "PageDown") next = shiftCalendarMonth(cursor, (event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1));
        if (next) { event.preventDefault(); if (allowed(next)) { setCursor(next); requestAnimationFrame(() => document.getElementById(`${id}-${next}`)?.focus()); } }
      }}><div role="row" className="apple-calendar-week">{["M", "T", "W", "T", "F", "S", "S"].map((day, i) => <span role="columnheader" key={i}>{day}</span>)}</div>{Array.from({ length: cells.length / 7 }, (_, week) => <div role="row" className="apple-calendar-week" key={week}>{cells.slice(week * 7, week * 7 + 7).map((date, i) => date ? <button type="button" role="gridcell" key={date} id={`${id}-${date}`} aria-label={date} aria-selected={selected === date} aria-current={date === today() ? "date" : undefined} tabIndex={date === cursor ? 0 : -1} disabled={!allowed(date)} onFocus={() => setCursor(date)} onClick={() => choose(date)}>{Number(date.slice(-2))}</button> : <span role="gridcell" aria-disabled="true" key={i} />)}</div>)}</div>
      {!calendarOnly && <div className="apple-calendar-entry"><input type="text" aria-label={`${ariaLabel} (YYYY-MM-DD)`} placeholder="YYYY-MM-DD" value={draft} onChange={event => { setDraft(event.target.value); setError(""); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); choose(draft); } }} /><button type="button" onClick={() => choose(draft)}>Apply</button></div>}
      {error && <p className="apple-calendar-error" role="alert">{error}</p>}<button className="apple-calendar-today" type="button" disabled={!allowed(today())} onClick={() => choose(today())}>Today</button>
      {clearable && !required && <button className="apple-calendar-today" type="button" disabled={!selected} onClick={() => choose("")}>Clear date</button>}
      {allowTbd && <button className="apple-calendar-today" type="button" onClick={() => choose("TBD")}>TBD</button>}
  </>;
  return <div className={`apple-date-picker ${className}`}>
    {name && <input type="hidden" name={name} value={selected} disabled={disabled} />}
    <button ref={trigger} type="button" className="apple-control apple-date-trigger" aria-label={ariaLabel} data-required={required || undefined} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={() => open ? setOpen(false) : reveal()} onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); reveal(); } }}><span className="apple-control-value">{(selected && (displayValue ?? selected)) || "Choose date"}</span><CalendarBlank size={16} aria-hidden="true" /></button>
    {inlineCalendar ? open && !disabled && <div id={id} role="dialog" aria-label={`${ariaLabel} calendar`} className="apple-calendar apple-calendar-inline" onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); trigger.current?.focus(); } }}>{calendar}</div> : <ApplePopover open={open && !disabled} anchorRef={trigger} onClose={() => setOpen(false)} id={id} ariaLabel={`${ariaLabel} calendar`} width={304} estimatedHeight={calendarOnly ? 340 : 390} className="apple-calendar">{calendar}</ApplePopover>}
  </div>;
}
