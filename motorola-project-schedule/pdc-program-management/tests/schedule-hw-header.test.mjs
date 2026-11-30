import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existingHardwareHeader } from '../src/lib/schedule-dashboard.ts';

test('HW writes locate fields using existing header order and preserve custom columns',()=>{
  const header=['Project','EVT CWV','Custom review','Owner','EVT','Phase','Status'];
  const actual=existingHardwareHeader(header);
  assert.deepEqual(actual,header);assert.equal(actual.indexOf('EVT'),4);assert.equal(actual.indexOf('EVT CWV'),1);
  assert.equal(actual.indexOf('PCL'),-1);
});
test('ambiguous or missing HW keys reject writes instead of rewriting headers',()=>{
  assert.throws(()=>existingHardwareHeader(['Project','EVT','EVT']),/重名/);
  assert.throws(()=>existingHardwareHeader(['Project','EVT',' EVT ']),/重名/);
  assert.throws(()=>existingHardwareHeader(['EVT','Project']),/Project/);
  assert.throws(()=>existingHardwareHeader([]),/Project/);
  assert.deepEqual(existingHardwareHeader(['Project','','EVT']),['Project','','EVT']);
});
