import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { mergeCameraStandardView } from '../scripts/component-database-candidate.mjs';
import { COMPONENT_DATABASE_TABLES, COMPONENT_SYSTEM_COLUMNS, componentDatabaseTables, componentTableView, parseComponentDatabase, validateComponentDatabase } from '../src/lib/component-database-model.ts';
const hook = registerHooks({ resolve(s, c, next) { if (s.startsWith('.') && !/\.(ts|js|mjs)$/.test(s) && c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`, c); return next(s, c); } });
const { changeComponentRecords, readComponentDatabase, mutateComponentDatabase, invalidateComponentDatabase } = await import('../src/lib/component-database-store.ts');
hook.deregister();
function fixture() {
  return { revision: 'v1', projects: [{ project_id: 'p1', project_name: 'Alpha_27', roadmap_project_id: 'r1' }], fields: [
    { category: 'Battery', field_key: 'project_id', display_name: 'Project', data_type: 'project', sort_order: 0 },
    { category: 'Battery', field_key: 'capacity', display_name: 'Capacity', data_type: 'number', sort_order: 1 },
    { category: 'Battery', field_key: 'fiscal_year', display_name: '年代', data_type: 'text', sort_order: 2 },
    { category: 'Battery', field_key: 'enabled', display_name: 'Enabled', data_type: 'boolean', sort_order: 3 },
  ], settings: [], records: { ...Object.fromEntries(Object.keys(COMPONENT_DATABASE_TABLES).map(c => [c, []])), Battery: [{ record_id: 'b1', sort_order: 0, derived_fields_json: '{"fiscal_year":"project_fiscal_year"}', project_id: 'p1', capacity: 0, fiscal_year: '', enabled: false }] } };
}
test('Camera duplicate standard fields merge nonblank values, preserve other columns and reject conflicts', () => {
  const view = { headers: ['Project', 'Standard or Special', 'Notes', 'Standard or Special'], rows: [['P', '', 'keep', 'Special'], ['P', 'Standard', '', ''], ['P', 'Standard', '', 'Standard']] };
  assert.deepEqual(mergeCameraStandardView(view), { headers: ['Project', 'Standard or Special', 'Notes'], rows: [['P', 'Special', 'keep'], ['P', 'Standard', ''], ['P', 'Standard', '']] });
  view.rows.push(['P', 'Standard', '', 'Special']);
  assert.throws(() => mergeCameraStandardView(view), /conflict/);
});
test('database serialization preserves IDs, real zero/false and calculated views without formulas', () => {
  const db = fixture(), tables = componentDatabaseTables(db);
  assert.deepEqual(parseComponentDatabase(tables), db);
  assert.deepEqual(componentTableView(db, 'Battery').rows, [['Alpha_27', '0', 'FY27', 'FALSE']]);
  assert.equal(tables.component_battery[1][4], 0); assert.equal(tables.component_battery[1][6], false);
  db.projects[0].project_name = 'Renamed_28';
  assert.deepEqual(componentTableView(db, 'Battery').rows, [['Renamed_28', '0', 'FY28', 'FALSE']]);
  assert.equal(db.records.Battery[0].record_id, 'b1');
});
test('invalid foreign keys, types, duplicate IDs and headers fail closed', () => {
  const db = fixture(); db.records.Battery[0].project_id = 'unknown'; assert.throws(() => validateComponentDatabase(db), /外键/);
  const wrong = fixture(); wrong.records.Battery[0].enabled = 'FALSE'; assert.throws(() => validateComponentDatabase(wrong), /布尔/);
  const duplicate = fixture(); duplicate.records.Battery.push({ ...duplicate.records.Battery[0], sort_order: 1 }); assert.throws(() => validateComponentDatabase(duplicate), /主键/);
  const tables = componentDatabaseTables(fixture()); tables.component_battery[0][0] = 'renamed'; assert.throws(() => parseComponentDatabase(tables), /表头/);
});
test('editing a computed cell makes an explicit override; clear is distinct from zero', () => {
  const db = fixture();
  changeComponentRecords(db, 'Battery', { cells: [{ row: 0, column: 2, value: 'Manual' }, { row: 0, column: 1, value: '' }] });
  assert.deepEqual(componentTableView(db, 'Battery').rows[0], ['Alpha_27', '', 'Manual', 'FALSE']);
  assert.equal(db.records.Battery[0].derived_fields_json, '{}');
  assert.throws(() => changeComponentRecords(db, 'Battery', { cells: [{ row: 0, column: 1, value: 'invalid' }] }), /数值/);
});
test('column reorder/rename preserves stable fields and record IDs; append links to Roadmap', () => {
  const db = fixture();
  changeComponentRecords(db, 'Battery', { cells: [], columnLayout: [{ source: 1, header: 'Rated capacity' }, { source: 0, header: 'Project' }, { source: null, header: 'Notes' }], rowsToAppend: [['5000', 'Beta_28', '=literal text']] }, [{ project_id: 'r2', project_name: 'Beta_28' }]);
  assert.equal(db.records.Battery[0].record_id, 'b1'); assert.equal(db.fields[0].field_key, 'capacity');
  assert.deepEqual(componentTableView(db, 'Battery').rows, [['0', 'Alpha_27', ''], ['5000', 'Beta_28', '=literal text']]);
  assert.equal(db.projects.at(-1).roadmap_project_id, 'r2');
  assert.equal(db.records.Battery[0].derived_fields_json, '{}');
});
function fakeApi() {
  const tables = componentDatabaseTables(fixture()), titles = Object.keys(tables);
  const state = { tables, reads: 0, writes: 0 };
  const api = { spreadsheets: {
    get: async () => ({ data: { sheets: titles.map((title, sheetId) => ({ properties: { title, sheetId, gridProperties: { rowCount: 1000, columnCount: 50 } } })) } }),
    values: { batchGet: async ({ ranges }) => { state.reads++; return { data: { valueRanges: ranges.map(r => ({ values: structuredClone(state.tables[r.slice(1, -1)]) })) } }; } },
    batchUpdate: async ({ requestBody }) => {
      state.writes++;
      for (const r of requestBody.requests) if (r.updateCells) state.tables[titles[r.updateCells.range.sheetId]] = r.updateCells.rows.map(row => row.values.map(c => c.userEnteredValue.stringValue ?? c.userEnteredValue.numberValue ?? c.userEnteredValue.boolValue));
      return { data: {} };
    },
  } };
  return { api, state };
}
test('simultaneous overview/detail readers share one Sheets read and cached data is isolated', async () => {
  invalidateComponentDatabase(); const { api, state } = fakeApi();
  const [a, b] = await Promise.all([readComponentDatabase(api, 'test'), readComponentDatabase(api, 'test')]);
  a.projects[0].project_name = 'not persisted'; assert.equal(b.projects[0].project_name, 'Alpha_27');
  await readComponentDatabase(api, 'test'); assert.equal(state.reads, 1);
});
test('one atomic save, stale concurrent saves rejected, maintenance blocks all mutations', async () => {
  invalidateComponentDatabase(); const { api, state } = fakeApi();
  const revision = await mutateComponentDatabase(api, 'test', 'v1', db => changeComponentRecords(db, 'Battery', { cells: [{ row: 0, column: 1, value: '4200' }] }));
  assert.equal(state.writes, 1); assert.notEqual(revision, 'v1');
  assert.equal((await readComponentDatabase(api, 'test')).records.Battery[0].capacity, 4200);
  await assert.rejects(mutateComponentDatabase(api, 'test', 'v1', () => {}), /其他人/);
  await assert.rejects(mutateComponentDatabase(api, 'test', undefined, () => {}), /过期/);
  const old = process.env.COMPONENT_READ_ONLY; process.env.COMPONENT_READ_ONLY = '1';
  try { await assert.rejects(mutateComponentDatabase(api, 'test', revision, () => {}), /迁移中/); }
  finally { if (old === undefined) delete process.env.COMPONENT_READ_ONLY; else process.env.COMPONENT_READ_ONLY = old; }
  assert.equal(state.writes, 1);
});
test('display configuration uses explicit named columns, not a business-data JSON blob', () => {
  assert.ok(COMPONENT_SYSTEM_COLUMNS.component_settings.includes('overview_standard_value_colors'));
  assert.ok(!componentDatabaseTables(fixture()).component_battery[0].includes('data_json'));
});

test('existing settings support first exclusion save without touching component rows', async () => {
  invalidateComponentDatabase();
  const {api,state}=fakeApi(), before=structuredClone(state.tables.component_battery);
  state.tables.component_settings[0].pop();
  const rules=[{field:'Capacity',values:['0']}];
  await mutateComponentDatabase(api,'test','v1',db=>{db.settings.push({category:'Battery',excluded_values_json:JSON.stringify(rules)});});
  const saved=await readComponentDatabase(api,'test',true);
  assert.deepEqual(JSON.parse(saved.settings[0].excluded_values_json),rules);
  assert.deepEqual(state.tables.component_battery,before);
});
