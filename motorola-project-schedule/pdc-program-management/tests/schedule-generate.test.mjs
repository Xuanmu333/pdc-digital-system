import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScheduleService } from '../src/lib/schedule-generate-legacy.js';
import { ScheduleSheet } from '../src/lib/schedule-generate-sheet.ts';

function fixture() {
  const sheet = new ScheduleSheet(1, []);
  const book = { getSheetByName: () => sheet };
  const service = email => createScheduleService({ openById: () => book }, { getActiveUser: () => ({ getEmail: () => email }) }, 'test-database');
  return { sheet, service };
}

test('save/load preserves large JSON and rejects stale versions without writes', () => {
  const { sheet, service } = fixture();
  const owner = service('owner@example.test');
  const json = JSON.stringify({ label: '中😀'.repeat(22000) });
  assert.equal(owner.saveGanttProject('p1', 'Plan', json).project_version, 1);
  assert.equal(owner.loadGanttProject('p1').gantt_json, json);
  assert.equal(owner.saveGanttProject('p1', 'Plan', '{}', '', 1).project_version, 2);
  const before = JSON.stringify(sheet.rows);
  assert.equal(owner.saveGanttProject('p1', 'Plan', json, '', 1).conflict, true);
  assert.equal(JSON.stringify(sheet.rows), before);
  assert.equal(owner.saveGanttProject('p1', 'Plan', json, '', 1, true).project_version, 3);
});

test('sharing enforces explicit read over everyone edit and owner-only delete', () => {
  const { sheet, service } = fixture();
  const owner = service('owner@example.test');
  owner.saveGanttProject('p1', 'Plan', '{}');
  sheet.rows[1][15] = 'everyone edit reader@example.test read';
  const reader = service('reader@example.test');
  assert.equal(reader.getProjectList()[0].permission, 'read');
  assert.throws(() => reader.saveGanttProject('p1', 'Plan', '{}', 'owner@example.test', 1), /只读/);
  assert.throws(() => reader.renameProject('p1', 'Other', 'owner@example.test'), /只读/);
  const editor = service('editor@example.test');
  assert.equal(editor.saveGanttProject('p1', 'Plan', '{}', 'owner@example.test', 1).project_version, 2);
  assert.throws(() => editor.deleteProject('p1', 'owner@example.test'), /所有者/);
  owner.deleteProject('p1');
  assert.equal(owner.saveGanttProject('p1', 'Plan', '{}', '', 2).deleted, true);
});

test('private projects are invisible and unreadable to other users', () => {
  const { service } = fixture();
  service('owner@example.test').saveGanttProject('p1', 'Private', '{}');
  const outsider = service('outsider@example.test');
  assert.deepEqual(outsider.getProjectList(), []);
  assert.throws(() => outsider.loadGanttProject('p1', 'owner@example.test'), /权限/);
});

test('sheet writes use literal string values, including formula-like text', () => {
  const sheet = new ScheduleSheet(1, []);
  sheet.appendRow(['=HYPERLINK("example")', 1]);
  assert.deepEqual(sheet.requests[0].updateCells.rows[0].values[0].userEnteredValue, { stringValue: '=HYPERLINK("example")' });
});
