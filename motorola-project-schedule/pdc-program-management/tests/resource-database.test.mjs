import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(s, c, next) {
  if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c);
  return next(s, c);
} });
const model = await import('../src/lib/resource-database-model.ts');
const store = await import('../src/lib/resource-database-store.ts');
const { RESOURCE_GROUPS, RESOURCE_ARCHIVED_PROJECT } = await import('../src/lib/resource-model.ts');
hook.deregister();
const { importLegacyResource, resourceDatabaseView, changeResourceDatabase, validateResourceDatabase, RESOURCE_DATABASE_COLUMNS: columns, RESOURCE_DATABASE_TABLES: tables } = model;
let sequence = 0;
const id = () => `id-${++sequence}`;
const raw = () => new Map(RESOURCE_GROUPS.map(g => [g.id, [
  [...model.RESOURCE_LEGACY_HEADERS],
  ['2025-12', 'TPM', '5'],
  ['2025-12', 'TPM', '', 'A', '1.25', 'TRUE', 'Roadmap'],
  ['2026-01', 'TPM', '6'],
  ['2026-01', 'TPM', '', 'A', '0', '', 'Roadmap'],
  ['2026-01', 'TPM', '', 'B', '', '', 'Other'],
  ['2026-01', 'TPM', '', RESOURCE_ARCHIVED_PROJECT, '2'],
  ['2026-01', 'BB', '', 'A', '0.5'],
]]));
const fixture = () => importLegacyResource(raw(), id, new Map([['A', 'roadmap-a']]));
const yearChange = (overrides = {}) => ({ scope: 'year', group: 'pdiii', year: 2026, capacities: [], allocations: [], projectRows: [], archiveChanges: [], ...overrides });

test('normalization preserves zero, blanks, source, order, decimals and archive state', () => {
  const db = fixture();
  const view = resourceDatabaseView(db);
  assert.equal(db.projects.length, 2);
  assert.equal(db.assignments.length, 9);
  assert.equal(db.projects.find(p => p.project_name === 'A').roadmap_project_id, 'roadmap-a');
  assert.equal(view.capacities.length, 6);
  assert.equal(view.allocations.length, 12);
  assert.equal(view.projectRows.length, 3);
  assert.equal(view.archivedProjects.length, 3);
  assert.equal(db.unitemized.length, 3);
  assert.ok(db.assignments.every(r => typeof r.is_archived === 'boolean'));
  const a = view.allocations.find(r => r.group === 'pdiii' && r.period === '2026-01' && r.function === 'TPM' && r.project === 'A');
  assert.equal(a.fte, 0); assert.equal(a.order, 3); assert.equal(a.source, 'roadmap');
  assert.equal(view.projectRows[0].source, 'other');
  assert.equal(view.allocations.find(r => r.function === 'BB').source, undefined);
});

test('rejects malformed values, duplicate keys, orphan references and unreviewed columns', () => {
  for (const mutate of [
    r => r.get('pdiii').push([...r.get('pdiii')[1]]),
    r => r.get('pdiii')[2].splice(4, 1, '-1'),
    r => r.get('pdiii')[2].splice(6, 1, 'Unknown'),
    r => r.get('pdiii')[2].splice(0, 1, '2026-13'),
    r => r.get('pdiii')[2].push('unreviewed'),
    r => r.get('pdiii')[2].splice(5, 1, 'yes'),
  ]) { const input = raw(); mutate(input); assert.throws(() => importLegacyResource(input, id)); }
  for (const mutate of [
    db => { db.assignments[0].resource_project_id = 'missing'; },
    db => { db.assignments[0].is_archived = 'TRUE'; },
    db => { db.allocations[0].allocated_fte = '1.2'; },
    db => { db.allocations[0].sort_order = -1; },
    db => { db.allocations[0].assignment_id = 'missing'; },
  ]) { const db = fixture(); mutate(db); assert.throws(() => validateResourceDatabase(db)); }
});

test('year save preserves IDs, other groups, prior years, blanks and global archive changes', () => {
  const before = fixture();
  const after = changeResourceDatabase(before, yearChange({
    allocations: [{ group: 'pdiii', period: '2026-02', function: 'TPM', project: 'A', fte: 3, source: 'roadmap', order: 0 }],
    projectRows: [{ group: 'pdiii', period: '2026-01', function: 'TPM', project: 'B', source: 'other', order: 1 }],
    archiveChanges: [{ function: 'TPM', project: 'A', archived: false }],
  }), id);
  assert.deepEqual(after.projects, before.projects);
  assert.deepEqual(after.assignments.map(r => r.assignment_id), before.assignments.map(r => r.assignment_id));
  const a = resourceDatabaseView(after), b = resourceDatabaseView(before);
  for (const name of ['capacities', 'allocations', 'projectRows', 'archivedProjects']) assert.deepEqual(a[name].filter(r => r.group !== 'pdiii'), b[name].filter(r => r.group !== 'pdiii'));
  assert.deepEqual(a.allocations.filter(r => r.group === 'pdiii' && r.period.startsWith('2025')), b.allocations.filter(r => r.group === 'pdiii' && r.period.startsWith('2025')));
  assert.equal(a.archivedProjects.some(r => r.group === 'pdiii'), false);
  assert.equal(a.projectRows.find(r => r.group === 'pdiii').source, 'other');
  assert.throws(() => changeResourceDatabase(before, yearChange({ allocations: [{ group: 'pdiv', period: '2026-01', function: 'TPM', project: 'A', fte: 2 }] }), id), /out-of-scope/);
  assert.throws(() => changeResourceDatabase(before, yearChange({ year: 1900 }), id), /scope/);
});

