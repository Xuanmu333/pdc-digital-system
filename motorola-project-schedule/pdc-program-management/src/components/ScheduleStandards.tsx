"use client";

import { useEffect, useState, type PointerEvent } from "react";
import StandardsSyncButton from "./StandardsSyncButton";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowDown, ArrowUp, DotsSixVertical, Plus, Trash } from "@phosphor-icons/react";
import { STANDARD_CATEGORIES, validateStandardFields, type StandardCatalog, type StandardCategory, type StandardFields } from "@/lib/standard-milestone-library";
import type { ProjectPhase } from "@/lib/schedule-dashboard";
import { defaultOverviewPhase, fieldOverviewPhase } from "@/lib/project-overview-phase";

type Snapshot = { fields: StandardFields; catalog: StandardCatalog; version: number };
type Entry = { id: string; name: string; overviewPhase?: ProjectPhase | null };
type Draft = Record<StandardCategory, Entry[]>;
const toDraft = (catalog: StandardCatalog) => Object.fromEntries(STANDARD_CATEGORIES.map(category =>
  [category, catalog[category].filter(field => !field.retired).map(field => ({ id: field.id, name: field.name, ...(category === "Main" ? { overviewPhase: fieldOverviewPhase(field) } : {}) }))])) as Draft;
const toFields = (draft: Draft) => Object.fromEntries(STANDARD_CATEGORIES.map(category =>
  [category, draft[category].map(entry => entry.name)])) as StandardFields;

function FieldRow({ entry, index, count, disabled, onName, onMove, onDelete, onPhase }: {
  entry: Entry; index: number; count: number; disabled: boolean;
  onName: (name: string) => void; onMove: (offset: number) => void; onDelete: () => void;
  onPhase?: (phase: ProjectPhase | null) => void;
}) {
  const controls = useDragControls();
  return <Reorder.Item value={entry} dragListener={false} dragControls={controls} className={onPhase ? "sg-library-row sg-library-main-grid" : "sg-library-row"}>
    <button type="button" aria-label={`Drag ${entry.name || `field ${index + 1}`}`} className="sg-library-grip" disabled={disabled} onPointerDown={(event: PointerEvent<HTMLButtonElement>) => { if (!disabled) controls.start(event); }}><DotsSixVertical size={17} /></button>
    <span className="sg-library-index">{String(index + 1).padStart(2, "0")}</span>
    <input aria-label={`Field ${index + 1}`} value={entry.name} maxLength={150} disabled={disabled} onChange={event => onName(event.target.value)} />
    {onPhase && <input aria-label={`${entry.name} Overview stage`} value={entry.overviewPhase ?? ""} disabled={disabled} maxLength={80} placeholder="Not counted" onChange={event => onPhase(event.target.value || null)} />}
    <button type="button" className="sg-library-row-action" aria-label={`Move ${entry.name} up`} disabled={disabled || index === 0} onClick={() => onMove(-1)}><ArrowUp size={15} /></button>
    <button type="button" className="sg-library-row-action" aria-label={`Move ${entry.name} down`} disabled={disabled || index === count - 1} onClick={() => onMove(1)}><ArrowDown size={15} /></button>
    <button type="button" className="sg-library-row-action is-delete apple-tooltip-trigger" data-tooltip="Remove from draft" aria-label={`Delete ${entry.name}`} disabled={disabled} onClick={onDelete}><Trash size={15} /></button>
  </Reorder.Item>;
}

