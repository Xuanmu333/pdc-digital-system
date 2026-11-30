import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';
import { invalidateScheduleDashboard } from '../src/lib/schedule-dashboard-revision.ts';

const moduleUrl = (code) => `data:text/javascript,${encodeURIComponent(code)}`;
const mocks = new Map([
  ['./schedule-product-category',new URL('../src/lib/schedule-product-category.ts',import.meta.url).href],
  ['./schedule-dashboard',new URL('../src/lib/schedule-dashboard.ts',import.meta.url).href],
  ['@/lib/heatmap-standards',new URL('../src/lib/heatmap-standards.ts',import.meta.url).href],
  ['@/lib/heatmap-standard-store',moduleUrl('export async function readHeatmapTemplates(){return [];}')],
  ['@/lib/schedule-product-category', new URL('../src/lib/schedule-product-category.ts', import.meta.url).href],
  ['next/server', moduleUrl('export const NextResponse = { json: (body, init) => Response.json(body, init) };')],
  ['@/lib/auth-guard', moduleUrl('export async function requireViewer(){ return {ok:true,session:{email:"test@example.com",canEdit:false,grantedPermissions:{"schedule-hw":"edit","schedule-sw":"view"}}}; } export async function getEditSession(scope){ const s=globalThis.__scheduleQuotaTest; if(s.scopes)s.scopes.push(scope);return s.anonymous?null:{email:"test@example.com",canEdit:!s.denied}; }')],
  ['@/lib/sheets', moduleUrl(`
    export async function readHardwareSchedule(){globalThis.__scheduleQuotaTest.hw++;return {Zeus:{Owner:"TPM"}};}
    export async function readDashboardProject(){return {'HW Heatmap':{Test:{'ME Label':'Mechanics'}}};}
    export async function readRoadmap(){globalThis.__scheduleQuotaTest.roadmap++;return {cells:{}};}
    export async function readScheduleDashboardTables(){globalThis.__scheduleQuotaTest.tables++;return {'HW Schedule':{}};}
    export function readProjectReference(){globalThis.__scheduleQuotaTest.reference++;if(globalThis.__scheduleQuotaTest.referenceMissing)throw new Error('REFERENCE_SPREADSHEET_ID missing');return Promise.resolve({});}
    export async function readOnepageProjectMeta(){globalThis.__scheduleQuotaTest.onepage++;return {};}
    export async function setScheduleDashboardCell(sheet,project,field,value){
      globalThis.__scheduleQuotaTest.writes++;
      if(sheet.endsWith(' Issues')) globalThis.__scheduleQuotaTest.issueValue=value;
      if(globalThis.__scheduleQuotaTest.quota) throw Object.assign(new Error('Quota exceeded for project_number:123'), {code:429});
    }
    export async function setScheduleDashboardCells(edits){globalThis.__scheduleQuotaTest.writes++;globalThis.__scheduleQuotaTest.edits=edits;}
  `)],
  ['@/lib/schedule-generate', moduleUrl('export async function runHardwareSchedules(hw, config, compact){return {records:compact?hw:{},mainSchedules:{}};}')],
  ['@/lib/schedule-dashboard', new URL('../src/lib/schedule-dashboard.ts', import.meta.url).href],
  ['@/lib/roadmap-projects', moduleUrl('export function splitRoadmapCellProjects(){return [];}')],
  ['@/lib/read-cache', new URL('../src/lib/read-cache.ts', import.meta.url).href],
  ['@/lib/schedule-dashboard-revision', new URL('../src/lib/schedule-dashboard-revision.ts', import.meta.url).href],
  ['@/lib/project-overview-phase', moduleUrl('export const COMPLETED_PROJECT="Complete";')],
  ['@/lib/sheets-error', new URL('../src/lib/sheets-error.ts', import.meta.url).href],
]);
const hook = registerHooks({ resolve(specifier, context, next) {
  return next(mocks.get(specifier) ?? specifier, context);
} });
const route = await import('../src/app/api/schedule-dashboard/route.ts');
hook.deregister();
after(() => { delete globalThis.__scheduleQuotaTest; });

test('parallel dashboard GETs share Sheets reads; a write invalidates the read snapshot', async () => {
  globalThis.__scheduleQuotaTest = { roadmap: 0, tables: 0, reference: 0, onepage: 0, writes: 0 };
  const responses = await Promise.all([route.GET(), route.GET(), route.GET()]);
  assert.ok(responses.every((response) => response.status === 200));
  assert.deepEqual(globalThis.__scheduleQuotaTest, { roadmap: 1, tables: 1, reference: 0, onepage: 1, writes: 0 });
  await route.GET();
  assert.equal(globalThis.__scheduleQuotaTest.tables, 1);
  const saved = await route.POST(new Request('https://example.test/api/schedule-dashboard', {
    method: 'POST',
    body: JSON.stringify({ sheet: 'HW Schedule', project: 'Zeus_27', field: 'Status', value: '' }),
  }));
  assert.equal(saved.status, 200);
  await route.GET();
  assert.equal(globalThis.__scheduleQuotaTest.tables, 2);
  assert.equal(globalThis.__scheduleQuotaTest.writes, 1);
});

