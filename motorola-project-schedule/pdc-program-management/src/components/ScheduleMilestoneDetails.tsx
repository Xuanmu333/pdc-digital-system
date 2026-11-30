"use client";

import { Trash } from "@phosphor-icons/react";
import AppleDatePicker from "@/components/AppleDatePicker";
import ScheduleGeneratorColor from "@/components/ScheduleGeneratorColor";
import ScheduleMilestoneNamePicker from "@/components/ScheduleMilestoneNamePicker";
import { milestoneGap, signedGap, type Milestone } from "@/lib/schedule-generator-model";
import type { StandardCategory, StandardFields } from "@/lib/standard-milestone-library";

export default function ScheduleMilestoneDetails({ point, editable = false, category, standardFields, templateMode = false, onChange, onPorDate, onActualDate, onRemove }: {
  point: Milestone; editable?: boolean; category: StandardCategory | null; standardFields: StandardFields; templateMode?: boolean;
  onChange?: (changes: Partial<Pick<Milestone, "name" | "color" | "note">>) => void;
  onPorDate?: (date: string) => void; onActualDate?: (date: string | null) => void; onRemove?: () => void;
}) {
  const gap = milestoneGap(point);
  return <>
    <h2>{point.name}</h2>
    {onChange && <label className="sg-field"><span>Name{point.standardFieldId ? " · Standard library" : ""}</span>{point.standardFieldId ? <input aria-label="Standard milestone name" readOnly value={point.name} /> : category ? <ScheduleMilestoneNamePicker value={point.name} names={standardFields[category]} category={category} disabled={!editable} onChange={name => onChange({ name })} /> : <input aria-label="Milestone name" disabled={!editable} value={point.name} onChange={event => onChange({ name: event.target.value })} />}</label>}
    {templateMode && onPorDate ? <label className="sg-field"><span>Date</span><AppleDatePicker calendarOnly ariaLabel="Template milestone date" disabled={!editable} value={point.date ?? ""} onChange={onPorDate} /></label> : onPorDate && onActualDate ? <>
      <label className="sg-field"><span>POR date</span><AppleDatePicker calendarOnly ariaLabel="POR date" disabled={!editable} value={point.date ?? ""} onChange={date => onPorDate(date)} /></label>
      <label className="sg-field"><span>CWV date</span><AppleDatePicker calendarOnly ariaLabel="CWV date" disabled={!editable} value={point.cwvDate ?? ""} onChange={date => onActualDate(date)} /></label>
      {point.cwvDate && <button className="sg-text-button sg-clear-actual" disabled={!editable} onClick={() => onActualDate(null)}>Clear CWV date</button>}
    </> : <dl className="sg-date-comparison"><div><dt>POR</dt><dd>{point.date || "Not set"}</dd></div><div><dt>CWV</dt><dd>{point.cwvDate || "Not entered"}</dd></div></dl>}
    {!templateMode && <><div className="sg-section-heading">Gap</div><p className="sg-variance" data-gap={gap ?? ""} style={{ color: gap === null || gap === 0 ? undefined : gap < 0 ? "#238636" : "#b34d51" }}>{gap === null ? "—" : signedGap(gap)}</p></>}
    {onChange ? <>
      <ScheduleGeneratorColor label="Milestone color" value={point.color} onChange={color => onChange({ color })} />
      <label className="sg-field"><span>Notes</span><textarea aria-label="Milestone notes" disabled={!editable} value={String(point.note ?? point.notes ?? "")} onChange={event => onChange({ note: event.target.value })} /></label>
    </> : point.note && <p className="sg-muted">{point.note}</p>}
    {onRemove && <button className="sg-text-button sg-remove" disabled={!editable} onClick={onRemove}><Trash size={15} />Delete milestone</button>}
  </>;
}
