"use client";
import { useWorkspaceReads } from "@/lib/workspace-reads";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import AppleDatePicker from "./AppleDatePicker";
import AppleMultiSelect from "./AppleMultiSelect";
import AppleSelect from "./AppleSelect";
import SwTimelineFields from "./SwTimelineFields";
import { addHwConfiguration, addSwTimelines, isPrimaryHw, patchDomainSchedule, projectStandardFields, timelineCategory, timelineDomain, SW_PD, SW_REGIONS, swLaneName, type ScheduleConflict, type ScheduleDomain } from "@/lib/project-schedule";
import { copyPlan, milestoneGap, signedGap, sameId, type Plan, type Timeline } from "@/lib/schedule-generator-model";
import type { StandardCatalog, StandardFields } from "@/lib/standard-milestone-library";
import type { ProductCategory } from "@/lib/schedule-product-category";
import { projectOverviewPhase } from "@/lib/project-overview-phase";
import type { ProjectPhase } from "@/lib/schedule-dashboard";

export type ProjectScheduleHandle = { save: () => Promise<void>; cancel: () => void; dirty: boolean };
type Snapshot = { plan: Plan; version: number; library: { fields: StandardFields; catalog: StandardCatalog; version: number }; category: ProductCategory | null; conflicts: ScheduleConflict[] };
export default forwardRef<ProjectScheduleHandle, { project: string; domain: ScheduleDomain; editing: boolean; onDirty: (dirty: boolean) => void; onPhaseChange?: (phase: ProjectPhase) => void; owner?: ReactNode }>(function ProjectStatusSchedule({ project, domain, editing, onDirty, onPhaseChange, owner }, ref) {
  const reads = useWorkspaceReads();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null), [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [regions, setRegions] = useState<string[]>(["ROW"]), [pd, setPd] = useState<string[]>([]);
  const [configurationName, setConfigurationName] = useState("");
  const loadedProject = useRef("");
  const lanes = plan?.timelines.filter(lane => timelineDomain(lane) === domain) ?? [];
  const showHwConfiguration = domain === "Main" && (editing || lanes.some(lane => typeof lane.hwConfiguration === "string" && lane.hwConfiguration.trim() !== ""));
  const planColumnLeft = domain === "SW" ? "left-72" : showHwConfiguration ? "left-40" : "left-0";
  const sharedGroup = domain === "Main" ? "Main" : domain === "SW" && snapshot?.category ? `SW ${snapshot.category}` as const : null;
  const fieldChoices = snapshot && sharedGroup ? snapshot.library.catalog[sharedGroup].filter(field => !field.retired) : [];
  const fieldIds = fieldChoices.filter(field => lanes.some(lane => lane.milestones.some(point => point.standardFieldId === field.id && !point.standardHidden && !point.scheduleExcluded))).map(field => field.id);
  const dirty = !!plan && !!snapshot && JSON.stringify(lanes) !== JSON.stringify(snapshot.plan.timelines.filter(lane => timelineDomain(lane) === domain));
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const body = await reads.get<Snapshot>(`/api/project-schedule?project=${encodeURIComponent(project)}`);
      if (!signal.aborted) { loadedProject.current = project; setSnapshot(body); setPlan(body.plan); setError(""); }
    } catch (failure) { if (!signal.aborted) setError(failure instanceof Error ? failure.message : "Unable to load schedule."); }
    finally { if (!signal.aborted) setLoading(false); }
  }, [project, reads]);
  useEffect(() => {
    if (editing && loadedProject.current === project) return;
    const controller = new AbortController();
    if (loadedProject.current !== project) void load(controller.signal);
    let refreshing = false;
    let refreshedAt = Date.now();
    const refresh = () => {
      if (editing || refreshing || Date.now() - refreshedAt < 30_000) return;
      refreshing = true;
      void load(controller.signal).finally(() => { refreshing = false; refreshedAt = Date.now(); });
    };
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [editing, load, project]);
  useImperativeHandle(ref, () => ({ dirty, cancel: () => { if (snapshot) setPlan(copyPlan(snapshot.plan)); }, save: async () => {
    if (loading || !snapshot || !plan) throw new Error("Schedule is not loaded. Retry before saving.");
    if (snapshot.conflicts.length) throw new Error("Historical schedule conflicts require review before saving.");
    if (!dirty) return;
    const savedPlan = domain === "Main" ? patchDomainSchedule(snapshot.plan, { domain, lanes }, snapshot.library.catalog, snapshot.category) : plan;
    const response = await fetch("/api/project-schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, version: snapshot.version, libraryVersion: snapshot.library.version, changes: { domain, lanes: savedPlan.timelines.filter(row => timelineDomain(row) === domain) } }) });
    const body = await response.json();
    if (response.ok || response.status === 409) reads.clear();
    if (response.status === 409) throw new Error("This project's schedule changed in another window. Your draft is preserved; reopen the project to load the latest version.");
    if (!response.ok || !body.ok) throw new Error(body.error || "Unable to save schedule.");
    setPlan(savedPlan); setSnapshot({ ...snapshot, plan: copyPlan(savedPlan), version: body.version });
    if (domain === "Main") onPhaseChange?.(projectOverviewPhase(savedPlan, snapshot.library.catalog));
  } }));
  function update(lane: Timeline, change: (draft: Timeline) => void) {
    if (!editing || !plan || !snapshot) return;
    const next = copyPlan(plan); change(next.timelines.find(item => sameId(item.id, lane.id))!);
    setPlan(projectStandardFields(next, snapshot.library.catalog, snapshot.category));
  }
  function withFields(input: Plan, rows: Timeline[], ids: string[]) {
    if (!snapshot) return input;
    const next = copyPlan(input);
    for (const row of rows) {
      const group = timelineCategory(row, snapshot.category); if (!group) continue;
      const draft = next.timelines.find(lane => sameId(lane.id, row.id))!;
      for (const point of draft.milestones) if (point.standardFieldId) point.scheduleExcluded = !ids.includes(String(point.standardFieldId));
      for (const id of ids) if (!draft.milestones.some(point => point.standardFieldId === id)) {
        const field = snapshot.library.catalog[group].find(field => field.id === id && !field.retired);
        if (field) draft.milestones.push({ id: crypto.randomUUID(), name: field.name, standardFieldId: id, date: null, cwvDate: null, deps: [] });
      }
      draft.standardFieldsInitialized = true;
    }
    return projectStandardFields(next, snapshot.library.catalog, snapshot.category);
  }
  function selectFields(rows: Timeline[], ids: string[]) {
    if (editing && plan) setPlan(withFields(plan, rows, ids));
  }
  const sharedFields = sharedGroup && <label className="sg-field"><span>Fields</span><AppleMultiSelect ariaLabel={`${domain === "Main" ? "HW" : "SW"} standard fields`} summaryPrefix="Fields" emptyLabel="No fields" values={fieldIds} options={fieldChoices.map(field => ({ value: field.id, label: field.name }))} onChange={ids => selectFields(lanes, ids)} /></label>;
  return <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
    <header className="flex items-center justify-between border-b border-black/[0.06] px-5 py-4"><h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#0066FF]">{domain === "SW" ? `SW ${snapshot?.category ?? "Unclassified"} Schedule` : `${domain === "Main" ? "HW" : domain} Schedule`}</h3>{owner}</header>
    {error && <p role="alert" className="px-5 py-3 text-[12px] text-[#B34D51]">{error}</p>}
    {loading && <p className="p-5 text-[12px] text-[#8794AA]">Loading shared schedule…</p>}
    {!loading && snapshot?.category === "IoT" && domain === "Camera" && !lanes.length && <p className="p-5 text-[12px] text-[#8794AA]">No Camera timeline configured.</p>}
    {!!snapshot?.conflicts.length && <div role="alert" className="m-4 rounded-xl bg-[#FFF5DC] p-3 text-[12px] text-[#8B5A12]">Historical conflicts — no dates have been overwritten.<ul className="mt-2 list-disc pl-4">{snapshot.conflicts.map((conflict, index) => <li key={index}>{conflict.timeline} · {conflict.field} · {conflict.basis}: Status {conflict.status} / Generator {conflict.generator}</li>)}</ul></div>}
    {editing && domain === "SW" && snapshot && <div className="space-y-3 border-b border-black/[0.06] bg-[#FBFCFE] p-4"><SwTimelineFields pdFirst regions={regions} pd={pd} onRegions={setRegions} onPd={setPd}>{sharedFields}</SwTimelineFields><button type="button" className="rounded-xl bg-[#0B1220] px-4 py-2 text-[12px] font-semibold text-white" onClick={() => { try { const next = addSwTimelines(plan!, regions, pd, snapshot.category); setPlan(withFields(next, next.timelines.filter(lane => timelineDomain(lane) === "SW"), fieldIds)); setError(""); } catch (failure) { setError((failure as Error).message); } }}>Add region + SW PD</button><p className="text-[11px] text-[#8794AA]">Historical rows without a PD stay unassigned until you choose the responsible team.</p></div>}
    {(domain === "Camera" ? lanes.map(lane => [lane]) : lanes.length ? [lanes] : []).map(tableLanes => {
      const lane = tableLanes[0];
      const group = snapshot && timelineCategory(lane, snapshot.category);
      const choices = group ? snapshot!.library.catalog[group].filter(field => !field.retired) : [];
      const fieldKey = (point: Timeline["milestones"][number]) => String(point.standardFieldId ?? point.name);
      const visiblePoints = (row: Timeline) => row.milestones.filter(point => !point.standardHidden && !point.scheduleExcluded);
      const points = [...new Map(tableLanes.flatMap(visiblePoints).map(point => [fieldKey(point), point])).values()];
      if (domain !== "Camera") points.sort((a, b) => {
        const order = (point: Timeline["milestones"][number]) => { const index = choices.findIndex(field => field.id === point.standardFieldId); return index < 0 ? choices.length : index; };
        return order(a) - order(b);
      });
      const fieldsControl = (row: Timeline) => group && <AppleMultiSelect ariaLabel={`${row.name} standard fields`} summaryPrefix="Fields" emptyLabel="No fields" values={visiblePoints(row).flatMap(point => point.standardFieldId ? [String(point.standardFieldId)] : [])} options={choices.map(field => ({ value: field.id, label: field.name }))} onChange={ids => selectFields([row], ids)} />;
      return <section key={String(lane.id)} className="border-b border-black/[0.06] last:border-b-0">
        {editing && domain === "Main" && plan && snapshot && <div className="space-y-3 border-b border-black/[0.06] bg-[#FBFCFE] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sg-field"><span>New configuration</span><input placeholder="Configuration name" maxLength={80} value={configurationName} onChange={e => setConfigurationName(e.target.value)} /></label>
            {sharedFields}
          </div>
          <button type="button" disabled={!configurationName.trim()} className="rounded-xl bg-[#0B1220] px-4 py-2 text-[12px] font-semibold text-white disabled:opacity-40" onClick={() => {
            try { const next = addHwConfiguration(plan, configurationName, snapshot.library.catalog, snapshot.category); setPlan(withFields(next, [next.timelines.at(-1)!], fieldIds)); setConfigurationName(""); setError(""); }
            catch (failure) { setError((failure as Error).message); }
          }}>Add configuration</button>
        </div>}
        {editing && domain === "Camera" && <div className="flex flex-wrap items-center gap-3 bg-[#FBFCFE] px-5 py-3">
          <div className="ml-auto w-56">{fieldsControl(lane)}</div>
        </div>}
        <div className="overflow-x-auto"><table className="min-w-max border-separate border-spacing-0 text-center text-[11px]"><thead><tr>
          {showHwConfiguration && <th scope="col" className="sticky left-0 z-10 w-40 min-w-40 max-w-40 border-b border-r border-black/[0.06] bg-white p-3">Configuration</th>}
          {domain === "SW" && <><th scope="col" className="sticky left-0 z-10 w-36 min-w-36 max-w-36 border-b border-r border-black/[0.06] bg-white p-3">SW PD</th><th scope="col" className="sticky left-36 z-10 w-36 min-w-36 max-w-36 border-b border-r border-black/[0.06] bg-white p-3">Region</th></>}
          <th className={`sticky ${planColumnLeft} z-10 min-w-20 border-b border-r border-black/[0.06] bg-white p-3`}>Plan</th>{points.map(point => <th key={fieldKey(point)} className="min-w-[148px] border-b border-r border-black/[0.06] p-3 text-[#4A5A74]">{point.name}</th>)}</tr></thead>{tableLanes.map(lane => <tbody key={String(lane.id)}>{(["POR", "CWV", "Gap"] as const).map(basis => <tr key={basis}>
          {showHwConfiguration && basis === "POR" && <td rowSpan={3} className="sticky left-0 z-10 w-40 min-w-40 max-w-40 border-b border-r border-black/[0.06] bg-[#FBFCFE] p-2">{editing ? <label className="sg-field"><input aria-label={`${lane.name} configuration`} maxLength={80} value={String(lane.hwConfiguration ?? "Main")} onChange={e => update(lane, draft => {
            if (isPrimaryHw(lane) && e.target.value.trim().toLowerCase() === "main") delete draft.hwConfiguration;
            else draft.hwConfiguration = e.target.value;
          })} /></label> : String(lane.hwConfiguration ?? "Main")}</td>}
          {domain === "SW" && basis === "POR" && <>
            <td rowSpan={3} className="sticky left-0 z-10 w-36 min-w-36 max-w-36 border-b border-r border-black/[0.06] bg-[#FBFCFE] p-2 align-middle text-[#354158]">{editing ? <AppleMultiSelect ariaLabel={`${lane.name} SW PD`} emptyLabel="Select SW PD" values={lane.swPd as string[]} options={SW_PD.map(value => ({ value, label: value }))} onChange={values => update(lane, draft => { draft.swPd = values; draft.name = swLaneName(snapshot!.category, String(draft.swRegion), values); })} /> : (lane.swPd as string[]).join("+")}</td>
            <td rowSpan={3} className="sticky left-36 z-10 w-36 min-w-36 max-w-36 border-b border-r border-black/[0.06] bg-[#FBFCFE] p-3 align-middle text-[#354158]">{editing ? <div className="space-y-2"><AppleSelect ariaLabel={`${lane.name} region`} value={String(lane.swRegion)} options={SW_REGIONS.map(value => ({ value, label: value }))} onChange={value => update(lane, draft => { draft.swRegion = value; draft.name = swLaneName(snapshot!.category, value, draft.swPd as string[]); })} /></div> : String(lane.swRegion)}</td>
          </>}
          <th className={`sticky ${planColumnLeft} z-10 border-b border-r border-black/[0.06] bg-[#FBFCFE] p-3`}>{basis}</th>{points.map(column => {
          const point = visiblePoints(lane).find(point => fieldKey(point) === fieldKey(column));
          if (!point) return <td key={fieldKey(column)} className="border-b border-r border-black/[0.06] p-2">—</td>;
          const gap = milestoneGap(point);
          const property = basis === "POR" ? "date" : "cwvDate";
          return <td key={String(point.id)} className="border-b border-r border-black/[0.06] p-2">{basis === "Gap" ? gap === null ? "—" : <span className={`rounded-md px-2 py-1 ${gap > 0 ? "bg-[#FFE9E7] text-[#B34D51]" : "bg-[#EAF8F0] text-[#39765A]"}`}>{signedGap(gap)}</span> : editing ? <AppleDatePicker clearable ariaLabel={`${lane.name} ${point.name} ${basis}`} value={point[property] ?? ""} onChange={date => update(lane, draft => { draft.milestones.find(item => sameId(item.id, point.id))![property] = date || null; })} /> : point[property] || "—"}</td>;
        })}</tr>)}</tbody>)}</table></div>
        {!points.length && <p className="p-5 text-[12px] text-[#8794AA]">No fields selected. {editing ? "Choose Fields to add standard milestones." : "Choose Edit to customize this schedule."}</p>}
      </section>;
    })}
  </div>;
});
