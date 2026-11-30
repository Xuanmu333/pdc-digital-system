import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const months = ['2030-02'];
const data = { prices: ['1739', '833'], months, cells: { '1739': { '2030-02': 'Alpha' }, '833': {} } };
const state = globalThis.__roadmapPriceTest = { canEdit: false, data };
const mocks = {
  'next/server': 'export const NextResponse = Response',
  '@/lib/auth-guard': 'export const requireViewer = async page => ({ok: page === "roadmap", session: {canEdit: globalThis.__roadmapPriceTest.canEdit}}); export const requireEditor = () => {}',
  '@/lib/sheets': 'export const readRoadmap = async () => globalThis.__roadmapPriceTest.data, readOnepageFilterOptions = async () => undefined, readOnepageProjectMeta = async () => ({}), addRoadmapPrice = null, addRoadmapMonth = null, addRoadmapYear = null, deleteRoadmapMonth = null, deleteRoadmapYear = null, setRoadmapCell = null',
  '@/lib/sheets-error': 'export const sheetsErrorResponse = () => ({status: 500})',
};
const hook = registerHooks({ resolve(id, ctx, next) {
  if (mocks[id]) return next('data:text/javascript,' + encodeURIComponent(mocks[id]), ctx);
  if (id.startsWith('@/')) return next(new URL('../src/' + id.slice(2) + '.ts', import.meta.url).href, ctx);
  return next(id, ctx);
} });
const { GET } = await import('../src/app/api/roadmap/route.ts');
hook.deregister();

test('viewer and editor reads of the same roadmap do not leak or overwrite price tiers', async () => {
  for (const canEdit of [false, true, false]) {
    state.canEdit = canEdit;
    const response = await GET();
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const body = await response.json();
    assert.equal(body.pricesVisible, canEdit);
    assert.deepEqual(body.months, months);
    assert.equal(body.prices.length, 2);
    assert.deepEqual(body.cells[body.prices[0]], { '2030-02': 'Alpha' });
    assert.deepEqual(body.cells[body.prices[1]], {});
    if (canEdit) assert.deepEqual(body.prices, ['1739', '833']);
    else assert.doesNotMatch(JSON.stringify(body), /1739|833/);
  }
});
