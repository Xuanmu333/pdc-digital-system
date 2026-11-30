import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
let rows = [], writes = 0;
globalThis.__phaseStoreGoogle = { auth: { GoogleAuth: class {} }, sheets: () => ({ spreadsheets: {
  get: async () => ({ data: { sheets: [{ properties: { title: 'Standard Milestones', sheetId: 1, gridProperties: { columnCount: 4 } } }] } }),
  values: { get: async () => ({ data: { values: structuredClone(rows) } }) },
  batchUpdate: async ({ requestBody }) => {
    writes++;
    const update = requestBody.requests.find(r => r.updateCells).updateCells;
    rows = update.rows.map(row => row.values.map(cell => cell.userEnteredValue.numberValue ?? cell.userEnteredValue.stringValue));
  },
} }) };
const hook = registerHooks({ resolve(s, c, next) {
  if (s === 'googleapis') return next('data:text/javascript,export const google=globalThis.__phaseStoreGoogle;', c);
  return next(s.startsWith('.') && c.parentURL?.includes('/src/lib/') && !/\.(ts|js)$/.test(s) ? s + '.ts' : s, c);
} });
const { readStandardMilestoneLibrary, saveStandardMilestoneLibrary } = await import('../src/lib/standard-milestone-library-store.ts');
const { DEFAULT_STANDARD_FIELDS, catalogFromFields } = await import('../src/lib/standard-milestone-library.ts');
hook.deregister();
after(() => delete globalThis.__phaseStoreGoogle);

test('legacy identities inherit defaults; mapping-only save persists, reloads and survives rename with version protection', async () => {
  const fields = structuredClone(DEFAULT_STANDARD_FIELDS), legacy = catalogFromFields(fields);
  for (const field of legacy.Main) delete field.overviewPhase;
  rows = [['category', 'fields_json', 'version', 'identities_json'], ...Object.keys(fields).map(category => [category, JSON.stringify(fields[category]), 1, JSON.stringify({ version: 1, entries: legacy[category] })])];
  const initial = await readStandardMilestoneLibrary();
  assert.equal(initial.catalog.Main.find(f => f.name === 'POR').overviewPhase, 'Evaluation');
  assert.equal(initial.catalog.Main.find(f => f.name === 'CF').overviewPhase, null);
  assert.equal(writes, 0, 'Reading old rows must not write a migration');
  const identities = Object.fromEntries(Object.entries(initial.catalog).map(([cat, entries]) => [cat, entries.filter(f => !f.retired).map(f => ({ id: f.id, name: f.name, ...(cat === 'Main' ? { overviewPhase: f.overviewPhase } : {}) }))]));
  identities.Main.find(f => f.name === 'EVT2').overviewPhase = 'PVT';
  await saveStandardMilestoneLibrary(fields, 1, identities);
  const saved = await readStandardMilestoneLibrary();
  assert.equal(saved.version, 2);
  assert.equal(saved.catalog.Main.find(f => f.name === 'EVT2').overviewPhase, 'PVT');
  assert.deepEqual(saved.fields, fields);
  assert.equal(writes, 1);
  await assert.rejects(saveStandardMilestoneLibrary(fields, 1, identities), /newer/);
  assert.equal(writes, 1);
  const index = fields.Main.indexOf('EVT2'); fields.Main[index] = 'EVT renamed';
  delete identities.Main[index].overviewPhase; // An older client must not erase the mapping.
  await saveStandardMilestoneLibrary(fields, 2, identities);
  const renamed = await readStandardMilestoneLibrary();
  assert.equal(renamed.catalog.Main[index].overviewPhase, 'PVT');
  assert.ok(renamed.catalog.Main[index].aliases.includes('EVT2'));
  assert.equal(writes, 2);
});
