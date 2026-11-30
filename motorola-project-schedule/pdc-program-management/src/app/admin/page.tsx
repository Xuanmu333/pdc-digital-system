"use client";

import AppleSelect from "@/components/AppleSelect";
import { AdminRoleContext } from "@/components/PageAccessGate";
import PageIntegrations from "./PageIntegrations";
import ProjectClassifications from "./ProjectClassifications";
import ProductStatusSettings from "./ProductStatusSettings";
import TablePagination from "@/components/TablePagination";
import PermissionPackages from "./PermissionPackages";
import { approvalKey } from "@/lib/approval-packages";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeSlash, ShieldCheck, UserGear } from "@phosphor-icons/react";
import { motion, useReducedMotion } from "framer-motion";
import { ACCESS_PAGES, availablePermissions, isViewOnlyAccessPage } from "@/lib/access-pages";

type Status = "Pending" | "Approved" | "Denied";
const REQUESTS_PER_PAGE = 50;
type Role = "super_admin" | "admin" | "user";
interface RequestRow {
  row: number; requestId: string; timestamp: string; name: string; email: string; department: string;
  reason: string; status: Status; page: string; permission: "view" | "edit";
  role: Role; reviewer: string; reviewedAt: string;
}
interface PageSetting {
  id: string;
  label: string;
  visible: boolean;
}

const pageLabels = new Map(ACCESS_PAGES.map((page) => [page.id, page.label]));
pageLabels.set("resource", "Resource · Legacy (all groups)");
const permissionLabel = (page: string, permission: "view" | "edit") => !isViewOnlyAccessPage(page) && permission === "edit" ? "Edit" : "View";

const sections = { approvals: "Approval center", access: "Request access", "swift-ai": "Swift AI", classifications: "Project classifications", "product-status":"Milestone & Heatmap" } as const;
type Section = keyof typeof sections;
const canOpen=(id:Section,role:Role)=>id==="approvals"||role==="super_admin"||(id==="swift-ai"&&role==="admin");
function sectionFromUrl(role:Role):Section {
  const id=typeof window==="undefined"?"":window.location.hash.slice(1);
  return Object.hasOwn(sections,id)&&canOpen(id as Section,role)?id as Section:"approvals";
}

