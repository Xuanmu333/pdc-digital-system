import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(s, c, next) {
  return next(s.startsWith('.') && c.parentURL?.includes('/src/lib/') && !/\.(ts|js)$/.test(s) ? s + '.ts' : s, c);
} });
const { projectOverviewPhase, fieldOverviewPhase, defaultOverviewPhase, overviewProjectGroups, overviewStages, OVERVIEW_FAMILY_ORDER, COMPLETED_PROJECT } = await import('../src/lib/project-overview-phase.ts');
const { catalogFromFields, DEFAULT_STANDARD_FIELDS, updateStandardCatalog } = await import('../src/lib/standard-milestone-library.ts');
const { mainSchedule } = await import('../src/lib/schedule-main.ts');
hook.deregister();
const catalog = catalogFromFields(DEFAULT_STANDARD_FIELDS);
const plan = (entries) => ({ timelines: [{ name: 'Main', isMain: true, milestones: entries.map(([name, cwvDate, extra = {}], i) => ({ id: i, name, date: '2030-01-01', cwvDate, deps: [], ...extra })) }] });

test('every requested default mapping, including POR and excluded CF/LE/TA', () => {
  const groups = {
    Evaluation: ['Kick off', 'PCL', 'ID Fix', 'PEL', 'PEL Exit', 'POR'], TR: ['TR'], EVB: ['EVB'],
    EVT: ['EVT', 'EVT1', 'EVT2'], DVT1: ['DVT1', 'DVT1A', 'DVT1B', 'DVT1C'],
    DVT2: ['DVT2', 'DVT2A', 'DVT2B', 'DVT2C', 'DVT Exit'],
    PVT: ['PVT', 'PVT1', 'PVT2', 'PVT3', 'PVT Exit'], Pilot: ['OK2Pilot'], Ramp: ['OK2Ramp'], OK2Ship: ['OK2Ship'],
  };
  for (const [phase, names] of Object.entries(groups)) for (const name of names) assert.equal(defaultOverviewPhase(name), phase, name);
  for (const name of ['CF', 'LE', 'TA', 'New custom node']) assert.equal(defaultOverviewPhase(name), null);
});
test('user examples: partially filled EVT stays EVT; filled DVT2 and DVT Exit stay DVT2 until PVT is filled', () => {
  assert.equal(projectOverviewPhase(plan([['EVT1', '2026-01-01'], ['EVT2', null], ['DVT1', null]]), catalog), 'EVT');
  assert.equal(projectOverviewPhase(plan([['DVT2', '2026-01-01'], ['DVT Exit', '2026-02-01'], ['PVT', null]]), catalog), 'DVT2');
  assert.equal(projectOverviewPhase(plan([['DVT2', '2026-01-01'], ['DVT Exit', '2026-02-01'], ['PVT', '2026-03-01']]), catalog), 'PVT');
  assert.equal(projectOverviewPhase(plan([['DVT2', '2026-01-01'], ['DVT Exit', null], ['PVT', null]]), catalog), 'DVT2');
});
test('only used milestones count, in library order, using CWV presence rather than POR or today', () => {
  const p = plan([['PVT', null], ['DVT2', '2030-01-01'], ['DVT2A', null, { scheduleExcluded: true }], ['DVT Exit', null, { standardHidden: true }]]);
  const before = structuredClone(p);
  assert.equal(projectOverviewPhase(p, catalog), 'DVT2');
  assert.deepEqual(p, before);
  assert.equal(projectOverviewPhase(plan([['TR', null], ['EVB', '2030-01-01']]), catalog), 'EVB');
  assert.equal(projectOverviewPhase(plan([['EVT', '2026-01-01'], ['CF', '2030-01-01'], ['LE', '2030-01-01'], ['TA', '2030-01-01'], ['OK2Pilot', null]]), catalog), 'EVT');
  assert.equal(projectOverviewPhase(plan([['PVT', null], ['OK2Pilot', null]]), catalog), 'Evaluation');
  assert.equal(projectOverviewPhase(plan([['DVT1', '2030-01-01'], ['DVT2', '2026-01-01'], ['PVT', null]]), catalog), 'DVT2');
  assert.equal(projectOverviewPhase(plan([['POR', null]]), catalog), 'Evaluation');
  assert.equal(projectOverviewPhase(plan([]), catalog), 'Evaluation');
  assert.equal(projectOverviewPhase(plan([['OK2Ship', '2030-01-01']]), catalog), 'OK2Ship');
});
test('saved custom mappings, exclusions, ordering and renames drive calculation without code changes', () => {
  const fields = structuredClone(DEFAULT_STANDARD_FIELDS);
  fields.Main = ['Custom gate', 'EVT1', 'EVT2'];
  const identities = Object.fromEntries(Object.entries(fields).map(([category, names]) => [category, names.map(name => ({ id: catalog[category].find(f => f.name === name)?.id ?? '12345678-1234-4123-8123-123456789abc', name }))]));
  identities.Main[0].overviewPhase = 'Ramp';
  const next = updateStandardCatalog(catalog, fields, identities);
  assert.equal(projectOverviewPhase(plan([['EVT2', null], ['Custom gate', '2026-01-01']]), next), 'Ramp');
  identities.Main[0].overviewPhase = null;
  const excluded = updateStandardCatalog(next, fields, identities);
  assert.equal(projectOverviewPhase(plan([['Custom gate', '2026-01-01'], ['EVT2', '2026-02-01']]), excluded), 'EVT');
  fields.Main[0] = 'Renamed gate'; delete identities.Main[0].overviewPhase;
  assert.equal(updateStandardCatalog(next, fields, identities).Main[0].overviewPhase, 'Ramp');
  assert.equal(projectOverviewPhase(plan([['Old name', '2026-01-01', { standardFieldId: next.Main[0].id }]]), next), 'Ramp');
  identities.Main[0].overviewPhase = 'x'.repeat(81);
  assert.throws(() => updateStandardCatalog(next, fields, identities), /Invalid Overview/);
  assert.equal(fieldOverviewPhase({ id: 'legacy', name: 'Renamed EVT', aliases: ['EVT'] }), 'EVT');
});
test('custom stage labels create dynamic columns and affect only their mapped nodes', () => {
  const next = structuredClone(catalog);
  next.Main.find(f => f.name === 'EVT1').overviewPhase = 'Validation';
  const stages = overviewStages(next);
  assert.deepEqual(stages.slice(0, 6), ['Evaluation', 'TR', 'EVB', 'EVT', 'Validation', 'DVT1']);
  assert.equal(stages.filter(s => s === 'EVT').length, 1);
  assert.equal(projectOverviewPhase(plan([['EVT1', '2026-01-01'], ['EVT2', null]]), next), 'Validation');
  assert.equal(projectOverviewPhase(plan([['EVT1', '2026-01-01'], ['EVT2', '2026-02-01']]), next), 'EVT');
  const groups = overviewProjectGroups(['A'], {overviewStages: stages, projectMeta: {}, tables: {'HW Schedule': {}}, mainSchedules: {A: {overviewPhase: 'Validation'}}});
  assert.deepEqual(groups.Validation, ['A']);
  assert.deepEqual(groups.EVT, []);
  next.Main.filter(f => ['EVT', 'EVT2'].includes(f.name)).forEach(f => f.overviewPhase = 'Validation');
  assert.ok(!overviewStages(next).includes('EVT'));
  assert.equal(overviewStages(next).filter(s => s === 'Validation').length, 1);
  next.Main.find(f => f.name === 'EVT1').overviewPhase = null;
  assert.equal(projectOverviewPhase(plan([['EVB', '2026-01-01'], ['EVT1', '2026-02-01']]), next), 'EVB');
});
test('dashboard Main metadata exposes calculated phase rather than a manually stored phase', () => {
  const p = plan([['DVT2', '2026-01-01'], ['PVT', null]]);
  assert.equal(mainSchedule(p, 8, catalog).overviewPhase, 'DVT2');
  assert.equal(mainSchedule(p, 8, catalog).version, 8);
});
test('all phases allow completion and restoration without changing dates; families sort stably', () => {
  const families = [...OVERVIEW_FAMILY_ORDER].reverse();
  const projects = ['Unknown', ...families, 'Watch', 'Band', 'Second Razr'];
  const data = { projectMeta: Object.fromEntries(projects.map(name => [name, {productFamily: name === 'Second Razr' ? 'Razr' : name}])), tables: {'HW Schedule': {}}, mainSchedules: {} };
  assert.deepEqual(overviewProjectGroups(projects, data).Evaluation, ['Razr', 'Second Razr', 'Signature', 'Moto Edge', 'Moto G', 'Moto E', 'FCNT', 'Watch/Band', 'Earbuds', 'Glasses', 'Tag', 'PIN', 'Accessories', 'Unknown', 'Watch', 'Band']);
  for (const phase of ['Evaluation', 'TR', 'EVB', 'EVT', 'DVT1', 'DVT2', 'PVT', 'Pilot', 'Ramp', 'OK2Ship']) {
    data.mainSchedules.Razr = {overviewPhase: phase};
    data.tables['HW Schedule'].Razr = {Phase: COMPLETED_PROJECT, 'EVT CWV': '2026-03-01'};
    assert.ok(!Object.values(overviewProjectGroups(projects, data)).flat().includes('Razr'));
    data.tables['HW Schedule'].Razr.Phase = '';
    assert.ok(overviewProjectGroups(projects, data)[phase].includes('Razr'));
    assert.equal(data.tables['HW Schedule'].Razr['EVT CWV'], '2026-03-01');
  }
});
