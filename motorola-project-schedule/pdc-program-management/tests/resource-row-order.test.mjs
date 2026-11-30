import assert from 'node:assert/strict';
import test from 'node:test';
import { moveResourceRow, resourceEntriesInOrder } from '../src/lib/resource-model.ts';

test('reordering moves a complete project row only within its function', () => {
  const rows = [
    { id: 'a', function: 'TPM', values: { '2026-10': '2' } },
    { id: 'b', function: 'TPM', values: { '2026-10': '3' } },
    { id: 'c', function: 'BB', values: { '2026-10': '4' } },
  ];
  assert.deepEqual(moveResourceRow(rows, 'b', 'a', false).map((row) => row.id), ['b', 'a', 'c']);
  assert.equal(moveResourceRow(rows, 'b', 'a', false)[0].values['2026-10'], '3');
  assert.deepEqual(moveResourceRow(rows, 'a', 'b', true).map((row) => row.id), ['b', 'a', 'c']);
  assert.equal(moveResourceRow(rows, 'a', 'c', false), rows);
});

test('sheet entries retain one order across populated and blank project rows', () => {
  const entries = resourceEntriesInOrder(
    [{ project: 'A', order: 1, fte: 2 }, { project: 'C', order: 3, fte: 4 }],
    [{ project: 'B', order: 2 }],
  );
  assert.deepEqual(entries.map((item) => item.project), ['A', 'B', 'C']);
});
