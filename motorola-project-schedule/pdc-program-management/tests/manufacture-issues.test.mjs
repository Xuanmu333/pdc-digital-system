import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { HEALTH_FIELDS, parseManufactureData, reportWeek, issueCounts, filterManufactureReports, manufactureReportForWeek } from '../src/lib/manufacture-issues.ts';
import { NAV_GROUPS, resolveNav } from '../src/lib/nav.ts';
import { pageIdFromPath, isViewOnlyAccessPage } from '../src/lib/access-pages.ts';

const weeklyHeaders = ['ID', 'Project', 'Week', 'WeekNumber', ...HEALTH_FIELDS, 'Phase', 'Series', 'SMT_Plan'];
const issueHeaders = ['Report_ID', 'Station', 'Issue Description', 'Type', 'F/R', 'Root Cause', 'Action', 'Owner', 'Risk Level', 'Status'];
const report = (id, project, week = '2026/10/26 WK44') => [id, project, week, week.match(/WK\d+/)?.[0] ?? '', '1', '2', '3', '', '0', 'PVT', 'Razr', ''];
const issue = (id, status = 'Open', rate = 'FR 0.6%(12/2008)') => [id, 'BE', 'Example issue', 'Material', rate, 'Cause', 'Action', 'Owner', 'S1', status];

test('overview and detail use Health Summary risk icons without visible numbers', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.css', import.meta.url), 'utf8');
  assert.equal((source.match(/<HealthRisk value=\{report.values\[field\]\} \/>/g) ?? []).length, 2);
  assert.match(source, /"1": "Low risk", "2": "Medium risk", "3": "High risk"/);
  assert.match(source, /data-risk=\{value\} role="img" aria-label=/);
  assert.match(source, /Risk not classified/);
  const badge = source.slice(source.indexOf('function HealthRisk'), source.indexOf('function Status'));
  assert.doesNotMatch(badge, /display\(value\)/);
  assert.match(badge, /aria-label=\{label \?\? "Risk not classified"\}/);
  assert.match(badge, /const Icon = value === "1" \? CheckCircle : Warning/);
  assert.match(badge, /\{label \? <Icon size=\{16\} weight="regular" aria-hidden="true" \/> : "—"\}/);
  assert.doesNotMatch(source + css, /mi-risk-dot/);
  const schedule = readFileSync(new URL('../src/app/schedule/page.tsx', import.meta.url), 'utf8').toLowerCase();
  for (const [risk, background, foreground] of [['1', 'e5f7ee', '1fa76a'], ['2', 'fff3d9', 'e5a12b'], ['3', 'ffe8ee', 'e54865']]) {
    assert.ok(css.includes(`.mi-health-risk[data-risk="${risk}"] { background: #${background}; color: #${foreground}; }`));
    assert.ok(schedule.includes(`color: "#${foreground}", tint: "#${background}"`));
  }
  assert.match(css, /\.mi-health-risk \{[^}]*width: 28px; height: 28px; padding: 0; border-radius: 50%/);
  assert.ok(css.includes('.mi-overview th:nth-child(n+3):nth-child(-n+7), .mi-overview td:nth-child(n+3):nth-child(-n+7) { text-align: center; }'));
});

test('issue severity badges use red S1, yellow S2 and the existing neutral S3 styling', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.css', import.meta.url), 'utf8');
  assert.equal((source.match(/data-severity=\{row.issue.values\["Risk Level"\]\}/g) ?? []).length, 2);
  assert.ok(css.includes('.mi-neutral-badge[data-severity="S1"] { background: #ffe8ee; color: #b42c4c; }'));
  assert.ok(css.includes('.mi-neutral-badge[data-severity="S2"] { background: #fff3d9; color: #8a6116; }'));
  assert.match(css, /\.mi-neutral-badge \{[^}]*background: #f0f3f7; color: #69788d;/);
  assert.doesNotMatch(css, /data-severity="S3"/);
});

test('issue drawer retains issue details without a source-row link', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const drawer = source.slice(source.indexOf('function IssueDrawer'), source.indexOf('function ReportDetail'));
  assert.doesNotMatch(drawer, /Open source row|mi-source-link/);
  assert.match(drawer, /\["F\/R", "Root Cause", "Action", "Owner"\]/);
  assert.match(drawer, /Close issue details/);
});