export default function ScheduleStandards() {
  const [canEdit, setCanEdit] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [category, setCategory] = useState<StandardCategory>("Main");
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = !!snapshot && !!draft && JSON.stringify(draft) !== JSON.stringify(toDraft(snapshot.catalog));

  async function load(signal?: AbortSignal) {
    try {
      const response = await fetch("/api/schedule-standard-fields", { cache: "no-store", signal });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to load standard fields.");
      if (signal?.aborted) return;
      const next = { fields: validateStandardFields(body.fields), catalog: body.catalog as StandardCatalog, version: Number(body.version) };
      setCanEdit(body.canEdit === true); setSnapshot(next); setDraft(toDraft(next.catalog));
    } catch (failure) { if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "Unable to load standard fields."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }

  useEffect(() => {
    const ctrl = new AbortController();
    void Promise.resolve().then(() => { if (!ctrl.signal.aborted) return load(ctrl.signal); });
    return () => ctrl.abort();
  }, []);

  function reload() {
    setCanEdit(false); setLoading(true); setError(""); setSnapshot(null); setDraft(null);
    void load();
  }

  function changeEntries(update: (entries: Entry[]) => Entry[]) {
    if (!canEdit || saving) return;
    setDraft(current => current ? { ...current, [category]: update(current[category]) } : current);
    setError("");
  }
  function move(index: number, offset: number) {
    changeEntries(entries => {
      const next = [...entries], target = index + offset;
      if (target < 0 || target >= next.length) return next;
      next.splice(target, 0, ...next.splice(index, 1));
      return next;
    });
  }
  function add() {
    const name = newName.trim(); if (!name) return;
    changeEntries(entries => [...entries, { id: crypto.randomUUID(), name, ...(category === "Main" ? { overviewPhase: defaultOverviewPhase(name) } : {}) }]);
    setNewName("");
  }
  async function save() {
    if (!snapshot || !draft || !canEdit || saving) return;
    let fields: StandardFields;
    try { fields = validateStandardFields(toFields(draft)); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Check field names before saving."); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/schedule-standard-fields", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields, identities: draft, version: snapshot.version }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Unable to save standard fields.");
      setSnapshot({ fields, catalog: body.catalog, version: body.version });
      setDraft(toDraft(body.catalog));
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save standard fields."); }
    finally { setSaving(false); }
  }

  return <section aria-labelledby="sg-library-title" className="sg-library-inline overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
        <header className="p-5"><h2 id="sg-library-title" className="font-semibold">Schedule standards</h2><p className="text-sm text-slate-500">Shared schedule milestones and Overview stages.</p></header>
        <nav className="sg-library-tabs" aria-label="Standard field categories">{STANDARD_CATEGORIES.map(item => <button key={item} type="button" aria-current={category === item ? "page" : undefined} className={category === item ? "is-active" : ""} onClick={() => { setCategory(item); setNewName(""); setError(""); }}>{item}<span>{draft?.[item].length ?? 0}</span></button>)}</nav>
        <div className="sg-library-scroll max-h-[42vh]">{loading ? <p className="sg-library-state">Loading shared fields…</p> : draft ? <Reorder.Group as="div" axis="y" values={draft[category]} onReorder={entries => changeEntries(() => entries)} className="sg-library-list">
          {category === "Main" && <><p className="sg-library-phase-hint">Type a stage name for each milestone. Matching names share one Overview column; changing a name affects only this milestone. Leave blank to exclude it. Overview uses the last selected milestone with a CWV date; with no CWV dates, projects stay in Evaluation.</p>
            <div className="sg-library-main-grid sg-library-column-headings" aria-hidden="true"><span>Milestone name</span><span>Overview stage</span></div>
          </>}
          {draft[category].map((entry, index) => <FieldRow key={entry.id} entry={entry} index={index} count={draft[category].length} disabled={!canEdit || saving} onName={name => changeEntries(entries => entries.map(item => item.id === entry.id ? { ...item, name } : item))} onPhase={category === "Main" ? overviewPhase => changeEntries(entries => entries.map(item => item.id === entry.id ? { ...item, overviewPhase } : item)) : undefined} onMove={offset => move(index, offset)} onDelete={() => changeEntries(entries => entries.filter(item => item.id !== entry.id))} />)}
          {!draft[category].length && <p className="sg-library-state">No fields in {category}. Add one below.</p>}
        </Reorder.Group> : <p className="sg-library-state">Shared fields could not be loaded.</p>}</div>
        <footer className="sg-library-footer">
          {canEdit && draft && <form onSubmit={event => { event.preventDefault(); add(); }} className="sg-library-add"><input aria-label={`New ${category} field`} placeholder={`Add ${category} field…`} maxLength={150} value={newName} disabled={saving} onChange={event => setNewName(event.target.value)} /><button type="submit" disabled={!newName.trim() || saving}><Plus size={15} />Add</button></form>}
          {error && <div className="sg-library-error" role="alert">{error}{!dirty && <button type="button" onClick={() => void reload()}>Retry</button>}{dirty && error.includes("newer") && <button type="button" onClick={() => void reload()}>Reload latest</button>}</div>}
          <div className="sg-library-actions"><span>{canEdit ? "Names and order sync across schedules. New fields stay optional. Removed fields retain their historical dates." : "Read-only. Only super administrators can modify standard fields."}</span>{canEdit && dirty && snapshot && <button type="button" disabled={saving} onClick={() => { setDraft(toDraft(snapshot.catalog)); setNewName(""); setError(""); }} className="sg-library-cancel">Cancel</button>}{canEdit && snapshot && draft && <StandardsSyncButton disabled={loading || saving || !!newName.trim()} busy={saving} label={dirty?"Save and sync":"Sync schedules"} reviews={STANDARD_CATEGORIES.map(scope=>({scope,before:toDraft(snapshot.catalog)[scope],after:draft[scope]})).filter(r=>!dirty||JSON.stringify(r.before)!==JSON.stringify(r.after))} onConfirm={save}/>}</div>
        </footer>
  </section>;
}
