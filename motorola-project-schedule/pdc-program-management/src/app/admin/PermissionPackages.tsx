"use client";

import { useEffect, useState } from "react";
import { Eye, EyeSlash } from "@phosphor-icons/react";
import AppleMultiSelect from "@/components/AppleMultiSelect";
import AppleSelect from "@/components/AppleSelect";
import { ACCESS_PAGES, availablePermissions, type AccessPermission } from "@/lib/access-pages";
import type { PackageScope, PermissionPackage } from "@/lib/approval-packages";

const endpoint = "/api/admin/permission-packages";
const pageOptions = ACCESS_PAGES.map(p => ({ value: p.id, label: p.label }));
const field = "h-10 w-full rounded-xl border border-black/[0.09] bg-white px-3 text-sm";
const primary = "rounded-xl bg-[#0B1220] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40";

export default function PermissionPackages() {
  const [packages, setPackages] = useState<PermissionPackage[]>([]);
  const [id, setId] = useState("");
  const [mode, setMode] = useState<"browse"|"create"|"edit">("browse");
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<PackageScope[]>([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch(endpoint, { cache: "no-store" }), body = await res.json();
      if (!res.ok) throw new Error(body.error);
      if (alive) { setPackages(body.packages); setReady(true); }
    })().catch(() => { if (alive) setError("Could not load permission packages. Please retry."); });
    return () => { alive = false; };
  }, [retry]);
  function begin(pkg?: PermissionPackage) {
    setName(pkg?.name ?? ""); setScopes(pkg?.scopes ?? []); setId(pkg?.id ?? "");
    setMode(pkg ? "edit" : "create"); setNotice(""); setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "browse" || busy) return;
    setBusy(true); setNotice(""); setError("");
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: mode === "edit" ? "update" : "create", id, name, scopes }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Unable to save.");
      setPackages(prev => mode === "edit" ? prev.map(p => p.id === body.package.id ? body.package : p) : [...prev, body.package]);
      setId(body.package.id); setMode("browse"); setNotice("Package saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to save."); }
    finally { setBusy(false); }
  }
  async function toggle(pkg: PermissionPackage) {
    setBusy(true); setError(""); setNotice("");
    try {
      const res = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pkg.id, published: !pkg.published }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Unable to change visibility.");
      setPackages(prev => prev.map(p => p.id === pkg.id ? { ...p, published: body.published } : p));
      setNotice(body.published ? "Package shown on homepage." : "Package hidden from homepage.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to change visibility."); }
    finally { setBusy(false); }
  }
  return <section aria-label="Permission packages" className="mt-5 border-y border-black/[0.06] py-4">
    <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold">Permission packages</h2><p className="mt-1 text-xs text-[#68768B]">Select a package to edit its permissions. Shown packages can be requested on the homepage.</p></div>
      {ready && <button type="button" disabled={busy} onClick={() => { if (mode === "browse") begin(); else { setMode("browse"); setError(""); setNotice(""); } }} className="shrink-0 rounded-xl bg-[#F2F5FA] px-4 py-2 text-xs font-medium">{mode !== "browse" ? "Cancel" : "Create package"}</button>}</div>
    {ready && mode === "browse" && <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {packages.map(pkg => <div key={pkg.id} className="flex min-h-12 items-center justify-between gap-2 rounded-xl border border-black/[0.06] bg-[#F8FAFD] px-3.5 py-2">
        <button type="button" disabled={busy} onClick={()=>begin(pkg)} aria-label={`Edit package ${pkg.name}`} className="min-w-0 flex-1 truncate py-1 text-left text-xs font-medium text-[#34425B] hover:underline">{pkg.name}</button>
        <button type="button" disabled={busy} onClick={()=>toggle(pkg)} aria-label={`${pkg.published ? "Hide" : "Show"} package ${pkg.name} in Request Access`} aria-pressed={pkg.published}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10.5px] font-semibold disabled:opacity-50 ${pkg.published ? "bg-[#E7F7EF] text-[#16835C]" : "bg-[#EEF1F6] text-[#748196]"}`}>
          {pkg.published ? <Eye size={14} weight="bold"/> : <EyeSlash size={14} weight="bold"/>}{pkg.published ? "Shown" : "Hidden"}</button>
      </div>)}
      {!packages.length && <p className="text-xs text-[#8290A6]">No permission packages yet.</p>}
    </div>}
    {ready && mode !== "browse" && <form onSubmit={submit} className="mt-4">
      <fieldset disabled={busy} className="space-y-4">
        <h3 className="text-sm font-semibold">{mode === "edit" ? "Edit package" : "Create package"}</h3>
          <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1.5 text-xs font-medium">Package name<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} className={field} placeholder="e.g. TPM onboarding" /></label>
            <div className="grid gap-1.5 text-xs font-medium">Included pages<AppleMultiSelect ariaLabel="Included pages" emptyLabel="Choose pages" values={scopes.map(s => s.page)} options={pageOptions} onChange={ids => setScopes(ids.map(page => scopes.find(s => s.page === page) ?? { page, permission: availablePermissions(page)[0] }))} /></div></div>
          {scopes.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{scopes.map(s => <div key={s.page} className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F9FC] px-3 py-2 text-xs"><span>{pageOptions.find(p => p.value === s.page)?.label}</span><AppleSelect value={s.permission} ariaLabel={`Level for ${s.page}`} className="h-8" options={availablePermissions(s.page).map(value => ({ value, label: value === "edit" ? "Edit" : "View" }))} onChange={value => setScopes(scopes.map(i => i.page === s.page ? { ...i, permission: value as AccessPermission } : i))} /></div>)}</div>}
          <button className={primary} disabled={!name.trim() || !scopes.length || busy}>Save package</button>
      </fieldset>
    </form>}
    {!ready && !error && <p role="status" className="mt-3 text-xs">Loading packages…</p>}
    {error && <p role="alert" className="mt-3 text-xs text-[#B4232A]">{error} {!ready && <button type="button" className="underline" onClick={()=>{setError(""); setRetry(n=>n+1);}}>Retry</button>}</p>}
    {notice && <p role="status" className="mt-3 text-xs text-[#40506B]">{notice}</p>}
  </section>;
}
