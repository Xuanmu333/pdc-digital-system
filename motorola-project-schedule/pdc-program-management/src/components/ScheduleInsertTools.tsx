"use client";

import { Diamond, Rectangle, TextT } from "@phosphor-icons/react";
import { SCHEDULE_INSERT_MIME, type ScheduleInsertTool } from "@/lib/schedule-annotations";
const tools = [
  { tool: "milestone" as const, Icon: Diamond, name: "Add milestone", label: "a milestone" },
  { tool: "text" as const, Icon: TextT, name: "Add text annotation", label: "text" },
  { tool: "rectangle" as const, Icon: Rectangle, name: "Add rectangle frame", label: "a rectangle frame" },
];

export default function ScheduleInsertTools({ disabled, onAdd }: { disabled: boolean; onAdd: (tool: ScheduleInsertTool) => void }) {
  return <div className="sg-insert-tools" role="group" aria-label="Add to schedule">{tools.map(({ tool, Icon, name, label }) => <button key={tool} type="button" className="sg-icon apple-tooltip-trigger" aria-label={name} data-tooltip={`Drag onto a timeline, or click to add ${label}`} disabled={disabled} draggable={!disabled} onDragStart={event => {
    if (disabled) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData(`${SCHEDULE_INSERT_MIME}-${tool}`, tool);
  }} onClick={() => onAdd(tool)}><Icon size={18} /></button>)}</div>;
}
