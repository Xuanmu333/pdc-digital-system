import assert from 'node:assert/strict';
import test from 'node:test';
import { moveHeatmapField, orderHeatmapFields } from '../src/lib/heatmap-order.ts';

test('saved order keeps known cards first and appends newly added cards', () => {
  assert.deepEqual(orderHeatmapFields(['ME', 'BB', 'RF'], ['RF', 'ME', 'removed', 'RF']), ['RF', 'ME', 'BB']);
});

test('moving a card changes its visible position without losing another card', () => {
  assert.deepEqual(moveHeatmapField(['ME', 'BB', 'RF'], 'RF', 'ME'), ['RF', 'ME', 'BB']);
  assert.deepEqual(moveHeatmapField(['ME', 'BB'], 'missing', 'ME'), ['ME', 'BB']);
});
