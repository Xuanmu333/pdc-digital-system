"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowSquareOut, CaretRight, Check, CheckCircle, MagnifyingGlass, Warning, X } from "@phosphor-icons/react";
import AppleSelect from "@/components/AppleSelect";
import { COMMENT_FIELDS, HEALTH_FIELDS, MANUFACTURE_SOURCE_ID, filterManufactureReports, manufactureReportForWeek, issueCounts, type ManufactureData, type ManufactureIssue, type ManufactureReport } from "@/lib/manufacture-issues";
import "./ManufactureIssueWorkspace.css";

const source = `https://docs.google.com/spreadsheets/d/${MANUFACTURE_SOURCE_ID}/edit`;
const display = (value?: string) => value || "—";
const options = (values: string[], all: string) => [{ value: "", label: all }, ...[...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(value => ({ value, label: value }))];
type IssueRow = { issue: ManufactureIssue; report?: ManufactureReport };

function HealthRisk({ value }: { value?: string }) {
  const labels: Record<string, string> = { "1": "Low risk", "2": "Medium risk", "3": "High risk" };
  const label = labels[value ?? ""];
  const Icon = value === "1" ? CheckCircle : Warning;
  return <span className="mi-neutral-badge mi-health-risk" data-risk={value} role="img" aria-label={label ?? "Risk not classified"}>{label ? <Icon size={16} weight="regular" aria-hidden="true" /> : "—"}</span>;
}

function Status({ value }: { value: string }) {
  const tone = ["close", "closed"].includes(value.toLowerCase()) ? "closed" : value.toLowerCase() === "open" ? "open" : value.toLowerCase() === "ongoing" ? "ongoing" : "";
  return <span className={`mi-status ${tone}`}>{value || "Not specified"}</span>;
}

function IssueTable({ rows, onOpen }: { rows: IssueRow[]; onOpen: (row: IssueRow) => void }) {
  if (!rows.length) return <div className="mi-empty">No issues match this view.</div>;
  return <div className="mi-table-scroll"><table className="mi-table mi-issues"><thead><tr>
    <th>Project / Report</th><th>Station</th><th>Issue description</th><th>Type</th><th>F/R</th><th>Owner</th><th>Risk level</th><th>Status</th>
  </tr></thead><tbody>{rows.map(row => <tr key={row.issue.key}>
    <td><strong>{row.report?.values.Project || `Report ${row.issue.reportId || "—"}`}</strong><small>{row.report?.week || row.issue.linkProblem}</small></td>
    <td>{display(row.issue.values.Station)}</td>
    <td><button className="mi-issue-title" onClick={() => onOpen(row)}>{display(row.issue.values["Issue Description"])}</button></td>
    <td>{display(row.issue.values.Type)}</td><td className="mi-raw-value">{display(row.issue.values["F/R"])}</td><td>{display(row.issue.values.Owner)}</td>
    <td><span className="mi-neutral-badge" data-severity={row.issue.values["Risk Level"]}>{display(row.issue.values["Risk Level"])}</span></td><td><Status value={row.issue.values.Status} /></td>
  </tr>)}</tbody></table></div>;
}

function IssueDrawer({ row, onClose }: { row: IssueRow; onClose: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    function key(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab") return;
      const elements = [...(panel.current?.querySelectorAll<HTMLElement>('button, a[href], [tabindex="0"]') ?? [])];
      if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0]?.focus(); }
    }
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); if (previous?.isConnected) previous.focus(); };
  }, [onClose]);
  return createPortal(<motion.div className="mi-drawer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
    <motion.aside ref={panel} role="dialog" aria-modal="true" aria-labelledby="mi-issue-heading" className="mi-drawer" initial={{ x: reduced ? 0 : "100%" }} animate={{ x: 0 }} exit={{ x: reduced ? 0 : "100%" }} transition={{ type: "spring", bounce: 0, duration: 0.3 }} onClick={event => event.stopPropagation()}>
      <header><div><p className="mi-eyebrow">TOP ISSUES</p><h2 id="mi-issue-heading">{row.report?.values.Project || "Unlinked issue"}</h2><small>{row.report?.week || row.issue.linkProblem} · Report ID {display(row.issue.reportId)}</small></div><button ref={close} className="mi-icon" aria-label="Close issue details" onClick={onClose}><X size={20} /></button></header>
      <div className="mi-drawer-body"><div className="mi-issue-meta"><Status value={row.issue.values.Status} /><span className="mi-neutral-badge" data-severity={row.issue.values["Risk Level"]}>{display(row.issue.values["Risk Level"])}</span><span>{display(row.issue.values.Station)} · {display(row.issue.values.Type)}</span></div>
        <h3 className="mi-description">{display(row.issue.values["Issue Description"])}</h3>
        {["F/R", "Root Cause", "Action", "Owner"].map(field => <section key={field}><h4>{field}</h4><p>{display(row.issue.values[field])}</p></section>)}
      </div>
    </motion.aside>
  </motion.div>, document.body);
}