test('overview reads HW metadata, never the nine detail tables, including after invalidation', async () => {
  const state = globalThis.__scheduleQuotaTest; state.hw = 0;
  const before = state.tables, url = new Request('https://example.test/api/schedule-dashboard?view=overview');
  const result = await (await route.GET(url)).json();
  assert.deepEqual(result.canEditScopes,{hw:true,sw:false,camera:false});
  assert.deepEqual(result.tables['HW Schedule'].Zeus, {Owner:'TPM'});
  assert.deepEqual(result.tables['HW Issues'], {});
  await route.GET(url); assert.equal(state.hw,1);
  invalidateScheduleDashboard(); await route.GET(url); assert.equal(state.hw,2);
  assert.equal(state.tables,before);
});
test('write quota errors use a safe retry message instead of exposing Google internals', async () => {
  globalThis.__scheduleQuotaTest.quota = true;
  const response = await route.POST(new Request('https://example.test/api/schedule-dashboard', {
    method: 'POST',
    body: JSON.stringify({ sheet: 'HW Schedule', project: 'Zeus_27', field: 'Status', value: '' }),
  }));
  const body = await response.json();
  assert.equal(response.status, 503);
  assert.match(body.error, /稍后重试/);
  assert.doesNotMatch(body.error, /project_number|Quota exceeded/);
});
test('date or mapping save invalidates cached Overview, and manual Phase writes are rejected', async () => {
  const state = globalThis.__scheduleQuotaTest;
  const reads = state.tables, writes = state.writes;
  invalidateScheduleDashboard();
  assert.equal((await route.GET()).status, 200);
  assert.equal(state.tables, reads + 1);
  const response = await route.POST(new Request('https://example.test/api/schedule-dashboard', {
    method: 'POST', body: JSON.stringify({ sheet: 'HW Schedule', project: 'Test', field: 'Phase', value: 'PVT' }),
  }));
  assert.equal(response.status, 409);
  assert.equal(state.writes, writes);
});
test('issue text reaches storage without losing leading or trailing whitespace', async () => {
  globalThis.__scheduleQuotaTest = { roadmap: 0, tables: 0, reference: 0, onepage: 0, writes: 0 };
  const value = '  Important\nNext step\n';
  const response = await route.POST(new Request('https://example.test/api/schedule-dashboard', {
    method: 'POST',
    body: JSON.stringify({ sheet: 'HW Issues', project: 'Zeus_27', field: 'Schedule', value }),
  }));
  assert.equal(response.status, 200);
  assert.equal(globalThis.__scheduleQuotaTest.issueValue, value);
});

test('dashboard uses Onepage without querying the retired workbook', async () => {
  globalThis.__scheduleQuotaTest.referenceMissing = true;
  const response = await route.GET();
  assert.equal(response.status, 200);
  assert.equal(globalThis.__scheduleQuotaTest.reference, 0);
});

test('batch validates every field before one write and checks permission once per scope', async () => {
  globalThis.__scheduleQuotaTest = { writes: 0, scopes: [] };
  const post = edits => route.POST(new Request('https://example.test/api/schedule-dashboard', { method: 'POST', body: JSON.stringify({ edits }) }));
  const edits = [{sheet:'HW Issues',project:'Test',field:'Schedule',value:'  Text\n'}, {sheet:'HW Issues',project:'Test',field:'Schedule Format',value:'<p>Text</p>'}];
  assert.equal((await post([...edits,{...edits[0],field:'Unknown'}])).status,400);
  assert.equal((await post([edits[0],{...edits[1],project:'Other'}])).status,400);
  assert.equal((await post([edits[0],{...edits[1],sheet:'SW Issues'}])).status,400);
  assert.equal(globalThis.__scheduleQuotaTest.writes,0);
  globalThis.__scheduleQuotaTest.anonymous=true;
  assert.equal((await post(edits)).status,401);
  globalThis.__scheduleQuotaTest.anonymous=false;globalThis.__scheduleQuotaTest.denied=true;
  assert.equal((await post(edits)).status,403);
  assert.equal(globalThis.__scheduleQuotaTest.writes,0);
  globalThis.__scheduleQuotaTest.denied=false;globalThis.__scheduleQuotaTest.scopes=[];
  assert.equal((await post(edits)).status,200);
  assert.equal(globalThis.__scheduleQuotaTest.writes,1);
  assert.deepEqual(globalThis.__scheduleQuotaTest.scopes,['schedule','schedule-hw']);
  assert.deepEqual(globalThis.__scheduleQuotaTest.edits,edits);
});
test('a legacy Heatmap add cannot duplicate an existing renamed module', async () => {
  globalThis.__scheduleQuotaTest = {writes: 0};
  const response = await route.POST(new Request('https://example.test/api/schedule-dashboard', {method:'POST', body:JSON.stringify({sheet:'HW Heatmap',project:'Test',field:'Options Config',value:JSON.stringify({custom:[{id:'new',label:'mechanics',risk:null}]})})}));
  assert.equal(response.status,400);
  assert.equal(globalThis.__scheduleQuotaTest.writes,0);
});
test('completion persists independently of automatic stage, supports reopening and rejects unauthorized writes', async () => {
  globalThis.__scheduleQuotaTest = {writes: 0};
  const post = value => route.POST(new Request('https://example.test/api/schedule-dashboard', {method: 'POST', body: JSON.stringify({sheet:'HW Schedule', project:'Test', field:'Phase', value})}));
  assert.equal((await post('Complete')).status, 200);
  assert.equal((await post('')).status, 200);
  assert.equal((await post('PVT')).status, 409);
  assert.equal(globalThis.__scheduleQuotaTest.writes, 2);
  globalThis.__scheduleQuotaTest.denied = true;
  assert.equal((await post('Complete')).status, 403);
  assert.equal(globalThis.__scheduleQuotaTest.writes, 2);
});
