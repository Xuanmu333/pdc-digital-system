import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {FTY_COLUMNS, TITC_COLUMNS} from '../src/lib/fty.ts';
import {EDART_TABLES} from '../src/lib/edart.ts';

const calls=[],writes=[];
const grids={
  fty_weekly:[FTY_COLUMNS,['B','DVT1',1,.7,.6,true],['A','DVT1',1,.95,.75,true]],
  titc_weekly:[TITC_COLUMNS,['A','DVT1',1,.9,.8,.9,.75,true]],
  [EDART_TABLES[0].name]:[EDART_TABLES[0].columns],
  [EDART_TABLES[1].name]:[EDART_TABLES[1].columns],
};
globalThis.qualityApi={values:{batchGet:async({ranges})=>{
  calls.push(ranges);
  if(ranges[0]==='Onepage!A:B')return {data:{valueRanges:[{values:[[],['A','Alpha'],['B','Beta']]},{values:[[],['A'],['B']]}]}};
  return {data:{valueRanges:ranges.map(range=>{
    const [table,part]=range.split('!'),grid=grids[table];
    if(part==='1:1')return {values:[grid[0]]};
    if(part==='A2:A')return {values:grid.slice(1).map(r=>r.slice(0,1))};
    assert.match(part,/^\d+:\d+$/);
    const [a,b]=part.split(':').map(Number);return {values:grid.slice(a-1,b).map(r=>[...r])};
  })}};
}},batchUpdate:async({requestBody})=>{
  for(const {updateCells} of requestBody.requests) {
    const {rowIndex,columnIndex}=updateCells.start;writes.push(rowIndex);
    updateCells.rows[0].values.forEach((c,i)=>{grids.fty_weekly[rowIndex][columnIndex+i]=Object.values(c.userEnteredValue??{})[0]??'';});
  }
}};
const root=new URL('../src/lib/',import.meta.url);
const mocks={'server-only':'','googleapis':'export const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:globalThis.qualityApi})}',
  './project-schedule-service':'export const loadProjectSchedule=async()=>({plan:{timelines:[]},library:{catalog:{Main:[]}}})','./project-schedule':'export const timelineDomain=()=>null'};
const hook=registerHooks({resolve(s,c,n){
  if(Object.hasOwn(mocks,s))return {url:'quality:'+s,shortCircuit:true};
  if(s.startsWith('.')&&c.parentURL?.startsWith(root.href)&&!s.endsWith('.ts'))return n(s+'.ts',c);
  return n(s,c);
},load(u,c,n){
  if(u.startsWith('quality:'))return {format:'module',source:mocks[u.slice(8)],shortCircuit:true};
  if(u.startsWith(root.href)&&u.endsWith('.ts'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(u),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
  return n(u,c);
}});
const {readFty,saveFty}=await import('../src/lib/fty-store.ts');
const {readDart}=await import('../src/lib/edart-store.ts');
hook.deregister();
test('quality modules share Roadmap and project row reads; save rechecks versions and invalidates the correct physical row',async()=>{
  const [a,again,titc]=await Promise.all([readFty('Alpha'),readFty('Alpha'),readFty('Alpha','titc'),readDart('Alpha')]);
  assert.deepEqual(a,again);
  assert.equal(titc.rows[0].tcCwv,.75);
  assert.equal(calls.filter(r=>r[0]==='Onepage!A:B').length,1);
  assert.equal(calls.filter(r=>r.includes('fty_weekly!3:3')).length,1);
  assert.ok(!calls.flat().includes('fty_weekly!2:2'),'Alpha must not download Beta results');
  assert.equal((await readFty('Beta')).rows[0].cwv,.6);
  const saved=await saveFty('Alpha',a.version,[{...a.rows[0],cwv:.85}]);
  assert.deepEqual(writes,[2]);assert.equal(saved.rows[0].cwv,.85);
  assert.equal((await readFty('Alpha')).rows[0].cwv,.85);
  assert.equal((await readFty('Beta')).rows[0].cwv,.6);
  grids.fty_weekly[2][4]=.9;
  await assert.rejects(saveFty('Alpha',saved.version,saved.rows),e=>e.status===409);
  assert.deepEqual(writes,[2]);
});