function ReportDetail({ report, onBack, onIssue }: { report: ManufactureReport; onBack: () => void; onIssue: (row: IssueRow) => void }) {
  return <div className="mi-report-detail">
    <div className="mi-detail-heading"><div><button className="mi-back" onClick={onBack}><ArrowLeft size={15} /> Weekly overview</button><h2>{report.values.Project}</h2><p>{display(report.values.Series)} · {display(report.values.Phase)}</p></div></div>
    <section className="mi-panel"><div className="mi-panel-heading"><h3>Weekly status</h3><span>{report.values.Week}</span></div><div className="mi-health-notes">{HEALTH_FIELDS.map((field, index) => <article key={field}><div><h4>{field}</h4><HealthRisk value={report.values[field]} /></div><p>{display(report.values[COMMENT_FIELDS[index]])}</p></article>)}</div></section>
    <div className="mi-detail-grid"><section className="mi-panel"><div className="mi-panel-heading"><h3>Build progress</h3><span>This report only</span></div><table className="mi-table"><thead><tr><th>Build</th><th>Plan</th><th>Actual</th></tr></thead><tbody>{["SMT", "LDA", "BE"].map(stage => <tr key={stage}><td><strong>{stage}</strong></td><td>{display(report.values[`${stage}_Plan`])}</td><td>{display(report.values[`${stage}_Actual`])}</td></tr>)}</tbody></table></section>
      <section className="mi-panel"><div className="mi-panel-heading"><h3>Milestones</h3><span>Source dates</span></div><table className="mi-table"><thead><tr><th>Milestone</th><th>Review</th><th>Exit</th></tr></thead><tbody>{["DVT", "PVT", "OK2R", "OK2S"].map(stage => <tr key={stage}><td><strong>{stage}</strong></td><td>{display(report.values[`${stage}_Review`])}</td><td>{display(report.values[`${stage}_Exit`])}</td></tr>)}</tbody></table></section></div>
    <section className="mi-panel"><div className="mi-panel-heading"><h3>Top issues <span className="mi-count">{report.issues.length}</span></h3><span>Linked by Report ID</span></div><IssueTable rows={report.issues.map(issue => ({ issue, report }))} onOpen={onIssue} /></section>
    <footer className="mi-report-footer"><span>Created by {display(report.values["创建者"])} · {display(report.values["创建时间"])}</span><a className="mi-source-link" href={`${source}#gid=0&range=A${report.row}:AG${report.row}`} target="_blank" rel="noopener noreferrer">Open source report <ArrowSquareOut size={15} /></a></footer>
  </div>;
}

