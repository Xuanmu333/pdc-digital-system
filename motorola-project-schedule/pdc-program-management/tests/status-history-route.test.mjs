import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';

const moduleUrl = code => `data:text/javascript,${encodeURIComponent(code)}`;
const mocks = new Map([
  ['./schedule-product-category',new URL('../src/lib/schedule-product-category.ts',import.meta.url).href],
  ['./schedule-dashboard',new URL('../src/lib/schedule-dashboard.ts',import.meta.url).href],
  ['@/lib/heatmap-standards',new URL('../src/lib/heatmap-standards.ts',import.meta.url).href],
  ['@/lib/heatmap-standard-store',moduleUrl('export async function readHeatmapTemplates(){return [];}')],
  ['@/lib/schedule-product-category', new URL('../src/lib/schedule-product-category.ts', import.meta.url).href],
  ['@/lib/auth-guard', moduleUrl('export async function requireViewer(){return {ok:true};} export async function getEditSession(scope){const s=globalThis.__statusHistoryTest;if(s.scopes)s.scopes.push(scope);return s.anonymous?null:{canEdit:!s.denied};}')],
  ['@/lib/sheets', moduleUrl('export async function readOnepageProjectMeta(){return {Demo:{productFamily:"Watch/Band"}};} export async function readDashboardProject(project){globalThis.__statusHistoryTest.baseline=project;return {}; } export async function readProjectStatusVersions(project){globalThis.__statusHistoryTest.readProject=project;return {"HW Heatmap":{"2026-10-19":{"ME":"high"}}};} export async function saveStatusVersion(project,sheet,week,record){globalThis.__statusHistoryTest.saved={project,sheet,week,record};return record;} export async function saveStatusVersions(project,week,records){globalThis.__statusHistoryTest.saved={project,week,records};return Object.fromEntries(records.map(e=>[e.sheet,e.record]));}')],
  ['@/lib/schedule-dashboard', new URL('../src/lib/schedule-dashboard.ts', import.meta.url).href],
  ['@/lib/sheets-error', moduleUrl('export function sheetsErrorResponse(){return {error:"Save failed",status:502};}')],
  ['@/lib/status-week', moduleUrl('export function currentStatusWeek(){return "2026-10-26";} export function isStatusWeek(value){return /^\\d{4}-\\d{2}-\\d{2}$/.test(value)&&new Date(`${value}T00:00:00Z`).getUTCDay()===1;}')],
]);
const hook = registerHooks({ resolve(specifier, context, next) { return next(mocks.get(specifier) ?? specifier, context); } });
const route = await import('../src/app/api/status-history/route.ts');
hook.deregister();
after(() => { delete globalThis.__statusHistoryTest; });

test('a duplicate Camera module in an imported snapshot is rejected before saving', async () => {
  globalThis.__statusHistoryTest = {};
  const response=await route.POST(new Request('https://example.test/api/status-history',{method:'POST',body:JSON.stringify({project:'Demo',week:'2026-10-26',sheet:'Camera Heatmap',record:{'Options Config':JSON.stringify({custom:[{id:'new',label:' hw·module '}]})}})}));
  assert.equal(response.status,400);
  assert.match((await response.json()).error,/already exists/);
  assert.equal(globalThis.__statusHistoryTest.saved,undefined);
});
test('a project retrieves saved weekly versions in one request', async () => {
  globalThis.__statusHistoryTest = {};
  const response = await route.GET(new Request('https://example.test/api/status-history?project=Zeus_27'));
  assert.equal(response.status, 200);
  assert.equal(globalThis.__statusHistoryTest.readProject, 'Zeus_27');
  assert.equal(globalThis.__statusHistoryTest.baseline, undefined);
  await route.GET(new Request('https://example.test/api/status-history?project=Zeus_27&baseline=1'));
  assert.equal(globalThis.__statusHistoryTest.baseline,'Zeus_27');
  assert.equal((await response.json()).versions['HW Heatmap']['2026-10-19'].ME, 'high');
});

for (const domain of ['HW','SW','Camera']) test(`${domain} batches both weekly sections with one permission check and rejects invalid batches before writes`, async () => {
  globalThis.__statusHistoryTest = { scopes: [] };
  const records = [{sheet:`${domain} Heatmap`,record:{}},{sheet:`${domain} Issues`,record:{}}];
  const valid = { project:'Test',week:'2026-10-26',records };
  const post = body => route.POST(new Request('https://example.test/api/status-history',{method:'POST',body:JSON.stringify(body)}));
  for(const body of [null, {...valid,records:[]}, {...valid,records:[records[0],records[0]]}, {...valid,records:[records[0],{sheet:domain==='HW'?'SW Issues':'HW Issues',record:{}}]}, {...valid,records:[records[0],{...records[1],record:{Unknown:'Bad'}}]}, {...valid,week:'2026-11-02'}]) assert.equal((await post(body)).status,400);
  assert.equal(globalThis.__statusHistoryTest.saved,undefined);
  globalThis.__statusHistoryTest.anonymous=true;assert.equal((await post(valid)).status,401);
  globalThis.__statusHistoryTest.anonymous=false;globalThis.__statusHistoryTest.denied=true;assert.equal((await post(valid)).status,403);
  assert.equal(globalThis.__statusHistoryTest.saved,undefined);
  globalThis.__statusHistoryTest.denied=false;globalThis.__statusHistoryTest.scopes=[];
  const response=await post(valid);assert.equal(response.status,200);
  assert.deepEqual(globalThis.__statusHistoryTest.saved,valid);
  assert.deepEqual(globalThis.__statusHistoryTest.scopes,['schedule',`schedule-${domain.toLowerCase()}`]);
  assert.deepEqual((await response.json()).records,Object.fromEntries(records.map(e=>[e.sheet,e.record])));
});

test('weekly save validates Monday date, section fields, and future weeks', async () => {
  globalThis.__statusHistoryTest = {};
  const post = body => route.POST(new Request('https://example.test/api/status-history', { method: 'POST', body: JSON.stringify(body) }));
  const valid = { project: 'Zeus_27', sheet: 'HW Heatmap', week: '2026-10-19', record: { ME: 'high' } };
  assert.equal((await post({ ...valid, week: '2026-10-20' })).status, 400);
  assert.equal((await post({ ...valid, week: '2026-11-02' })).status, 400);
  assert.equal((await post({ ...valid, record: { Unknown: 'high' } })).status, 400);
  assert.equal((await post(valid)).status, 200);
  assert.deepEqual(globalThis.__statusHistoryTest.saved, valid);
});
