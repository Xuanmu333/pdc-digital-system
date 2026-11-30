export const MANUFACTURE_SOURCE_ID = "1McWwafMnK-umpFzIRykeqH_Nmpq2PM-Gl13TUmoF_o8";
export const HEALTH_FIELDS = ["Schedule", "Readiness", "Deliverable", "Quality", "Cost"] as const;
export const COMMENT_FIELDS = ["Sc_comments", "Re_comments", "De_comments", "Qu_comments", "Co_comments"] as const;
export type SheetRecord = Record<string, string>;
export type ManufactureIssue = { key: string; row: number; reportId: string; values: SheetRecord; linkProblem: string };
export type ManufactureReport = { key: string; row: number; id: string; week: string; values: SheetRecord; issues: ManufactureIssue[] };
export type ManufactureData = {
  reports: ManufactureReport[];
  unlinkedIssues: ManufactureIssue[];
  duplicateReportIds: string[];
  weeks: string[];
  fetchedAt: string;
  loadedWeek?: string;
  projectNames?: string[];
};

function records(rows: unknown[][], required: string[], sheet: string, rowNumbers?: number[]) {
  const headers = (rows[0] ?? []).map(value => String(value ?? "").trim());
  if (required.some(key => headers.filter(header => header === key).length !== 1)) {
    throw new Error(`${sheet}: missing or duplicate required columns`);
  }
  return rows.slice(1).flatMap((cells, index) => cells.some(cell => String(cell ?? "").trim()) ? [{
    row: rowNumbers?.[index] ?? index + 2,
    values: Object.fromEntries(headers.filter(Boolean).map(header => [header, String(cells[headers.indexOf(header)] ?? "").trim()])),
  }] : []);
}

// Week is supplied by the report; never infer an ISO week from its creation timestamp.
export function reportWeek(values: SheetRecord) {
  const year = values.Week?.match(/\b(20\d{2})\b/)?.[1];
  const week = (values.WeekNumber || values.Week || "").match(/(?:WK|W)\s*(\d{1,2})\b/i)?.[1];
  return year && week ? `${year} WK${week.padStart(2, "0")}` : values.Week || values.WeekNumber || "Week not specified";
}

export function parseManufactureData(weekly: unknown[][], topIssues: unknown[][], source?: {reports:number[]; issues:number[]; duplicates:Set<string>}): ManufactureData {
  const reports: ManufactureReport[] = records(weekly, ["ID", "Project", "Week", "WeekNumber", ...HEALTH_FIELDS], "Weekly Report",source?.reports)
    .map(({ row, values }) => ({ key: `report:${values.ID}:${row}`, row, id: values.ID, week: reportWeek(values), values, issues: [] }));
  const byId = new Map<string, ManufactureReport[]>();
  for (const report of reports) if (report.id) byId.set(report.id, [...(byId.get(report.id) ?? []), report]);
  const unlinkedIssues: ManufactureIssue[] = [];
  for (const { row, values } of records(topIssues, ["Report_ID", "Station", "Issue Description", "Type", "F/R", "Root Cause", "Action", "Owner", "Risk Level", "Status"], "Top issues",source?.issues)) {
    const matches = byId.get(values.Report_ID) ?? [];
    const issue: ManufactureIssue = {
      key: `issue:${row}`, row, reportId: values.Report_ID, values,
      linkProblem: !values.Report_ID ? "Missing Report_ID" : matches.length === 0 ? "Report not found" : matches.length > 1 || source?.duplicates.has(values.Report_ID) ? "Duplicate report ID" : "",
    };
    if (issue.linkProblem) unlinkedIssues.push(issue);
    else matches[0].issues.push(issue);
  }
  return {
    reports, unlinkedIssues,
    duplicateReportIds: [...byId].filter(([, rows]) => rows.length > 1).map(([id]) => id),
    weeks: [...new Set(reports.map(report => report.week))].sort((a, b) => {
      const validWeek = /^20\d{2} WK(?:0[1-9]|[1-4]\d|5[0-3])$/;
      return Number(validWeek.test(b)) - Number(validWeek.test(a)) || b.localeCompare(a, undefined, { numeric: true });
    }),
    fetchedAt: new Date().toISOString(),
  };
}

export function manufactureReportForWeek(reports: ManufactureReport[], selectedKey: string, week: string) {
  const selected = reports.find(report => report.key === selectedKey);
  if (!selected || selected.week === week) return selected;
  return reports.find(report => report.values.Project === selected.values.Project && report.week === week);
}

export function issueCounts(issues: ManufactureIssue[]) {
  return {
    total: issues.length,
    open: issues.filter(issue => issue.values.Status.toLowerCase() === "open").length,
    ongoing: issues.filter(issue => issue.values.Status.toLowerCase() === "ongoing").length,
    closed: issues.filter(issue => ["close", "closed"].includes(issue.values.Status.toLowerCase())).length,
    other: issues.filter(issue => !["open", "ongoing", "close", "closed"].includes(issue.values.Status.toLowerCase())).length,
  };
}

export function filterManufactureReports(reports: ManufactureReport[], filters: { week: string; project: string; series: string; phase: string; query: string }) {
  return reports.filter(report => (!filters.week || report.week === filters.week)
    && (!filters.project || report.values.Project === filters.project)
    && (!filters.series || report.values.Series === filters.series)
    && (!filters.phase || report.values.Phase === filters.phase)
    && (!filters.query.trim() || report.values.Project.toLowerCase().includes(filters.query.trim().toLowerCase())));
}