test('entry defaults to the latest valid source report week, not missing week labels', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /const \[week, setWeek\] = useState\(""\)/);
  assert.match(source, /body\.loadedWeek \?\? \(body\.weeks\.includes\(current\)/);
  const data = parseManufactureData([weeklyHeaders, report('1', 'A'), report('2', 'A', '2026/11/02 WK45'), report('3', 'A', '2026/10/12 WK42'), report('4', 'B', ''), report('5', 'C', 'WK46')], [issueHeaders]);
  assert.equal(data.weeks[0], '2026 WK45');
  assert.deepEqual(data.weeks.slice(0, 3), ['2026 WK45', '2026 WK44', '2026 WK42']);
  assert.ok(data.weeks.includes('Week not specified'));
  const older = parseManufactureData([weeklyHeaders, report('1', 'A')], [issueHeaders]);
  assert.equal(older.weeks[0], '2026 WK44');
});

test('detail uses the global week and keeps project identity without leaking another week or project', () => {
  const data = parseManufactureData([weeklyHeaders, report('1', 'NARA26'), report('2', 'NARA26', '2026/10/12 WK42'), report('3', 'Other', '2026/10/19 WK43')], [issueHeaders, issue('1'), issue('2', 'Close'), issue('3')]);
  const selected = data.reports[0].key;
  assert.equal(manufactureReportForWeek(data.reports, selected, '2026 WK44'), data.reports[0]);
  assert.equal(manufactureReportForWeek(data.reports, selected, '2026 WK42'), data.reports[1]);
  assert.equal(manufactureReportForWeek(data.reports, selected, '2026 WK42').issues[0].values.Status, 'Close');
  assert.equal(manufactureReportForWeek(data.reports, selected, '2026 WK43'), undefined);
  assert.equal(manufactureReportForWeek(data.reports, selected, '2026 WK44'), data.reports[0]);
  assert.equal(manufactureReportForWeek(data.reports, 'missing', '2026 WK44'), undefined);
});

test('detail has no duplicate week selector or report ID beside its title', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const detail = source.slice(source.indexOf('function ReportDetail'), source.indexOf('export default function'));
  assert.doesNotMatch(detail, /Project report history|Report ID \{display\(report.id\)\}/);
  assert.match(source, /if \(tab !== "report"\) \{ changeScope\(\); \}/);
  assert.match(source, /No report for \{reportProject\} in \{activeWeek\}/);
});

test('project detail omits the sidebar; overview notices and the source-review action are removed', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /\{tab !== "report" && <aside className="mi-sidebar"/);
  assert.doesNotMatch(source, /mi-scope-note|mi-data-note|Review source links|setTab\("unlinked"\)/);
  assert.match(source, /const issueRows: IssueRow\[\] = reports.flatMap/);
});

test('workspace header keeps the report week without the redundant title, source, refresh or timestamp', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const header = source.match(/<header className="mi-header">[\s\S]*?<\/header>/)?.[0];
  assert.ok(header);
  assert.match(header, /ariaLabel="Report week"/);
  assert.match(header, /<motion.nav layoutScroll className="mi-tabs"/);
  assert.equal((source.match(/<motion.nav layoutScroll className="mi-tabs"/g) ?? []).length, 1);
  assert.doesNotMatch(header, /<h1|MANUFACTURING|Weekly reports and their linked top issues|Refresh reports|href=/);
  assert.doesNotMatch(source, /mi-sync|Updated \$/);
  assert.match(source, /Weekly overview/);
  assert.match(source, /aria-label="Project filters"/);
  assert.match(source, /onClick=\{refresh\}>Retry/);
});