export default function ManufactureIssueWorkspace() {
  const reduced = useReducedMotion();
  const [data, setData] = useState<ManufactureData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const requestRef = useRef<{ reload: number; week: string; promise: Promise<ManufactureData> } | null>(null);
  const [requestedWeek,requestWeek]=useState(""),[selectedName,setSelectedName]=useState("");
  const [week, setWeek] = useState("");
  const [series, setSeries] = useState("");
  const [phase, setPhase] = useState("");
  const [query, setQuery] = useState("");
  const [selectedProjects, setSelectedProjects] = useState<string[] | null>(null);
  const [tab, setTab] = useState<"overview" | "report" | "issues">("overview");
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState("");
  const [risk, setRisk] = useState("");
  const [issueQuery, setIssueQuery] = useState("");
  const [drawer, setDrawer] = useState<IssueRow | null>(null);

  useEffect(() => {
    let active = true;
    // Reuse this mount's request during StrictMode effect replay; Retry starts a new read.
    if (requestRef.current?.reload !== reload || requestRef.current.week !== requestedWeek) {
      const forceRefresh=reload>0 && requestRef.current?.reload!==reload;
      requestRef.current = {
        reload, week:requestedWeek,
        promise: fetch(`/api/manufacture-issues?week=${encodeURIComponent(requestedWeek)}${forceRefresh ? "&refresh=1" : ""}`, { signal: AbortSignal.timeout(30_000), cache: "no-store" })
          .then(async response => { const body = await response.json(); if (!response.ok) throw new Error(body.error || "Unable to load reports"); return body as ManufactureData; }),
      };
    }
    requestRef.current.promise
      .then(body => { if (!active) return; setData(body); setWeek(current => body.loadedWeek ?? (body.weeks.includes(current) ? current : body.weeks[0] ?? "")); setError(""); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load reports"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload,requestedWeek]);

  const activeWeek = week || data?.weeks[0] || "";
  const allProjectNames = useMemo(() => data?.projectNames ?? [...new Set((data?.reports ?? []).map(report => report.values.Project))], [data]);
  const selectedNames = selectedProjects ?? allProjectNames;
  const projectCandidates = useMemo(() => filterManufactureReports(data?.reports ?? [], { week: activeWeek, series, phase, query, project: "" }), [data, activeWeek, series, phase, query]);
  const projectNames = useMemo(() => [...new Set(projectCandidates.map(report => report.values.Project))].sort(), [projectCandidates]);
  const reports = useMemo(() => projectCandidates.filter(report => selectedNames.includes(report.values.Project)), [projectCandidates, selectedNames]);
  const allVisibleSelected = projectNames.length > 0 && projectNames.every(name => selectedNames.includes(name));
  const reportProject = data?.reports.find(report => report.key === selected)?.values.Project || selectedName;
  const selectedReport = manufactureReportForWeek(data?.reports ?? [], selected, activeWeek) ?? data?.reports.find(r=>r.week===activeWeek && r.values.Project===selectedName);
  const issueRows: IssueRow[] = reports.flatMap(report => report.issues.map(issue => ({ issue, report })));
  const visibleIssues = issueRows.filter(({ issue }) => (!status || (issue.values.Status || "Not specified") === status) && (!risk || (issue.values["Risk Level"] || "Not specified") === risk) && (!issueQuery.trim() || Object.values(issue.values).join(" ").toLowerCase().includes(issueQuery.trim().toLowerCase())));
  const counts = issueCounts(reports.flatMap(report => report.issues));
  const issueView = tab === "issues";
  function changeScope() { setSelected("");setSelectedName(""); setStatus(""); setRisk(""); }
  function toggleFiltered() {
    setSelectedProjects(current => allVisibleSelected
      ? (current ?? allProjectNames).filter(name => !projectNames.includes(name))
      : [...new Set([...(current ?? allProjectNames), ...projectNames])]);
    changeScope();
  }
  function openReport(report: ManufactureReport) { setSelected(report.key);setSelectedName(report.values.Project); setTab("report"); }
  function refresh() { setDrawer(null); setLoading(true); setReload(value => value + 1); }
  const tabIndicator = <motion.span aria-hidden="true" className="mi-tab-indicator" layoutId="manufacture-view-active" initial={false} transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 430, damping: 42 }} />;

  return <div className="mi-shell"><div className="mi-workspace">
    <header className="mi-header">
      <motion.nav layoutScroll className="mi-tabs" aria-label="Manufacture views">
        <button aria-current={tab === "overview" ? "page" : undefined} onClick={() => setTab("overview")}>Weekly overview{tab === "overview" && tabIndicator}</button>
        <button aria-current={tab === "issues" ? "page" : undefined} onClick={() => { setTab("issues"); setStatus(""); setRisk(""); }}>Top issues{tab === "issues" && tabIndicator}</button>
        {reportProject && <button aria-current={tab === "report" ? "page" : undefined} onClick={() => setTab("report")}>{reportProject}{tab === "report" && tabIndicator}</button>}
      </motion.nav>
      {data && <label className="mi-week"><span>Report week</span><AppleSelect ariaLabel="Report week" value={activeWeek} options={data.weeks.map(value => ({ value, label: value }))} onChange={value => { if(data.loadedWeek!==undefined && value!==data.loadedWeek){setLoading(true);setData(null);setError("");requestWeek(value);}else setWeek(value); setDrawer(null); if (tab !== "report") { changeScope(); } }} /></label>}
    </header>
    {error && <div className="mi-error" role="alert">{error} {data && "Showing the last successful read."} <button disabled={loading} onClick={refresh}>Retry</button></div>}
    {!data ? <div className="mi-empty" role="status">{loading ? "Loading Weekly Report and Top issues…" : "Reports could not be loaded."}</div> : <div className="mi-body">
      {tab !== "report" && <aside className="mi-sidebar" aria-label="Project filters"><label className="mi-search"><MagnifyingGlass size={14} /><input type="search" aria-label="Search projects" placeholder="Search projects" value={query} onChange={event => { setQuery(event.target.value); changeScope(); }} /></label>
        <div className="mi-sidebar-filters">
          <AppleSelect ariaLabel="Series" value={series} options={options(data.reports.map(report => report.values.Series), "All").map(option => ({ ...option, label: `Series · ${option.label}` }))} onChange={value => { setSeries(value); changeScope(); }} />
          <AppleSelect ariaLabel="Phase" value={phase} options={options(data.reports.map(report => report.values.Phase), "All").map(option => ({ ...option, label: `Phase · ${option.label}` }))} onChange={value => { setPhase(value); changeScope(); }} />
        </div>
        <button type="button" className="mi-all-projects" disabled={!projectNames.length} onClick={toggleFiltered}>{allVisibleSelected ? `Remove filtered (${projectNames.length})` : `Select filtered (${projectNames.length})`}</button>
        <div className="mi-project-heading"><span>PROJECTS</span><span>{projectNames.filter(name => selectedNames.includes(name)).length} selected</span></div>
        <div className="mi-project-list">{projectNames.map(name => {
          const active = selectedNames.includes(name);
          const details = projectCandidates.find(report => report.values.Project === name)?.values;
          return <button type="button" className={`mi-project ${active ? "is-selected" : ""}`} aria-pressed={active} key={name} onClick={() => { setSelectedProjects(current => active ? (current ?? allProjectNames).filter(project => project !== name) : [...(current ?? allProjectNames), name]); changeScope(); }}><span className="mi-project-check" aria-hidden="true">{active && <Check size={10} weight="bold" />}</span><span className="mi-project-label"><span>{name}</span><small>{[details?.Series, details?.Phase].filter(Boolean).join(" · ") || "Uncategorized"}</small></span></button>;
        })}{!projectNames.length && <p className="mi-muted">No matching projects</p>}</div>
        <button className="mi-reset" onClick={() => { setQuery(""); setSeries(""); setPhase(""); setSelectedProjects(null); changeScope(); }}>Reset filters</button>
      </aside>}
      <main className="mi-content" key={tab === "report" ? selected : tab}>
        {tab === "report" ? selectedReport ? <ReportDetail report={selectedReport} onBack={() => setTab("overview")} onIssue={setDrawer} /> : <div className="mi-report-detail"><div className="mi-detail-heading"><div><button className="mi-back" onClick={() => setTab("overview")}><ArrowLeft size={15} /> Weekly overview</button><h2>{reportProject}</h2></div></div><div className="mi-empty" role="status">No report for {reportProject} in {activeWeek}. Choose another report week.</div></div> : <>
          <div className="mi-summary">{[["Projects", reports.length], ["Top issues", counts.total], ["Open", counts.open], ["Ongoing", counts.ongoing], ["Closed", counts.closed]].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>
          {issueView ? <section className="mi-panel"><div className="mi-panel-heading"><div><h2>Top issues</h2><p>Issue snapshots linked to the selected reports</p></div><span>{visibleIssues.length} rows</span></div>
            <div className="mi-issue-filters"><label className="mi-search"><MagnifyingGlass size={16} /><input aria-label="Search issues" placeholder="Search issue, owner, action…" value={issueQuery} onChange={event => setIssueQuery(event.target.value)} /></label><AppleSelect ariaLabel="Issue status" value={status} options={options(issueRows.map(({ issue }) => issue.values.Status || "Not specified"), "All statuses")} onChange={setStatus} /><AppleSelect ariaLabel="Risk level" value={risk} options={options(issueRows.map(({ issue }) => issue.values["Risk Level"] || "Not specified"), "All risk levels")} onChange={setRisk} /></div><IssueTable rows={visibleIssues} onOpen={setDrawer} />
          </section> : <section className="mi-panel"><div className="mi-panel-heading"><div><h2>Project reports</h2><p>Select a project report to see comments, build progress and linked issues.</p></div><span>{reports.length} reports</span></div>
            {!reports.length ? <div className="mi-empty">No reports match these filters.</div> : <div className="mi-table-scroll"><table className="mi-table mi-overview"><thead><tr><th>Project</th><th>Phase</th>{HEALTH_FIELDS.map(field => <th key={field}>{field}</th>)}<th>Top issues</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>{reports.map(report => <tr key={report.key}><td><button className="mi-project-link" onClick={() => openReport(report)}>{report.values.Project || "Unnamed project"}</button><small>{display(report.values.Series)}</small></td><td>{display(report.values.Phase)}</td>{HEALTH_FIELDS.map(field => <td key={field}><HealthRisk value={report.values[field]} /></td>)}<td>{report.issues.length}</td><td><button className="mi-icon" aria-label={`View ${report.values.Project} report`} onClick={() => openReport(report)}><CaretRight size={16} /></button></td></tr>)}</tbody></table></div>}
          </section>}
          <p className="mi-footnote">Health and risk levels retain their source values. F/R is shown as entered; missing data is not treated as zero.</p>
        </>}
      </main>
    </div>}
  </div><AnimatePresence>{drawer && <IssueDrawer row={drawer} onClose={() => setDrawer(null)} />}</AnimatePresence></div>;
}
