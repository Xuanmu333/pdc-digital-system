"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarBlank, CalendarDots, LinkSimple, MapPin, Minus, PencilSimple, Plus } from "@phosphor-icons/react";
import ScheduleGeneratorChart from "@/components/ScheduleGeneratorChart";
import { readPlan, type Plan } from "@/lib/schedule-generator-model";
import type { TimeScale } from "@/lib/schedule-generator-time-scale";
import "./ScheduleGenerator.css";

type Published = { plan: Plan | null; canEdit: boolean };
const noAction = () => {};

export default function ScheduleOverviewWorkspace({ project }: { project: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [timeScale, setTimeScale] = useState<TimeScale>("month");
  const [showAll, setShowAll] = useState(false);
  const [showOffsetDays, setShowOffsetDays] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [todayRequest, setTodayRequest] = useState(0);
  const scaleId = useId();
  const reducedMotion = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => { void fetch(`/api/schedule-overview?project=${encodeURIComponent(project)}&context=workspace`, { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Unable to load Schedule overview.");
        return body as Published;
      })
      .then(body => {
        if (controller.signal.aborted) return;
        const next = body.plan ? readPlan(body.plan) : null;
        const scale = next?.settings.timeScale;
        setPlan(next);
        setError("");
        setCanEdit(body.canEdit);
        setTimeScale(scale === "week" || scale === "day" ? scale : "month");
        setShowOffsetDays(next?.settings.showOffsetDays === true);
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Unable to load Schedule overview."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); }); };
    load(); window.addEventListener("focus", load);
    return () => { controller.abort(); window.removeEventListener("focus", load); };
  }, [project]);

  return <div className="sg-page sg-embedded sg-overview-page">
    <section className="workspace-content-surface sg-workspace" aria-label="Schedule overview" aria-busy={loading}>
      <div className="sg-main">
        <div className="sg-canvas-wrap">
          {loading ? <div className="sg-loading"><CalendarBlank size={26} /><p>Opening your schedule…</p></div>
            : error ? <div className="sg-empty" role="alert"><span>Schedule unavailable</span><p>{error}</p></div>
            : plan ? <ScheduleGeneratorChart readOnly splitTemplateDates disabled plan={plan} selected={null} selectedEdge={null} showAll={showAll} showOffsetDays={showOffsetDays} zoom={zoom} timeScale={timeScale} todayRequest={todayRequest} onSelect={noAction} onSelectEdge={noAction} onInteractionStart={noAction} onConnect={noAction} onMove={noAction} onRemove={noAction} onAdd={noAction} onAddTimeline={noAction} onRemoveTimeline={noAction} onReorderTimeline={noAction} svgRef={svgRef} />
            : <div className="sg-empty"><span>No saved schedule yet</span><p>Open Schedule Generator to create this project’s schedule.</p></div>}
          {plan && typeof document !== "undefined" && createPortal(<div className="workspace-floating-actions sg-overview-dock" role="group" aria-label="Schedule view controls">
            <div className="sg-time-scale" role="group" aria-label="Date display">{([ ["month", "Month"], ["week", "Week"], ["day", "Day"] ] as const).map(([scale, label]) => <button key={scale} type="button" aria-pressed={timeScale === scale} onClick={() => setTimeScale(scale)}>{timeScale === scale && <motion.span aria-hidden="true" layoutId={`schedule-overview-scale-${scaleId}`} className="sg-time-scale-thumb" transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }} />}<span className="sg-time-scale-label">{label}</span></button>)}</div>
            <button type="button" className="sg-icon apple-tooltip-trigger" aria-label="Today" data-tooltip="Go to today" disabled={!plan.timelines.some(lane => lane.visible !== false)} onClick={() => setTodayRequest(value => value + 1)}><MapPin size={18} aria-hidden="true" /></button>
            <span className="sg-overview-divider" aria-hidden="true" />
            <button type="button" className={`sg-icon apple-tooltip-trigger${showAll ? " is-active" : ""}`} aria-label="Show all dependencies" aria-pressed={showAll} data-tooltip="Show all dependencies" onClick={() => setShowAll(value => !value)}><LinkSimple size={18} /></button>
            <button type="button" className={`sg-icon apple-tooltip-trigger${showOffsetDays ? " is-active" : ""}`} aria-label="Show all offset days" aria-pressed={showOffsetDays} data-tooltip="show all offset days" onClick={() => setShowOffsetDays(value => !value)}><CalendarDots size={18} /></button>
            <span className="sg-overview-divider" aria-hidden="true" />
            <button type="button" className="sg-icon apple-tooltip-trigger" aria-label="Zoom out" data-tooltip="Zoom out" disabled={zoom <= .75} onClick={() => setZoom(value => Math.max(.75, value - .25))}><Minus size={14} /></button>
            <span className="sg-overview-zoom">{Math.round(zoom * 100)}%</span>
            <button type="button" className="sg-icon apple-tooltip-trigger" aria-label="Zoom in" data-tooltip="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(value => Math.min(3, value + .25))}><Plus size={14} /></button>
          </div>, document.body)}
          {!loading && !error && typeof document !== "undefined" && createPortal(<div className="workspace-floating-actions flex items-center gap-2">{canEdit ? <a className="sg-overview-edit" href={`/toolbox/schedule-generate?project=${encodeURIComponent(project)}`}><PencilSimple size={15} weight="bold" aria-hidden="true" />Edit</a> : <button className="sg-overview-edit" aria-label="Edit schedule requires permission" disabled><PencilSimple size={15} weight="bold" aria-hidden="true" />Edit</button>}</div>, document.body)}
        </div>
      </div>
    </section>
  </div>;
}
