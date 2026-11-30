"use client";

import { useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import type { ScheduleAnnotation } from "@/lib/schedule-generator-model";
import { annotationLayout, borderDash, type AnnotationPosition } from "@/lib/schedule-annotations";

type Point = { x: number; y: number };
export default function ScheduleChartAnnotation({ annotation, x, y, disabled, readOnly, local, positionAt, onMove, onResize, onEdit, onRemove }: {
  annotation: ScheduleAnnotation; x: number; y: number; disabled: boolean; readOnly: boolean;
  local: (event: { clientX: number; clientY: number }) => Point;
  positionAt: (point: Point) => AnnotationPosition | null;
  onMove?: (id: string, position: AnnotationPosition) => void; onEdit?: (id: string) => void;
  onResize?: (id: string, size: { width: number; height: number }) => void;
  onRemove?: (id: string) => void;
}) {
  const root = useRef<SVGGElement>(null);
  const dragged = useRef(false);
  const drag = useRef<{ start: Point; delta: Point; moved: boolean; size?: { width: number; height: number }; initialSize?: { width: number; height: number } } | null>(null);
  const [delta, setDelta] = useState<Point>({ x: 0, y: 0 });
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [focused, setFocused] = useState(false), [handleLayer, setHandleLayer] = useState<SVGSVGElement | null>(null);
  const { lines, width, height, fontSize, lineHeight } = annotationLayout({ ...annotation, ...size }), style = annotation.style;
  const editable = !disabled && !readOnly;
  const textX = style?.align === "center" ? width / 2 : style?.align === "right" ? width - 12 : 12;
  const textAnchor = style?.align === "center" ? "middle" : style?.align === "right" ? "end" : "start";
  function finish(event: PointerEvent<SVGGElement>, cancel = false) {
    const current = drag.current; drag.current = null; setDelta({ x: 0, y: 0 }); setSize(null);
    dragged.current = !!current?.moved && !cancel;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!current || cancel || disabled || readOnly) return;
    if (current.moved) {
      if (current.size) onResize?.(annotation.id, current.size);
      else { const position = positionAt({ x: x + current.delta.x, y: y + current.delta.y }); if (position) onMove?.(annotation.id, position); }
    }
  }
  return <g ref={root} data-annotation-id={annotation.id} transform={`translate(${x + delta.x} ${y + delta.y})`} className={`sg-annotation${Math.hypot(delta.x, delta.y) > 5 ? " is-dragging" : ""}`} role={readOnly ? "img" : "button"} tabIndex={0} aria-label={`Text annotation: ${annotation.text}`} aria-disabled={disabled || readOnly} onFocus={event => { setFocused(true); setHandleLayer(event.currentTarget.ownerSVGElement); }} onBlur={() => setFocused(false)} onClick={event => { event.stopPropagation(); event.currentTarget.focus(); if (editable && !dragged.current) onEdit?.(annotation.id); dragged.current = false; }} onDoubleClick={event => { event.stopPropagation(); if (!disabled && !readOnly) onEdit?.(annotation.id); }} onPointerDown={event => {
    if (disabled || readOnly || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation(); event.currentTarget.focus();
    dragged.current = false;
    drag.current = { start: local(event), delta: { x: 0, y: 0 }, moved: false }; event.currentTarget.setPointerCapture(event.pointerId);
  }} onPointerMove={event => {
    const current = drag.current; if (!current) return;
    event.stopPropagation(); const point = local(event), next = { x: point.x - current.start.x, y: point.y - current.start.y };
    current.moved ||= Math.hypot(next.x, next.y) > 5;
    if (current.initialSize) {
      current.size = { width: Math.max(80, Math.min(2000, current.initialSize.width + next.x)), height: Math.max(40, Math.min(2000, current.initialSize.height + next.y)) };
      setSize(current.size);
    } else { current.delta = next; setDelta(next); }
  }} onPointerUp={event => { event.stopPropagation(); finish(event); }} onPointerCancel={event => finish(event, true)} onKeyDown={event => {
    if (disabled || readOnly) return;
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing && (event.key === "Delete" || event.key === "Backspace")) { event.preventDefault(); event.stopPropagation(); onRemove?.(annotation.id); return; }
    if (event.key === "Escape") { drag.current = null; setDelta({ x: 0, y: 0 }); setSize(null); }
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); onEdit?.(annotation.id); }
    const step = event.shiftKey ? 20 : 5;
    const directions: Record<string, Point> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    const direction = directions[event.key]; if (direction) { event.preventDefault(); const position = positionAt({ x: x + direction.x, y: y + direction.y }); if (position) onMove?.(annotation.id, position); }
  }}>
    <rect width={width} height={height} rx={10} fill={style?.backgroundColor ?? "#fff"} stroke={style?.borderLineType === "none" ? "none" : style?.borderColor ?? "#e1e6ee"} strokeWidth={style?.borderWidth ?? 1} strokeDasharray={borderDash(style)} />
    <text x={textX} y={12 + fontSize} textAnchor={textAnchor} fontSize={fontSize} fill={style?.fontColor ?? "#4b5565"} fontWeight={style?.fontWeight ?? 400} fontStyle={style?.italic ? "italic" : "normal"} fontFamily="Arial, sans-serif">{lines.map((line, index) => <tspan key={index} x={textX} dy={index ? lineHeight : 0}>{line || " "}</tspan>)}</text>
    {focused && editable && handleLayer && createPortal(<g data-export-exclude data-text-handle-for={annotation.id}>
      <rect x={x + delta.x} y={y + delta.y} width={width} height={height} rx={10} fill="none" stroke="#87a9d3" strokeWidth={1} strokeDasharray="4 3" pointerEvents="none" />
      <rect data-annotation-resize aria-label="Resize text box" x={x + delta.x + width - 6} y={y + delta.y + height - 6} width={12} height={12} rx={3} fill="#fff" stroke="#6f91ba" strokeWidth={1.2} style={{ cursor: "nwse-resize" }} onPointerDown={event => {
        if (!editable || event.button !== 0) return;
        event.preventDefault(); event.stopPropagation(); root.current?.focus();
        drag.current = { start: local(event), delta: { x: 0, y: 0 }, moved: false, initialSize: { width, height } };
        root.current?.setPointerCapture(event.pointerId);
      }} />
    </g>, handleLayer)}
  </g>;
}
