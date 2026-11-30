import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isoWeek, timeTicks, timeScaleWidth } from '../src/lib/schedule-generator-time-scale.ts';
const day = value => Date.parse(`${value}T00:00:00Z`), DAY=86400000;

test('monthly ticks use real month boundaries and distinguish years',()=>{
  const ticks=timeTicks(day('2026-12-01'),day('2027-03-01'),'month');
  assert.deepEqual(ticks.map(t=>[t.label,t.group]),[['Dec','2026'],['Jan','2027'],['Feb','']]);
  assert.equal((ticks[2].end-ticks[2].time)/DAY,28);
});
test('weekly ticks align to Mondays after the initial partial week and handle ISO years',()=>{
  assert.equal(isoWeek(day('2021-01-01')),53);assert.equal(isoWeek(day('2021-01-04')),1);
  assert.equal(isoWeek(day('2024-12-30')),1);assert.equal(isoWeek(day('2026-12-31')),53);
  const ticks=timeTicks(day('2021-01-01'),day('2021-02-01'),'week');
  assert.deepEqual(ticks.slice(0,3).map(t=>[t.title,t.label]),[['2021-01-01','W53'],['2021-01-04','W1'],['2021-01-11','W2']]);
  assert.ok(ticks.slice(1).every(t=>new Date(t.time).getUTCDay()===1));
});
test('daily ticks include leap days and remain continuous through daylight-saving boundaries',()=>{
  const leap=timeTicks(day('2028-02-01'),day('2028-03-01'),'day');assert.equal(leap.length,29);assert.equal(leap.at(-1).title,'2028-02-29');
  const ticks=timeTicks(day('2027-03-01'),day('2027-04-01'),'day');assert.equal(ticks.length,31);
  assert.ok(ticks.every(t=>t.end-t.time===DAY));assert.equal(ticks.filter(t=>t.weekend).length,8);
  assert.ok(ticks.every((t,i)=>!i||ticks[i-1].end===t.time));
});
test('detail scales expand the chart and keep a usable one-day/one-week spacing',()=>{
  const start=day('2026-12-01'),end=day('2028-02-01');
  const month=timeScaleWidth('month',start,end,1070),week=timeScaleWidth('week',start,end,1070),daily=timeScaleWidth('day',start,end,1070);
  assert.ok(month<week&&week<daily);assert.equal((daily-48)/((end-start)/DAY),36);assert.equal((week-48)/((end-start)/DAY)*7,84);
});
