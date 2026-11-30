import assert from 'node:assert/strict';
import test from 'node:test';
import { heatmapDisplayLabel, hasBlankHeatmapLabel, hasBlankSwHeatmapLabel } from '../src/lib/sw-heatmap-labels.ts';

const config = { hidden: [], custom: [] };

test('empty stored labels show the default heatmap name', () => {
  assert.equal(heatmapDisplayLabel('', 'ME'), 'ME');
  assert.equal(heatmapDisplayLabel('  ', 'Audio'), 'Audio');
  assert.equal(heatmapDisplayLabel(undefined, 'Camera'), 'Camera');
  assert.equal(heatmapDisplayLabel('Custom label', 'ME'), 'Custom label');
});

test('an erased or whitespace-only visible label blocks Save', () => {
  assert.equal(hasBlankSwHeatmapLabel([{ sheet: 'SW Heatmap', field: 'Audio Label', value: '' }], config), true);
  assert.equal(hasBlankSwHeatmapLabel([{ sheet: 'SW Heatmap', field: 'Audio Label', value: '   ' }], config), true);
});

test('filled labels and deleted options do not block Save', () => {
  assert.equal(hasBlankSwHeatmapLabel([{ sheet: 'SW Heatmap', field: 'Audio Label', value: 'Audio' }], config), false);
  assert.equal(hasBlankSwHeatmapLabel([{ sheet: 'SW Heatmap', field: 'Audio Label', value: '' }], { hidden: ['Audio'], custom: [] }), false);
  assert.equal(hasBlankSwHeatmapLabel([], { hidden: [], custom: [{ label: '   ' }] }), true);
});

test('HW and Camera use the same visible-label validation', () => {
  assert.equal(hasBlankHeatmapLabel([{ sheet: 'HW Heatmap', field: 'ME Label', value: '' }], config, 'HW Heatmap'), true);
  assert.equal(hasBlankHeatmapLabel([{ sheet: 'Camera Heatmap', field: 'HW · Module Label', value: '   ' }], config, 'Camera Heatmap'), true);
  assert.equal(hasBlankHeatmapLabel([{ sheet: 'Camera Heatmap', field: 'HW · Module Label', value: '' }], { hidden: ['HW · Module'], custom: [] }, 'Camera Heatmap'), false);
});
