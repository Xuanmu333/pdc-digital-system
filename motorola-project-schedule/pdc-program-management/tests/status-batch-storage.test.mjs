import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { registerHooks } from 'node:module';
import { SCHEDULE_TABLES } from '../src/lib/schedule-dashboard.ts';

const historyHeader = ['Key','Project','Section','Week','Data','Saved At'];
const calls = [];
let badHeader = false, failAppend = false;
const api = { spreadsheets: {
  get: async args => { calls.push(['metadata',args]); return {data:{sheets:[...Object.keys(SCHEDULE_TABLES),'Status Versions'].map((title,sheetId)=>({properties:{title,sheetId,gridProperties:{columnCount:100}}}))}}; },
  batchUpdate: async () => { throw Error('Unexpected structure change'); },
  values: {
    get: async args => { calls.push(['get',args]); const title=args.range.match(/^'([^']+)'/)[1]; return {data:{values:[title==='Status Versions'?(badHeader?['Wrong']:historyHeader):SCHEDULE_TABLES[title]]}}; },
    batchGet: async args => { calls.push(['batchGet',args]); return {data:{valueRanges:args.ranges.map(()=>({values:[['Test'],['Unrelated']]}))}}; },
    batchUpdate: async args => { calls.push(['batchUpdate',args]); return {data:{}}; },
    append: async args => { calls.push(['append',args]); if(failAppend)throw Error('Write failed'); return {data:{}}; },
    update: async () => { throw Error('Unexpected single-cell write'); },
  },
} };
globalThis.__statusBatchApi = api;
const root = new URL('../src/',import.meta.url);
const hook = registerHooks({resolve(s,c,next){
  if(s==='googleapis')return next('data:text/javascript,'+encodeURIComponent('export const google={auth:{GoogleAuth:class{}},sheets:()=>globalThis.__statusBatchApi}'),c);
  if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',root).href,c);
  if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.startsWith(root.href))return next(`${s}.ts`,c);
  return next(s,c);
}});
const {setScheduleDashboardCells,saveStatusVersions} = await import('../src/lib/sheets.ts');
hook.deregister();
const previousId=process.env.SCHEDULE_SPREADSHEET_ID;
process.env.SCHEDULE_SPREADSHEET_ID='test-status-batch';
after(()=>{delete globalThis.__statusBatchApi;if(previousId===undefined)delete process.env.SCHEDULE_SPREADSHEET_ID;else process.env.SCHEDULE_SPREADSHEET_ID=previousId;});

for(const domain of ['HW','SW','Camera'])test(`${domain}: several changed fields use one project lookup and one batch write`,async()=>{
  calls.length=0;
  const heatmap=`${domain} Heatmap`,issues=`${domain} Issues`;
  const riskField=SCHEDULE_TABLES[heatmap].find(f=>f!=='Project'&&!f.endsWith('Config')&&!f.endsWith(' Label'));
  const textField=SCHEDULE_TABLES[issues].find(f=>f!=='Project'&&!f.endsWith('Config')&&!f.endsWith(' Format'));
  const edits=[{sheet:heatmap,project:'Test',field:riskField,value:'high'},{sheet:heatmap,project:'Test',field:'Comments Config',value:'{}'},{sheet:issues,project:'Test',field:textField,value:'  =not a formula\n'},{sheet:issues,project:'Test',field:`${textField} Format`,value:'<p><b>Keep format</b></p>'}];
  await setScheduleDashboardCells(edits);
  assert.equal(calls.filter(([type])=>type==='batchGet').length,1);
  const writes=calls.filter(([type])=>type==='batchUpdate');assert.equal(writes.length,1);
  assert.equal(writes[0][1].requestBody.valueInputOption,'RAW');
  assert.equal(writes[0][1].requestBody.data.length,4);
  assert.ok(writes[0][1].requestBody.data.every(item=>item.range.endsWith('2')));
  assert.deepEqual(writes[0][1].requestBody.data.map(item=>item.values[0][0]),edits.map(edit=>edit.value));
  calls.length=0;
  await setScheduleDashboardCells(edits.map(edit=>({...edit,project:'New'})));
  const data=calls.find(([type])=>type==='batchUpdate')[1].requestBody.data;
  assert.equal(data.filter(item=>item.range.endsWith('!A4')).length,2,'one new project cell per table, not per edit');
  assert.ok(data.every(item=>item.range.endsWith('4')));
});
test('weekly snapshots share one header check and one append, retain the explicit week, and do not overwrite history',async()=>{
  calls.length=0;
  const entries=[{sheet:'HW Heatmap',record:{ME:'high'}},{sheet:'HW Issues',record:{Schedule:'  Text\n','Schedule Format':'<p>Text</p>'}}];
  const saved=await saveStatusVersions('Test','2026-10-26',entries);
  assert.deepEqual(calls.map(([type])=>type),['metadata','get','append']);
  const write=calls[2][1];assert.equal(write.requestBody.values.length,2);
  assert.equal(write.insertDataOption,'INSERT_ROWS');assert.equal(write.valueInputOption,'RAW');
  for(const [index,row] of write.requestBody.values.entries()){
    assert.deepEqual(JSON.parse(row[0]),['Test',entries[index].sheet,'2026-10-26']);
    assert.deepEqual(JSON.parse(row[4]),entries[index].record);assert.equal(row[5],write.requestBody.values[0][5]);
    assert.deepEqual(saved[entries[index].sheet],entries[index].record);
  }
});
test('oversized section and mismatched history header stop the entire append; failed write rejects',async()=>{
  calls.length=0;
  await assert.rejects(saveStatusVersions('Test','2026-10-26',[{sheet:'HW Heatmap',record:{}},{sheet:'HW Issues',record:{Schedule:'x'.repeat(45001)}}]),/too large/);
  assert.equal(calls.length,0);
  badHeader=true;
  await assert.rejects(saveStatusVersions('Test','2026-10-26',[{sheet:'HW Heatmap',record:{}}]),/表头/);
  assert.equal(calls.filter(([type])=>type==='append').length,0);
  badHeader=false;failAppend=true;
  await assert.rejects(saveStatusVersions('Test','2026-10-26',[{sheet:'HW Heatmap',record:{}}]),/Write failed/);
  failAppend=false;
});