test('period saves preserve blank project rows unless replaced and keep archive state after removing values', () => {
  const db = fixture();
  const change = { scope: 'period', group: 'pdiii', period: '2026-01', capacities: [], allocations: [] };
  const removed = changeResourceDatabase(db, change, id);
  assert.equal(resourceDatabaseView(removed).projectRows.length, 3);
  const replaced = changeResourceDatabase(removed, { ...change, allocations: [{ group: 'pdiii', period: '2026-01', function: 'TPM', project: 'B', fte: 0 }] }, id);
  assert.equal(resourceDatabaseView(replaced).projectRows.length, 2);
  const archivedEmpty = changeResourceDatabase(replaced, { ...change, period: '2025-12' }, id);
  const resaved = changeResourceDatabase(archivedEmpty, change, id);
  assert.ok(resaved.assignments.find(r => r.group_id === 'pdiii' && r.function_code === 'TPM' && r.resource_project_id === db.projects.find(p => p.project_name === 'A').resource_project_id).is_archived);
});

function mock(initial) {
  let data = structuredClone(initial);
  const requests = [], events = [];
  const names = Object.keys(tables);
  const api = { spreadsheets: {
    get: async () => { events.push('read'); return { data: { sheets: names.map((name, i) => ({ properties: { sheetId: i, title: tables[name], gridProperties: { rowCount: 2, columnCount: columns[name].length } } })) } }; },
    values: { batchGet: async () => ({ data: { valueRanges: names.map(name => ({ values: [columns[name], ...data[name].map(row => columns[name].map(col => row[col]))] })) } }) },
    batchUpdate: async request => {
      events.push('write'); requests.push(request);
      for (const r of request.requestBody.requests) if (r.updateCells) {
        const name = names[r.updateCells.range.sheetId];
        data[name] = r.updateCells.rows.map(row => Object.fromEntries(row.values.map((cell, i) => [columns[name][i], Object.values(cell.userEnteredValue)[0]])));
      }
      return { data: {} };
    },
  } };
  return { api, requests, events, data: () => data };
}

test('normalized writer serializes fresh reads and atomically writes typed cells', async () => {
  const m = mock(fixture());
  await Promise.all([
    store.writeResourceDatabase(m.api, 'mock-resource', yearChange({ archiveChanges: [{ function: 'TPM', project: 'A', archived: false }] })),
    store.writeResourceDatabase(m.api, 'mock-resource', yearChange({ group: 'pdiv' })),
  ]);
  assert.deepEqual(m.events, ['read', 'write', 'read', 'write']);
  assert.equal(m.requests.length, 2);
  const values = m.requests.flatMap(r => r.requestBody.requests.flatMap(r => r.updateCells?.rows.flatMap(row => row.values.map(c => c.userEnteredValue)) ?? []));
  assert.ok(values.some(v => typeof v.boolValue === 'boolean'));
  assert.ok(values.some(v => typeof v.numberValue === 'number'));
  assert.ok(m.requests.some(r => r.requestBody.requests.some(r => r.appendDimension)));
  validateResourceDatabase(m.data());
  assert.equal(resourceDatabaseView(m.data()).allocations.some(r => ['pdiii', 'pdiv'].includes(r.group) && r.period.startsWith('2026')), false);
});

test('storage defaults to legacy; maintenance blocks writes; incomplete normalized database fails closed', async () => {
  const mode = process.env.RESOURCE_STORAGE_MODE, readOnly = process.env.RESOURCE_READ_ONLY;
  try {
    delete process.env.RESOURCE_STORAGE_MODE;
    assert.equal(store.normalizedResourceEnabled(), false);
    process.env.RESOURCE_STORAGE_MODE = 'normalized-v1';
    assert.equal(store.normalizedResourceEnabled(), true);
    process.env.RESOURCE_READ_ONLY = '1';
    const m = mock(fixture());
    await assert.rejects(store.writeResourceDatabase(m.api, 'maintenance', yearChange()), /维护/);
    assert.equal(m.events.length, 0);
    m.api.spreadsheets.get = async () => ({ data: { sheets: [] } });
    await assert.rejects(store.readResourceDatabase(m.api, 'missing'), /不完整/);
  } finally {
    if (mode === undefined) delete process.env.RESOURCE_STORAGE_MODE; else process.env.RESOURCE_STORAGE_MODE = mode;
    if (readOnly === undefined) delete process.env.RESOURCE_READ_ONLY; else process.env.RESOURCE_READ_ONLY = readOnly;
  }
});

test('failed atomic write does not prevent the next queued save', async () => {
  const m = mock(fixture()), original = m.api.spreadsheets.batchUpdate;
  let fail = true;
  m.api.spreadsheets.batchUpdate = async args => { if (fail) { fail = false; throw new Error('simulated failure'); } return original(args); };
  const before = structuredClone(m.data());
  await assert.rejects(store.writeResourceDatabase(m.api, 'retry', yearChange()), /simulated/);
  assert.deepEqual(m.data(), before);
  await store.writeResourceDatabase(m.api, 'retry', yearChange());
  assert.equal(m.requests.length, 1);
});
