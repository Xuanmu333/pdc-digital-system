import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {columns,emptyRecord,validRecord} from '../src/lib/project-milestones.ts';

const header=['event_id','roadmap_project_id',...Object.values(columns)];
const complete={...emptyRecord,project:'Project A',date:'2026-11-12',tpm:'Planner',owner:'Design',category:'Others',issue:'Review',solution:'Verify change'};
const rows=[['one','','Project A'],['two','p',...Object.keys(columns).map(key=>complete[key])]];
let editor=true,reads=0;
const writes=[];
const mocks={
  googleapis:'export const google=globalThis.eventSheets',
  '@/lib/auth-guard':'export const requireEditor=globalThis.eventGuard,requireViewer=requireEditor',
  '@/lib/roadmap-database-store':'export const cachedRoadmapDatabase=()=>{throw Error("Unchanged projects need no lookup")}',
};
globalThis.eventGuard=async page=>{assert.equal(page,'project-milestones');return editor?{ok:true,session:{canEdit:true}}:{ok:false,response:new Response(null,{status:403})}};
globalThis.eventSheets={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{
  values:{batchGetByDataFilter:async()=>{reads++;return {data:{valueRanges:[{valueRange:{values:[header,...rows]}}]}}}},
  batchUpdate:async({requestBody})=>writes.push(...requestBody.requests),
}})};
const hooks=registerHooks({
  resolve(s,c,next){if(Object.hasOwn(mocks,s))return {url:'test:'+s,shortCircuit:true};if(['@/lib/project-milestones','@/lib/read-cache','@/lib/new-requirement'].includes(s))return next(new URL('../src/lib/'+s.slice(6)+'.ts',import.meta.url).href,c);return next(s,c)},
  load(url,c,next){return url.startsWith('test:')?{format:'module',shortCircuit:true,source:mocks[url.slice(5)]}:next(url,c)},
});
const {PATCH,GET,POST}=await import('../src/app/api/project-milestones/route.ts');
hooks.deregister();
const patch=(id,changes)=>PATCH(new Request('https://example.test',{method:'PATCH',body:JSON.stringify({id,changes})}));
test('edit precisely the selected event and leave unrelated legacy fields intact',async()=>{
  assert.deepEqual((await (await GET(new Request("https://example.test"))).json()).records.map(r=>r.id),['one','two']);
  const res=await patch('two',{issue:'Corrected'});
  assert.equal(res.status,200);
  assert.equal((await res.json()).record.id,'two');
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].updateCells.start,{sheetId:740001,rowIndex:2,columnIndex:header.indexOf(columns.issue)});
  assert.equal(writes[0].updateCells.rows[0].values[0].userEnteredValue.stringValue,'Corrected');
});
test('all seven fields are required on create and after applying a partial edit',async()=>{
  const count=writes.length;
  for(const key of ['project','tpm','owner','date','category','issue','solution']){
    const value={...complete,[key]:'  '};
    assert.equal((await POST(new Request('https://example.test',{method:'POST',body:JSON.stringify(value)}))).status,400,key);
    assert.equal((await patch('two',{[key]:'  '})).status,400,key);
  }
  assert.equal((await patch('one',{remarks:'Still incomplete'})).status,400);
  assert.equal(writes.length,count);
  assert.ok(validRecord(complete));
  const {project:unchanged,...missing}=complete;assert.equal(unchanged,'Project A');
  assert.equal((await patch('one',missing)).status,200);
});
test('invalid, missing and ambiguous targets do not write; read-only access is denied before reading Sheets',async()=>{
  const before=writes.length;
  assert.equal((await patch('one',{date:'2026-02-31'})).status,400);
  assert.equal((await patch('gone',{issue:'Correction'})).status,404);
  rows.push([...rows[0]]);
  assert.equal((await patch('one',{issue:'Correction'})).status,409);
  editor=false;
  const beforeReads=reads;
  assert.equal((await patch('two',{issue:'Correction'})).status,403);
  assert.equal(reads,beforeReads);assert.equal(writes.length,before);
});
