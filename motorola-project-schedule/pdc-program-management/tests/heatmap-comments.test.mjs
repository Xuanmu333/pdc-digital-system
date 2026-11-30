import assert from 'node:assert/strict';
import test from 'node:test';
import { parseHeatmapComments, SCHEDULE_TABLES } from '../src/lib/schedule-dashboard.ts';

test('each Heatmap sheet has a comments column without changing risk fields', () => {
  for (const sheet of ['HW Heatmap', 'SW Heatmap', 'Camera Heatmap']) {
    assert.ok(SCHEDULE_TABLES[sheet].includes('Comments Config'));
  }
});

test('HW and Camera editable fields append after the original columns', () => {
  for (const sheet of ['HW Heatmap', 'Camera Heatmap']) {
    const fields = SCHEDULE_TABLES[sheet];
    const comments = fields.indexOf('Comments Config');
    assert.equal(fields[0], 'Project');
    assert.ok(comments > 1);
    assert.equal(fields[comments + 1], `${fields[1]} Label`);
    assert.equal(fields.at(-1), 'Options Config');
  }
});

test('comments retain multiline text and ignore malformed values', () => {
  assert.deepEqual(parseHeatmapComments('{"Audio":"High risk because of a supplier delay.\\nRetest Friday."}'), {
    Audio: 'High risk because of a supplier delay.\nRetest Friday.',
  });
  assert.deepEqual(parseHeatmapComments('{"Audio":2,"RF":"Needs review"}'), { RF: 'Needs review' });
  assert.deepEqual(parseHeatmapComments('invalid'), {});
});
