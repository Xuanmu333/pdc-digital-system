"use client";

import { useRef, useState } from "react";
import ApplePopover from "./ApplePopover";

type Field = { id: string; name: string };
type Review = { scope: string; before: Field[]; after: Field[] };

export default function StandardsSyncButton({ disabled, busy, label, reviews, onConfirm }: {
  disabled: boolean; busy: boolean; label: string; reviews: Review[]; onConfirm: () => void;
}) {
  const anchor = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false);
  function back() { setOpen(false); anchor.current?.focus(); }
  return <>
    <button type="button" ref={anchor} className="sg-library-save" aria-haspopup="dialog" aria-expanded={open} disabled={disabled} onClick={() => setOpen(true)}>{busy ? "Syncing…" : label}</button>
    <ApplePopover open={open && !disabled} anchorRef={anchor} onClose={() => setOpen(false)} ariaLabel="Review standard field changes" width={400} className="p-4 text-sm text-slate-700">
      <h3 className="font-semibold text-slate-900">Save and sync to system?</h3>
      <p className="my-2 text-xs">Nothing has been written yet. Confirm to apply these shared standards.</p>
      <div className="max-h-[30vh] space-y-2 overflow-y-auto">
        {reviews.map(({scope,before,after})=>{
          const added=after.filter(x=>!before.some(y=>y.id===x.id)), removed=before.filter(x=>!after.some(y=>y.id===x.id));
          return <div key={scope} className="rounded-lg bg-slate-50 px-3 py-2 text-xs"><strong>{scope}</strong>
            {added.length>0&&<p className="mt-1 break-words">Add ({added.length}): {added.map(x=>x.name).join(", ")}</p>}
            {removed.length>0&&<p className="mt-1 break-words text-red-700">Remove ({removed.length}): {removed.map(x=>x.name).join(", ")}</p>}
            {!added.length&&!removed.length&&<p className="mt-1">Sync field settings and order.</p>}
          </div>;
        })}
      </div>
      <div className="mt-3 flex justify-end gap-2"><button type="button" autoFocus className="sg-library-cancel" onClick={back}>Back to editing</button><button type="button" className="sg-library-save" onClick={()=>{back();onConfirm();}}>Confirm and sync</button></div>
    </ApplePopover>
  </>;
}