export default function AdminPage() {
  const verifiedRole=useContext(AdminRoleContext);
  const [role, setRole] = useState<Role>(verifiedRole);
  const [section, setSection] = useState<Section>(()=>sectionFromUrl(role));
  const [visited,setVisited]=useState<Partial<Record<Section,true>>>(()=>({[section]:true}));
  const reducedMotion=useReducedMotion();
  const activate=useCallback((id:Section)=>{
    setSection(id);setVisited(v=>v[id]?v:{...v,[id]:true});
  },[]);
  useEffect(() => {
    const select = () => {
      activate(sectionFromUrl(role));
    };
    select(); window.addEventListener("hashchange", select);window.addEventListener("popstate",select);
    return () => {window.removeEventListener("hashchange", select);window.removeEventListener("popstate",select);};
  }, [activate,role]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [status, setStatus] = useState<Status | "All">("Pending");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const tableScroll = useRef<HTMLDivElement>(null);
  const [busyRow, setBusyRow] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [editing, setEditing] = useState<RequestRow | null>(null);
  const [editPage, setEditPage] = useState("");
  const [editPermission, setEditPermission] = useState<"view" | "edit">("view");
  const [pageSettings, setPageSettings] = useState<PageSetting[]>([]);
  const [busyPage, setBusyPage] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/access-requests", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Unable to load requests");
    setRequests(payload.requests);
    setRole(payload.role);
    setError(payload.warning || "");
  }, []);

  useEffect(() => {
    fetch("/api/admin/access-requests", { cache: "no-store" })
      .then(async (response) => ({ response, payload: await response.json() }))
      .then(({ response, payload }) => {
        if (!response.ok) throw new Error(payload.error || "Unable to load requests");
        setRequests(payload.requests);
        setRole(payload.role);
        setError(payload.warning || "");
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (role !== "super_admin" || !visited.access) return;
    fetch("/api/admin/access-pages", { cache: "no-store" })
      .then(async (response) => ({ response, payload: await response.json() }))
      .then(({ response, payload }) => {
        if (!response.ok) throw new Error(payload.error || "Unable to load page settings");
        setPageSettings(payload.pages);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Unable to load page settings"));
  }, [role, visited.access]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busyRow === null) setEditing(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busyRow, editing]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return requests.filter((item) =>
      (status === "All" || item.status === status) &&
      (!needle || [item.name, item.email, item.department, item.page, pageLabels.get(item.page) ?? ""].some((value) => value.toLowerCase().includes(needle))),
    );
  }, [query, requests, status]);
  const pages = Math.max(1, Math.ceil(visible.length / REQUESTS_PER_PAGE));
  const current = Math.min(page, pages);
  const pageRows = visible.slice((current - 1) * REQUESTS_PER_PAGE, current * REQUESTS_PER_PAGE);
  useEffect(() => { if (tableScroll.current) tableScroll.current.scrollTop = 0; }, [current, query, status]);
  function changePage(next: number) {
    setPage(next); setSelected([]); setNotice("");
  }
  const selectable = pageRows.filter(item => item.status === "Pending" && availablePermissions(item.page).includes(item.permission) && (item.role !== "admin" || role === "super_admin")).map(approvalKey);
  const selectableSet = new Set(selectable);
  const picked = new Set(selected);
  const active = selectable.filter(key => picked.has(key));
  async function bulkApprove() {
    if (!active.length || bulkBusy) return;
    setBulkBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/access-requests", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "approveSelected", keys: active }) });
      const payload = await response.json();
      if (!response.ok) {
        if (response.status === 409) { setSelected([]); await load(); }
        throw new Error(payload.error || "Approval failed");
      }
      setSelected([]); setNotice(`${payload.count} request(s) approved.`);
      window.dispatchEvent(new Event("access-requests-updated"));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Approval failed"); }
    finally { setBulkBusy(false); }
  }

  const administrators = useMemo(() => [...new Set(
    requests.filter((item) => item.role === "admin" && item.status === "Approved").map((item) => item.email),
  )], [requests]);

  async function review(row: number, action: "approve" | "deny") {
    setBusyRow(row); setError("");
    try {
      const response = await fetch("/api/admin/access-requests", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row, action }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Review failed");
      await load();
      window.dispatchEvent(new Event("access-requests-updated"));
    } catch (e) { setError(e instanceof Error ? e.message : "Review failed"); }
    finally { setBusyRow(null); }
  }

  function openPermissionEditor(item: RequestRow) {
    setError("");
    setEditing(item);
    setEditPage(item.page);
    setEditPermission(availablePermissions(item.page).includes(item.permission) ? item.permission : availablePermissions(item.page)[0]);
  }

  async function savePermission(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setBusyRow(editing.row); setError("");
    try {
      const response = await fetch("/api/admin/access-requests", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row: editing.row, action: "update", page: editPage, permission: editPermission }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Permission update failed");
      setEditing(null);
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Permission update failed"); }
    finally { setBusyRow(null); }
  }

  async function updateAdministrator(email: string, enabled: boolean) {
    setError("");
    const response = await fetch("/api/admin/roles", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, enabled }),
    });
    const payload = await response.json();
    if (!response.ok) { setError(payload.error || "Unable to grant administrator role"); return; }
    setAdminEmail(""); await load();
  }

  async function grantAdmin(event: React.FormEvent) {
    event.preventDefault();
    await updateAdministrator(adminEmail, true);
  }

  async function setPageVisibility(page: PageSetting, visible: boolean) {
    setBusyPage(page.id);
    setError("");
    try {
      const response = await fetch("/api/admin/access-pages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: page.id, visible }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to save page setting");
      setPageSettings((current) => current.map((item) => item.id === page.id ? { ...item, visible } : item));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save page setting");
    } finally {
      setBusyPage("");
    }
  }

  return (
    <div className="flex h-[calc(100dvh-72px)] flex-col overflow-hidden bg-[#fafafa] px-5 py-4 sm:px-8 lg:px-10">
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_16px_48px_-20px_rgba(15,23,42,0.10)]">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 pt-2 sm:px-7">
          <nav aria-label="Administration sections" className="flex min-w-0 gap-1 overflow-x-auto">{(Object.entries(sections) as [Section,string][]).filter(([id]) => canOpen(id,role)).map(([id,label]) =>
            <a key={id} href={"#"+id} aria-current={section===id?"page":undefined}
              onClick={e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;e.preventDefault();if(section!==id){activate(id);window.history.pushState(null,"","#"+id);}}}
              className={`relative whitespace-nowrap px-3 py-2.5 text-sm font-medium transition-colors ${section===id?"text-slate-900":"text-slate-500 hover:text-slate-800"}`}>
              {label}{section===id&&<motion.span aria-hidden="true" layoutId="admin-section-active" transition={reducedMotion?{duration:0}:{type:"spring",bounce:0,duration:0.32}} className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-[#0066FF]"/>}</a>)}</nav>
          {role !== "user" && <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-slate-500"><ShieldCheck size={16}/>{role === "super_admin" ? "Super administrator" : "Administrator"}</span>}
        </header>
        {error && <p role="alert" className="mx-5 mt-3 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
        <section className={section==="approvals"?"flex min-h-0 flex-1 flex-col overflow-hidden":"hidden"}>
        <div className="flex flex-col gap-3 border-b border-black/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex rounded-xl bg-[#F2F5FA] p-1">
            {(["Pending", "Approved", "Denied", "All"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => { setStatus(item); changePage(1); }}
                className={`relative rounded-lg px-3.5 py-2 text-[12px] font-medium transition-colors active:scale-[0.97] ${status === item ? "text-[#0B1220]" : "text-[#7A88A0] hover:text-[#33415C]"}`}
              >
                {status === item && (
                  <motion.span
                    layoutId="admin-status-active"
                    transition={{ type: "spring", bounce: 0, duration: 0.34 }}
                    className="absolute inset-0 rounded-lg border border-black/[0.06] bg-white shadow-sm"
                  />
                )}
                <span className="relative">{item}</span>
              </button>
            ))}
          </div>
          <input value={query} onChange={(e) => { setQuery(e.target.value); changePage(1); }} placeholder="Search name, email or page" className="h-10 w-full rounded-xl border border-black/[0.08] bg-white px-3.5 text-[13px] outline-none placeholder:text-[#A4ADBD] focus:border-[#0066FF]/45 sm:w-[300px]" />
        </div>

        {notice && <p role="status" className="px-5 pt-3 text-xs text-[#40506B]">{notice}</p>}
        {active.length > 0 && <div className="flex items-center gap-3 bg-[#F5F8FD] px-5 py-2 text-xs"><strong>{active.length} selected</strong><button onClick={() => setSelected([])} disabled={bulkBusy}>Clear</button><button type="button" disabled={bulkBusy || busyRow !== null} onClick={bulkApprove} className="ml-auto rounded-lg bg-[#0B1220] px-4 py-2 font-medium text-white disabled:opacity-50">{bulkBusy ? "Approving…" : "Approve selected"}</button></div>}
        <div ref={tableScroll} className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-white"><tr className="border-b border-black/[0.06] text-[11px] uppercase tracking-[0.08em] text-[#96A0B2]">
              <th className="w-10 pl-5">{selectable.length > 0 && <input type="checkbox" aria-label="Select all visible pending requests" ref={node => { if (node) node.indeterminate = active.length > 0 && active.length < selectable.length; }} checked={active.length === selectable.length} disabled={bulkBusy} onChange={e => setSelected(e.target.checked ? selectable : [])} />}</th>
              <th className="px-5 py-3.5 font-medium">Requester</th><th className="px-4 py-3.5 font-medium">Page</th><th className="px-4 py-3.5 font-medium">Permission</th><th className="px-4 py-3.5 font-medium">Reason</th><th className="px-4 py-3.5 font-medium">Status</th><th className="px-5 py-3.5 text-right font-medium">Action</th>
            </tr></thead>
            <tbody>
              {pageRows.map((item) => (
                <tr key={item.row} className="border-b border-black/[0.05] last:border-0">
                  <td className="pl-5">{item.status === "Pending" && <input type="checkbox" aria-label={`Select ${item.email} · ${pageLabels.get(item.page) ?? item.page}`} disabled={bulkBusy || !selectableSet.has(approvalKey(item))} checked={picked.has(approvalKey(item))} onChange={e => setSelected(e.target.checked ? [...selected, approvalKey(item)] : selected.filter(key => key !== approvalKey(item)))} />}</td>
                  <td className="px-5 py-4"><p className="text-[13px] font-medium text-[#172238]">{item.name || "—"}</p><p className="mt-0.5 text-[12px] text-[#8290A6]">{item.email}</p></td>
                  <td className="px-4 py-4 text-[13px] text-[#40506B]">{item.page === "*" ? "All pages" : pageLabels.get(item.page) ?? item.page}</td>
                  <td className="px-4 py-4"><button type="button" onClick={() => openPermissionEditor(item)} aria-label={`Edit ${item.name || item.email} permission`} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold outline-none transition-[transform,box-shadow] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-[#0066FF]/35 ${item.permission === "edit" && !isViewOnlyAccessPage(item.page) ? "bg-[#0066FF]/[0.08] text-[#0758D5] hover:shadow-sm" : "bg-[#EEF1F6] text-[#53617A] hover:shadow-sm"}`}>{permissionLabel(item.page, item.permission)}</button></td>
                  <td className="max-w-[320px] px-4 py-4 text-[12px] leading-5 text-[#697890]">{item.reason || "—"}</td>
                  <td className="px-4 py-4"><span className="text-[12px] font-medium text-[#53617A]">{item.status}</span></td>
                  <td className="px-5 py-4 text-right">
                    {item.status === "Pending" ? <div className="flex justify-end gap-2">
                      <button disabled={bulkBusy || busyRow !== null} onClick={() => review(item.row, "deny")} className="rounded-lg border border-black/[0.08] px-3 py-2 text-[12px] font-medium text-[#53617A] disabled:opacity-50">Deny</button>
                      <button disabled={bulkBusy || busyRow !== null} onClick={() => review(item.row, "approve")} className="rounded-lg bg-[#0B1220] px-3 py-2 text-[12px] font-medium text-white disabled:opacity-50">Approve</button>
                    </div> : <span className="text-[11px] text-[#9AA4B4]">{item.reviewer || "Reviewed"}</span>}
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={7} className="px-5 py-14 text-center text-[13px] text-[#96A0B2]">No matching requests</td></tr>}
            </tbody>
          </table>
        </div>
        {pages > 1 && <TablePagination compact label="Access request pages" page={current} pages={pages}
          canPrevious={current > 1 && !bulkBusy && busyRow === null} canNext={current < pages && !bulkBusy && busyRow === null}
          onPrevious={() => changePage(current - 1)} onNext={() => changePage(current + 1)} />}
      </section>
        {visited["swift-ai"]&&role!=="user"&&<div hidden={section!=="swift-ai"} className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-7"><PageIntegrations/></div>}
        {visited.classifications&&role==="super_admin"&&<div hidden={section!=="classifications"} className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-7"><ProjectClassifications/></div>}
        {visited["product-status"]&&role==="super_admin"&&<div hidden={section!=="product-status"} className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-7"><ProductStatusSettings/></div>}
        {visited.access&&role==="super_admin"&&<div hidden={section!=="access"} className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-7">
      {role === "super_admin" && (
        <section className="mt-5 rounded-[24px] border border-black/[0.06] bg-white p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#0066FF]/[0.08] text-[#0066FF]"><UserGear size={21} weight="fill" /></div><div><h2 className="text-[14px] font-semibold text-[#172238]">Administrator management</h2><p className="mt-0.5 text-[12px] text-[#8290A6]">Only super administrators can grant or remove this role.</p></div></div>
            <form onSubmit={grantAdmin} className="flex w-full gap-2 sm:w-auto"><input required type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} placeholder="admin@motorola.com" className="h-10 min-w-0 flex-1 rounded-xl border border-black/[0.08] px-3 text-[13px] outline-none focus:border-[#0066FF]/45 sm:w-[260px]" /><button className="shrink-0 rounded-xl bg-[#0B1220] px-4 text-[12px] font-medium text-white">Grant admin</button></form>
          </div>
          {administrators.length > 0 && <div className="mt-4 flex flex-wrap gap-2 border-t border-black/[0.06] pt-4">
            {administrators.map((email) => <div key={email} className="flex items-center gap-2 rounded-full bg-[#F2F5FA] py-1.5 pl-3 pr-1.5 text-[12px] text-[#40506B]"><span>{email}</span><button type="button" onClick={() => updateAdministrator(email, false)} className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-[#A33A3F] shadow-sm">Remove</button></div>)}
          </div>}
        </section>
      )}

      {role === "super_admin" && <section className="mt-5 rounded-[24px] border border-black/[0.06] bg-white p-5 shadow-[0_22px_70px_-50px_rgba(11,18,32,0.24)]">
        <div>
          <h2 className="text-[14px] font-semibold text-[#172238]">Request access catalog</h2>
          <p className="mt-1 text-[12px] text-[#8290A6]">Choose which permissions appear in the homepage Request Access form.</p>
        </div>
        <PermissionPackages />
        <h3 className="mt-6 text-xs font-semibold text-[#53617A]">Individual permissions</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {pageSettings.map((page) => (
            <div key={page.id} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#F8FAFD] px-3.5 py-2.5">
              <span className="min-w-0 truncate text-[12px] font-medium text-[#34425B]">{page.label}</span>
              <button
                type="button"
                disabled={busyPage === page.id}
                onClick={() => setPageVisibility(page, !page.visible)}
                aria-label={`${page.visible ? "Hide" : "Show"} ${page.label} in Request Access`}
                aria-pressed={page.visible}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10.5px] font-semibold transition-[background-color,color,transform] active:scale-[0.97] disabled:opacity-50 ${page.visible ? "bg-[#E7F7EF] text-[#16835C]" : "bg-[#EEF1F6] text-[#748196]"}`}
              >
                {page.visible ? <Eye size={14} weight="bold" /> : <EyeSlash size={14} weight="bold" />}
                {page.visible ? "Shown" : "Hidden"}
              </button>
            </div>
          ))}
          {pageSettings.length === 0 && <p className="py-4 text-[12px] text-[#96A0B2]">No page settings available</p>}
        </div>
      </section>}

        </div>}
      </main>

      {editing && (
        <div className="fixed inset-0 z-[70] grid place-items-center px-5" role="presentation">
          <button type="button" aria-label="Close permission editor" onClick={() => busyRow === null && setEditing(null)} className="absolute inset-0 bg-[#0B1220]/35" />
          <form onSubmit={savePermission} role="dialog" aria-modal="true" aria-labelledby="permission-editor-title" className="relative w-full max-w-[460px] rounded-[22px] border border-white/60 bg-white p-6 shadow-[0_30px_90px_-28px_rgba(11,18,32,0.45)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0066FF]">Permission</p>
                <h2 id="permission-editor-title" className="mt-1.5 text-[21px] font-semibold tracking-[-0.02em] text-[#0B1220]">Edit page access</h2>
                <p className="mt-1 text-[12px] text-[#8290A6]">{editing.name || editing.email} · {editing.email}</p>
              </div>
              <button type="button" aria-label="Close" disabled={busyRow !== null} onClick={() => setEditing(null)} className="grid h-8 w-8 place-items-center rounded-full bg-[#F2F5FA] text-[19px] leading-none text-[#697890] transition-colors hover:bg-[#E8EDF5] disabled:opacity-50">&times;</button>
            </div>

            <label className="mt-5 block text-[12px] font-medium text-[#53617A]">Page
              <AppleSelect value={editPage} onChange={value => { setEditPage(value); if (availablePermissions(value).length === 1) setEditPermission(availablePermissions(value)[0]); }} disabled={busyRow !== null} ariaLabel="Page for permission editor" className="mt-2 h-11" options={[{ value: "*", label: "All pages" }, ...(editPage === "resource" ? [{ value: "resource", label: "Resource · Legacy (all groups)" }] : []),...ACCESS_PAGES.map(page => ({ value: page.id, label: `${page.group} · ${page.label}` }))]} />
            </label>

            <fieldset className="mt-4">
              <legend className="text-[12px] font-medium text-[#53617A]">Access level</legend>
              <div className={`mt-2 grid gap-2 rounded-xl bg-[#F2F5FA] p-1 ${availablePermissions(editPage).length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
                {availablePermissions(editPage).map((permission) => (
                  <button key={permission} type="button" onClick={() => setEditPermission(permission)} className={`rounded-lg px-3 py-2.5 text-[12px] font-medium transition-[background-color,color,box-shadow,transform] active:scale-[0.98] ${editPermission === permission ? "bg-white text-[#0B1220] shadow-sm" : "text-[#7A88A0] hover:text-[#40506B]"}`}>{permissionLabel(editPage, permission)}</button>
                ))}
              </div>
            </fieldset>

            {error && <p role="alert" className="mt-4 rounded-xl border border-[#E5484D]/20 bg-[#FFF4F4] px-3.5 py-2.5 text-[12px] text-[#B4232A]">{error}</p>}

            <div className="mt-6 flex justify-end gap-2">
              <button type="button" disabled={busyRow !== null} onClick={() => setEditing(null)} className="rounded-xl border border-black/[0.08] px-4 py-2.5 text-[12px] font-medium text-[#53617A] disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={busyRow !== null} className="rounded-xl bg-[#0B1220] px-4 py-2.5 text-[12px] font-medium text-white disabled:opacity-50">{busyRow === editing.row ? "Saving…" : "Save changes"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
