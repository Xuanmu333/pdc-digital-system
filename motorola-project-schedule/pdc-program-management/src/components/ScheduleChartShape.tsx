"use client";
import { useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { ScheduleShape } from "@/lib/schedule-generator-model";
import { borderDash } from "@/lib/schedule-annotations";
type Point = { x: number; y: number };
type Box = Point & { width: number; height: number };
type Corner = "nw" | "ne" | "sw" | "se";

export default function ScheduleChartShape({ shape, box, disabled, readOnly, local, onChange, onEdit, onRemove }: {
  shape: ScheduleShape; box: Box; disabled: boolean; readOnly: boolean; local: (event: { clientX: number; clientY: number }) => Point;
  onChange?: (from: Point, to: Point) => void; onEdit?: () => void; onRemove?: () => void;
}) {
  const root = useRef<SVGGElement>(null), drag = useRef<{ start: Point; box: Box; next: Box; corner?: Corner; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const [preview, setPreview] = useState<Box | null>(null), [focused, setFocused] = useState(false);
  const [handleLayer, setHandleLayer] = useState<SVGSVGElement | null>(null);
  const current = preview ?? box, editable = !disabled && !readOnly;
  function begin(event: PointerEvent<SVGElement>, corner?: Corner) {
    if (!editable || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); root.current?.focus();
    dragged.current = false;
    drag.current = { start: local(event), box, next: box, corner, moved: false };
    root.current?.setPointerCapture(event.pointerId);
  }
  function finish(event: PointerEvent<SVGGElement>, cancel = false) {
    const d = drag.current; drag.current = null; setPreview(null);
    dragged.current = !!d?.moved && !cancel;
    if (root.current?.hasPointerCapture(event.pointerId)) root.current.releasePointerCapture(event.pointerId);
    if (!d || cancel || !editable) return;
    if (d.moved) onChange?.({ x: d.next.x, y: d.next.y }, { x: d.next.x + d.next.width, y: d.next.y + d.next.height });
  }
  return <g ref={root} data-shape-id={shape.id} role={readOnly ? "img" : "button"} tabIndex={0} aria-label="Rectangle frame. Double-click or press Enter to edit; drag its border to move." aria-disabled={!editable} className="sg-shape" onFocus={event => { setFocused(true); setHandleLayer(event.currentTarget.ownerSVGElement); }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }} onClick={event => { event.stopPropagation(); event.currentTarget.focus(); if (editable && !dragged.current) onEdit?.(); dragged.current = false; }} onDoubleClick={event => { event.stopPropagation(); if (editable) onEdit?.(); }} onPointerMove={event => {
    const d = drag.current; if (!d) return;
    event.stopPropagation(); const p = local(event), dx = p.x - d.start.x, dy = p.y - d.start.y, next = { ...d.box };
    d.moved ||= Math.hypot(dx, dy) > 5;
    if (!d.corner) { next.x += dx; next.y += dy; }
    else {
      if (d.corner.endsWith("w")) { next.x = Math.min(d.box.x + dx, d.box.x + d.box.width - 24); next.width = d.box.x + d.box.width - next.x; }
      else next.width = Math.max(24, d.box.width + dx);
      if (d.corner.startsWith("n")) { next.y = Math.min(d.box.y + dy, d.box.y + d.box.height - 24); next.height = d.box.y + d.box.height - next.y; }
      else next.height = Math.max(24, d.box.height + dy);
    }
    d.next = next; setPreview(next);
  }} onPointerUp={event => { event.stopPropagation(); finish(event); }} onPointerCancel={event => finish(event, true)} onKeyDown={event => {
    if (!editable) return;
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); event.stopPropagation(); onRemove?.(); return; }
    if (event.key === "Escape") { drag.current = null; setPreview(null); }
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onEdit?.(); }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault(); event.stopPropagation(); const next = { ...box }, dx = event.key === "ArrowLeft" ? -10 : event.key === "ArrowRight" ? 10 : 0, dy = event.key === "ArrowUp" ? -10 : event.key === "ArrowDown" ? 10 : 0;
      if (event.shiftKey) { next.width = Math.max(24, next.width + dx); next.height = Math.max(24, next.height + dy); } else { next.x += dx; next.y += dy; }
      onChange?.(next, { x: next.x + next.width, y: next.y + next.height });
    }
  }}>
    <rect data-shape-border x={current.x} y={current.y} width={current.width} height={current.height} rx={4} fill="none" stroke={shape.style?.borderColor ?? "#7e8da4"} strokeWidth={shape.style?.borderWidth ?? 2} strokeDasharray={borderDash(shape.style)} pointerEvents="none" />
    {editable && <rect data-export-exclude x={current.x} y={current.y} width={current.width} height={current.height} rx={4} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" onPointerDown={event => begin(event)} style={{ cursor: "move" }} />}
    {focused && editable && handleLayer && createPortal(<g data-export-exclude data-frame-handle-for={shape.id}>{(["nw", "ne", "sw", "se"] as const).map(corner => <rect key={corner} data-shape-handle={corner} aria-label={`Resize frame ${corner}`} x={(corner.endsWith("w") ? current.x : current.x + current.width) - 6} y={(corner.startsWith("n") ? current.y : current.y + current.height) - 6} width={12} height={12} rx={3} fill="#fff" stroke="#6f91ba" strokeWidth={1.2} onPointerDown={event => begin(event, corner)} style={{ cursor: corner === "nw" || corner === "se" ? "nwse-resize" : "nesw-resize" }} />)}</g>, handleLayer)}
  </g>;
}
