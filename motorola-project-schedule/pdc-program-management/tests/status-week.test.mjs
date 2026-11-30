import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(specifier === './apple-calendar' && context.parentURL?.endsWith('/status-week.ts') ? `${specifier}.ts` : specifier, context);
} });
const { currentStatusWeek, isNewStatusReport, isStatusWeek, latestStatusWeek, savedStatusWeeks, statusVersionRecord, hasStatusRecord, statusWeekLabel, statusWeekNumber, statusWeekStart } = await import('../src/lib/status-week.ts');
hook.deregister();

test('starter format is only for loaded new reports, never missing historical sections', () => {
  assert.equal(isNewStatusReport(undefined, undefined), false);
  assert.equal(isNewStatusReport({}, undefined), false);
  assert.equal(isNewStatusReport({}, {}), true);
  assert.equal(isNewStatusReport({}, { '2026-10-26': {} }), false);
  assert.equal(isNewStatusReport({ '2026-11-02': { ME: 'high' } }, {}), false);
  assert.deepEqual(savedStatusWeeks('2026-11-02', {}, {}), []);
});

test('weekly versions run Monday through Sunday across month and year boundaries', () => {
  assert.equal(statusWeekStart('2026-11-01'), '2026-10-26');
  assert.equal(statusWeekStart('2027-01-01'), '2026-12-28');
  assert.equal(statusWeekLabel('2026-10-26'), '2026-10-26 — 2026-11-01');
  assert.equal(statusWeekNumber('2026-10-26'), 'W44');
  assert.equal(statusWeekNumber('2026-12-28'), 'W53');
  assert.equal(statusWeekNumber('2027-01-04'), 'W01');
  assert.equal(isStatusWeek('2026-10-26'), true);
  assert.equal(isStatusWeek('2026-10-27'), false);
});

test('current week is based on China local date, not the UTC day', () => {
  assert.equal(currentStatusWeek(new Date('2026-10-25T17:00:00Z')), '2026-10-26');
});

test('the default version is the latest saved week across both status sections', () => {
  assert.equal(latestStatusWeek('2026-10-26', { '2026-10-12': {} }, { '2026-10-19': {} }), '2026-10-19');
  assert.equal(latestStatusWeek('2026-10-26', {}, {}), '');
});

test('calendar rollover never creates a weekly report in HW, SW or Camera', () => {
  for (const domain of ['HW', 'SW', 'Camera']) {
    const versions = { '2026-10-26': { Section: domain } };
    assert.equal(latestStatusWeek('2026-11-02', versions), '2026-10-26');
    assert.deepEqual(savedStatusWeeks('2026-11-02', versions), ['2026-10-26']);
    assert.deepEqual(statusVersionRecord('2026-11-02', versions), {});
  }
});

test('a newly saved W45 becomes the default on a fresh read and stays W45 during W46', () => {
  const heatmap = { '2026-10-26': { ME: 'low' }, '2026-11-02': { ME: 'high' } };
  const issues = { '2026-11-02': { Schedule: 'New report' } };
  assert.equal(latestStatusWeek('2026-11-02', heatmap, issues), '2026-11-02');
  assert.equal(latestStatusWeek('2026-11-09', heatmap, issues), '2026-11-02');
  assert.equal(statusVersionRecord('2026-11-02', heatmap).ME, 'high');
});

test('missing snapshots stay missing; editing drafts do not create published versions', () => {
  assert.equal(latestStatusWeek('2026-11-02', {}, { '2026-10-26': { Schedule: 'Existing' } }), '2026-10-26');
  assert.equal(hasStatusRecord(statusVersionRecord('2026-10-26', {})), false);
  assert.equal(hasStatusRecord({ Project: 'Test', ME: '' }), false);
  assert.equal(statusVersionRecord('2026-10-26', {}, { ME: 'high' }).ME, 'high');
  assert.deepEqual(savedStatusWeeks('2026-11-02', {}), []);
  assert.deepEqual(savedStatusWeeks('2026-11-02', { '2026-11-09': {}, bad: {}, '2026-11-03': {}, '2026-10-26': {} }), ['2026-10-26']);
});
