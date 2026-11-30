import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { act, createElement, StrictMode } from 'react';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'HTMLInputElement', 'SVGElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
}
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.matchMedia = window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
HTMLElement.prototype.scrollIntoView = () => {};
const source = new URL('../src/', import.meta.url);
const hook = registerHooks({
  resolve(s, c, next) {
    if (s.startsWith('@/') || s.startsWith('.') && c.parentURL?.startsWith(source.href)) {
      const file = s.startsWith('@/') ? new URL(s.slice(2), source) : new URL(s, c.parentURL);
      for (const ext of ['', '.tsx', '.ts']) if (existsSync(fileURLToPath(file) + ext)) return next(file.href + ext, c);
    }
    return next(s, c);
  },
  load(url, c, next) {
    if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: '' };
    if (url.startsWith(source.href) && url.endsWith('.tsx')) return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText };
    return next(url, c);
  },
});
const { default: Workspace } = await import('../src/components/ManufactureIssueWorkspace.tsx');
const { parseManufactureData, HEALTH_FIELDS } = await import('../src/lib/manufacture-issues.ts');
hook.deregister();
const { createRoot } = await import('react-dom/client');
after(() => dom.window.close());
const fixture = parseManufactureData([
  ['ID', 'Project', 'Week', 'WeekNumber', ...HEALTH_FIELDS, 'Phase', 'Series'],
  ['1', 'Alpha', '2026/11/02 WK45', 'WK45', '1', '2', '3', '1', '1', 'PVT', 'Razr'],
  ['2', 'Alpha', '2026/10/26 WK44', 'WK44', '1', '2', '3', '1', '1', 'EVT', 'Razr'],
  ['3', 'Beta', '2026/11/02 WK45', 'WK45', '1', '1', '1', '1', '1', 'EVT', 'Edge'],
], [['Report_ID', 'Station', 'Issue Description', 'Type', 'F/R', 'Root Cause', 'Action', 'Owner', 'Risk Level', 'Status'], ['1', 'BE', 'Example issue', 'Material', '', '', '', '', 'S1', 'Open']]);
const button = (text) => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === text);
async function click(el) { assert.ok(el); await act(async () => el.click()); }
async function setup() {
  const requests = [];
  globalThis.fetch = (url, init) => new Promise(resolve => requests.push({ url, init, resolve }));
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(StrictMode, null, createElement(Workspace))));
  return { requests, container, dispose: async () => { await act(async () => root.unmount()); container.remove(); } };
}
test('StrictMode requests reports once; tabs, project, week and filters reuse loaded data', async () => {
  const app = await setup();
  try {
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].init.signal.aborted, false);
    await act(async () => app.requests[0].resolve(Response.json(fixture)));
    await click(button('Top issues'));
    await click(button('Weekly overview'));
    assert.deepEqual([...document.querySelectorAll('.mi-overview th')].map(cell => cell.textContent), ['Project', 'Phase', ...HEALTH_FIELDS, 'Top issues', 'Details']);
    for (const row of document.querySelectorAll('.mi-overview tbody tr')) assert.equal(row.cells.length, 9);
    await click(document.querySelectorAll('.mi-project')[1]);
    await click(document.querySelector('.mi-project-link'));
    assert.ok(document.querySelector('.mi-report-detail'));
    await click(document.querySelector('[aria-label="Report week"]'));
    await click([...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('WK44')));
    assert.match(document.querySelector('.mi-report-detail').textContent, /EVT/);
    await click(document.querySelector('.mi-back'));
    await click(document.querySelector('[aria-label="Series"]'));
    await click([...document.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('Razr')));
    assert.equal(app.requests.length, 1);
  } finally { await app.dispose(); }
});
test('a scoped snapshot loads the chosen week once and keeps the selected project detail',async()=>{
  const app=await setup();
  try{
    const snapshot=week=>({...fixture,reports:fixture.reports.filter(r=>r.week===week),loadedWeek:week,projectNames:['Alpha','Beta']});
    await act(async()=>app.requests[0].resolve(Response.json(snapshot('2026 WK45'))));
    await click(document.querySelector('.mi-project-link'));
    await click(document.querySelector('[aria-label="Report week"]'));
    await click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent.includes('WK44')));
    assert.equal(app.requests.length,2);assert.match(app.requests[1].url,/week=2026%20WK44/);
    await act(async()=>app.requests[1].resolve(Response.json(snapshot('2026 WK44'))));
    assert.match(document.querySelector('.mi-report-detail').textContent,/Alpha.*EVT/s);
    assert.equal(app.requests.length,2);
  }finally{await app.dispose();}
});
test('failed read retries once with a fresh request, then renders real reports', async () => {
  const app = await setup();
  try {
    assert.equal(app.requests.length, 1);
    await act(async () => app.requests[0].resolve(Response.json({ error: 'Temporary failure' }, { status: 503 })));
    assert.match(document.querySelector('[role="alert"]').textContent, /Temporary failure/);
    await click(button('Retry'));
    assert.equal(app.requests.length, 2);
    assert.equal(app.requests[1].url, '/api/manufacture-issues?week=&refresh=1');
    await act(async () => app.requests[1].resolve(Response.json(fixture)));
    assert.equal(document.querySelector('[role="alert"]'), null);
    assert.equal(document.querySelector('.mi-project-link').textContent, 'Alpha');
  } finally { await app.dispose(); }
});
test('project filters and week changes preserve the active overview or issues tab', async () => {
  const app = await setup();
  async function choose(label, text) {
    await click(document.querySelector(`[aria-label="${label}"]`));
    await click([...document.querySelectorAll('[role="option"]')].find(el => el.textContent.trim() === text));
  }
  function staysOn(label) {
    assert.equal(document.querySelector('.mi-tabs [aria-current="page"]').textContent, label);
    assert.equal(!!document.querySelector('.mi-issue-filters'), label === 'Top issues');
    assert.equal(app.requests.length, 1);
  }
  try {
    await act(async () => app.requests[0].resolve(Response.json(fixture)));
    for (const label of ['Top issues', 'Weekly overview']) {
      await click(button(label));
      await click(document.querySelector('.mi-project')); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '1');
      await click(document.querySelector('.mi-all-projects')); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '2');
      await choose('Series', 'Series · Razr'); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '1');
      await choose('Phase', 'Phase · EVT'); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '0');
      await click(button('Reset filters')); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '2');
      const search = document.querySelector('[aria-label="Search projects"]');
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(search, 'Beta');
        search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '1');
      await click(button('Reset filters')); staysOn(label);
      await choose('Report week', '2026 WK44'); staysOn(label);
      assert.equal(document.querySelector('.mi-summary strong').textContent, '1');
      await choose('Report week', '2026 WK45'); staysOn(label);
    }
  } finally { await app.dispose(); }
});
test('a new mount makes its own request and ignores the previous mount response', async () => {
  const old = await setup(); await old.dispose();
  const current = await setup();
  try {
    await act(async () => old.requests[0].resolve(Response.json(fixture)));
    assert.equal(current.container.querySelector('.mi-project-link'), null);
    await act(async () => current.requests[0].resolve(Response.json(fixture)));
    assert.equal(current.container.querySelector('.mi-project-link').textContent, 'Alpha');
  } finally { await current.dispose(); }
});

