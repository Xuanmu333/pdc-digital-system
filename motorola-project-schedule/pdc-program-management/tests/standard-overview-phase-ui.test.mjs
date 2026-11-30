import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { JSDOM } from 'jsdom';
import { act, createElement } from 'react';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.invalid', pretendToBeVisual: true });
for (const name of ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'HTMLInputElement', 'SVGElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent']) Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
HTMLElement.prototype.scrollIntoView = () => {};
globalThis.matchMedia = window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    if (url.startsWith(source.href) && url.endsWith('.tsx')) return { format: 'module', shortCircuit: true, source: ts.transpileModule(readFileSync(new URL(url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText };
    return next(url, c);
  },
});
const { default: ScheduleStandards } = await import('../src/components/ScheduleStandards.tsx');
const { default: DatePicker } = await import('../src/components/AppleDatePicker.tsx');
const { DEFAULT_STANDARD_FIELDS, catalogFromFields, updateStandardCatalog } = await import('../src/lib/standard-milestone-library.ts');
hook.deregister();
const { createRoot } = await import('react-dom/client');
after(() => dom.window.close());
const button = text => [...document.querySelectorAll('button')].find(el => el.textContent.trim() === text);
const select = name => document.querySelector(`[aria-label="${name} Overview stage"]`);
const click = async el => { assert.ok(el); await act(async () => el.click()); };

async function setup(canEdit) {
  let snapshot = { fields: structuredClone(DEFAULT_STANDARD_FIELDS), catalog: catalogFromFields(DEFAULT_STANDARD_FIELDS), version: 1 };
  const writes = [];
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') {
      const input = JSON.parse(init.body); writes.push(input);
      snapshot = { fields: input.fields, catalog: updateStandardCatalog(snapshot.catalog, input.fields, input.identities), version: snapshot.version + 1 };
    }
    return Response.json({ ...snapshot, canEdit });
  };
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(ScheduleStandards)));
  return { writes, snapshot: () => snapshot, dispose: async () => { await act(async () => root.unmount()); container.remove(); } };
}

test('typed mapping changes only one milestone and saves custom names', async () => {
  const app = await setup(true);
  try {
    assert.equal(select('POR').value, 'Evaluation');
    assert.equal(select('CF').value, '');
    assert.equal(button('Sync schedules').disabled, false);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(select('EVT1'), 'Validation');
      select('EVT1').dispatchEvent(new Event('input', {bubbles: true}));
    });
    assert.equal(select('EVT1').value, 'Validation');
    assert.equal(select('EVT').value, 'EVT');
    assert.equal(select('EVT2').value, 'EVT');
    assert.equal(button('Save fields').disabled, false);
    await click(button('Save fields'));
    assert.equal(app.writes.length, 1);
    assert.equal(button("Sync schedules").disabled, false);
    assert.deepEqual(app.writes[0].fields, DEFAULT_STANDARD_FIELDS);
    assert.equal(app.snapshot().catalog.Main.find(f => f.name === 'EVT1').overviewPhase, 'Validation');
    assert.equal(app.snapshot().catalog.Main.find(f => f.name === 'EVT2').overviewPhase, 'EVT');
  } finally { await app.dispose(); }
});

test('existing records can be synced without renaming a field again', async () => {
  const app = await setup(true);
  try {
    await click(button('Sync schedules'));
    assert.equal(app.writes.length, 1);
    assert.deepEqual(app.writes[0].fields, DEFAULT_STANDARD_FIELDS);
  } finally { await app.dispose(); }
});

test('mapping is read-only for non-super-admins and absent from Camera fields', async () => {
  const app = await setup(false);
  try {
    assert.equal(select('EVT1').disabled, true);
    await click(select('EVT1'));
    assert.equal(document.querySelector('[role="listbox"]'), null);
    assert.equal(button('Save fields'), undefined);
    await click([...document.querySelectorAll('.sg-library-tabs button')].find(el => el.textContent.startsWith('Camera')));
    assert.equal(document.querySelector('[role="combobox"]'), null);
    assert.equal(app.writes.length, 0);
  } finally { await app.dispose(); }
});
test('Status dates accept typed dates, reject invalid dates and clear to an empty value', async () => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container), changes = [];
  const input = async value => act(async () => {
    const el = document.querySelector('input[placeholder="YYYY-MM-DD"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', {bubbles: true}));
  });
  try {
    await act(async () => root.render(createElement(DatePicker, {ariaLabel: 'HW PVT CWV', defaultValue: '2026-01-01', clearable: true, onChange: value => changes.push(value)})));
    await click(document.querySelector('[aria-label="HW PVT CWV"]'));
    await input('2026-02-30'); await click(button('Apply'));
    assert.equal(changes.length, 0); assert.ok(document.querySelector('[role="alert"]'));
    await input('2026-11-04'); await click(button('Apply'));
    assert.deepEqual(changes, ['2026-11-04']);
    await click(document.querySelector('[aria-label="HW PVT CWV"]'));
    await click(button('Clear date'));
    assert.deepEqual(changes, ['2026-11-04', '']);
    assert.equal(document.querySelector('[aria-label="HW PVT CWV"]').textContent, 'Choose date');
    await click(document.querySelector('[aria-label="HW PVT CWV"]'));
    await input(''); await click(button('Apply'));
    assert.equal(changes.at(-1), '');
  } finally { await act(async () => root.unmount()); container.remove(); }
});