test('tabs share a spring indicator with reduced-motion support instead of jumping pseudo-elements', () => {
  const source = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/components/ManufactureIssueWorkspace.css', import.meta.url), 'utf8');
  assert.match(source, /layoutId="manufacture-view-active"/);
  assert.match(source, /transition=\{reduced \? \{ duration: 0 \} : \{ type: "spring"/);
  assert.equal((source.match(/&& tabIndicator/g) ?? []).length, 3);
  assert.doesNotMatch(css, /\.mi-tabs button\[aria-current\]::after/);
});

test('Database places Manufacture Issue List directly between Development and Component', () => {
  const items = NAV_GROUPS.find(group => group.key === 'database').items;
  const index = items.findIndex(item => item.path === '/manufacture-issue-list');
  assert.deepEqual(items.slice(index - 1, index + 2).map(item => item.label), ['Development', 'Manufacture Issue List', 'Component']);
  assert.equal(resolveNav('/manufacture-issue-list').groupKey, 'database');
  assert.equal(pageIdFromPath('/manufacture-issue-list'), 'manufacture-issue-list');
  assert.equal(isViewOnlyAccessPage('manufacture-issue-list'), true);
  const landing = readFileSync(new URL('../public/pdc-landing.html', import.meta.url), 'utf8');
  assert.match(landing, /label: 'Development'[\s\S]{0,180}label: 'Manufacture Issue List'[\s\S]{0,160}label: 'Component'/);
});

test('joins by exact Report ID, not project text; keeps raw failure rate, blanks and zero', () => {
  const data = parseManufactureData([weeklyHeaders, report('10', 'Example'), report('11', 'Example', '2026/10/19 WK43')], [issueHeaders, issue('10'), issue('10', 'Close', '0'), issue('11', 'Ongoing')]);
  assert.equal(data.reports[0].issues.length, 2);
  assert.equal(data.reports[1].issues.length, 1);
  assert.equal(data.reports[0].issues[0].values['F/R'], 'FR 0.6%(12/2008)');
  assert.equal(data.reports[0].issues[1].values['F/R'], '0');
  assert.equal(data.reports[0].values.Quality, '');
  assert.equal(data.reports[0].values.Cost, '0');
  assert.equal(data.reports[0].values.SMT_Plan, '');
});

test('duplicate, missing and orphan report references are quarantined, never silently joined', () => {
  const data = parseManufactureData([weeklyHeaders, report('10', 'A'), report('10', 'B'), report('12', 'C')], [issueHeaders, issue('10'), issue('99'), issue('')]);
  assert.deepEqual(data.duplicateReportIds, ['10']);
  assert.deepEqual(data.unlinkedIssues.map(item => item.linkProblem), ['Duplicate report ID', 'Report not found', 'Missing Report_ID']);
  assert.ok(data.reports.every(item => item.issues.length === 0));
});

test('report weeks preserve source convention and separate years; latest first', () => {
  assert.equal(reportWeek({ Week: '2026/10/25 WK44', WeekNumber: 'WK44' }), '2026 WK44');
  const data = parseManufactureData([weeklyHeaders, report('1', 'A', '2026/10/25 WK44'), report('2', 'A', '2027/01/02 WK1')], [issueHeaders]);
  assert.deepEqual(data.weeks, ['2027 WK01', '2026 WK44']);
  assert.equal(reportWeek({ WeekNumber: 'WK2' }), 'WK2');
});

test('counts statuses without treating missing as closed; filters stay scoped to selected week', () => {
  const data = parseManufactureData([weeklyHeaders, report('1', 'Alpha'), report('2', 'Beta', '2026/10/19 WK43')], [issueHeaders, ...['Open', 'Ongoing', 'Close', '', 'Other'].map(status => issue('1', status))]);
  assert.deepEqual(issueCounts(data.reports[0].issues), { total: 5, open: 1, ongoing: 1, closed: 1, other: 2 });
  const filtered = filterManufactureReports(data.reports, { week: '2026 WK44', series: 'Razr', phase: 'PVT', query: 'alp', project: '' });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '1');
});

test('rejects missing or duplicate mandatory headers and preserves empty tables', () => {
  assert.throws(() => parseManufactureData([['Project']], [issueHeaders]), /Weekly Report/);
  assert.throws(() => parseManufactureData([[...weeklyHeaders, 'ID']], [issueHeaders]), /duplicate/);
  assert.deepEqual(parseManufactureData([weeklyHeaders], [issueHeaders]).reports, []);
});

test('API checks page access before read and exports no write handler; source is read-only', () => {
  const route = readFileSync(new URL('../src/app/api/manufacture-issues/route.ts', import.meta.url), 'utf8');
  assert.ok(route.indexOf('await requireViewer("manufacture-issue-list")') < route.indexOf('await readManufactureData('));
  assert.match(route, /if \(!access.ok\) return access.response/);
  assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)/);
  const source = readFileSync(new URL('../src/lib/manufacture-sheets.ts', import.meta.url), 'utf8');
  assert.match(source, /spreadsheets.readonly/);
  // batchGetByDataFilter returns 403 with the read-only Sheets scope.
  assert.doesNotMatch(source, /\.batchGetByDataFilter\s*\(/);
  assert.doesNotMatch(source, /values\.(update|append|clear)|batchUpdate/);
});