test('filtered selection toggles independently, preserves hidden selections and updates both views', async () => {
  const app = await setup();
  async function choose(label, text) {
    await click(document.querySelector(`[aria-label="${label}"]`));
    await click([...document.querySelectorAll('[role="option"]')].find(el => el.textContent.trim() === text));
  }
  const count = () => document.querySelector('.mi-summary strong').textContent;
  const bulk = () => document.querySelector('.mi-all-projects');
  try {
    await act(async () => app.requests[0].resolve(Response.json(fixture)));
    assert.equal(bulk().textContent, 'Remove filtered (2)');
    await click(bulk());
    assert.equal(count(), '0');
    assert.equal(bulk().textContent, 'Select filtered (2)');
    assert.equal(document.querySelectorAll('.mi-project[aria-pressed="true"]').length, 0);
    await click(document.querySelector('.mi-project'));
    assert.equal(count(), '1');
    assert.equal(bulk().textContent, 'Select filtered (2)');
    await click(bulk());
    assert.equal(count(), '2');
    await choose('Series', 'Series · Razr');
    assert.equal(bulk().textContent, 'Remove filtered (1)');
    await click(bulk());
    assert.equal(count(), '0');
    await choose('Series', 'Series · All');
    assert.equal(count(), '1');
    assert.equal(document.querySelector('.mi-project-link').textContent, 'Beta');
    await click(button('Top issues'));
    assert.equal(document.querySelector('.mi-summary article:nth-child(2) strong').textContent, '0');
    await click(bulk());
    assert.equal(document.querySelector('.mi-tabs [aria-current]').textContent, 'Top issues');
    assert.equal(count(), '2');
    assert.equal(document.querySelector('.mi-summary article:nth-child(2) strong').textContent, '1');
    await choose('Series', 'Series · Razr');
    await choose('Phase', 'Phase · EVT');
    assert.equal(bulk().disabled, true);
    assert.equal(bulk().textContent, 'Select filtered (0)');
    await click(button('Reset filters'));
    assert.equal(count(), '2');
    assert.equal(bulk().textContent, 'Remove filtered (2)');
    assert.equal(app.requests.length, 1);
  } finally { await app.dispose(); }
});
