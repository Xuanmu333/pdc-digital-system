import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {sheets,readPlan,encodeTasks} from '../src/lib/automation/plan-store.mjs';
import {readTools,encodeTools} from '../src/lib/automation/tool-store.mjs';
const hook=registerHooks({resolve(s,c,next){return s==='@/lib/read-cache'?next(new URL('../src/lib/read-cache.ts',import.meta.url).href,c):next(s,c)}});
const {readWorkspace,invalidateWorkspaceRead}=await import('../src/lib/automation/workspace-read.ts');
hook.deregister();

test('combined reads use two Sheets calls, match save revisions, coalesce, expire and refresh safely',async()=>{
 const original={get:sheets.spreadsheets.get,batch:sheets.spreadsheets.values.batchGet,values:sheets.spreadsheets.values.get,now:Date.now};
 let metaCalls=0,batchCalls=0,fail=false,release=null;
 let properties=[{sheetId:0,title:"Team's Plan",gridProperties:{columnCount:8}},{sheetId:1,title:'Automation Tools',gridProperties:{columnCount:16}},{sheetId:2,title:'Automation Categories',gridProperties:{columnCount:1}}];
 const tool={id:'one',name:'Real tool',summary:'Saved introduction',description:'',category:'Engineering',status:'Planned',owner:'',tags:'',url:'',cover:'',workstreamIds:[]};
 let raw=[encodeTasks([]),encodeTools([tool]),[['Category'],['Engineering']]];
 const choose=r=>r.includes('Automation Tools')?1:r.includes('Automation Categories')?2:0;
 sheets.spreadsheets.get=async()=>{metaCalls++;return {data:{properties:{title:'Workspace'},sheets:properties.map(properties=>({properties}))}}};
 sheets.spreadsheets.values.get=async({range})=>({data:{values:raw[choose(range)]}});
 sheets.spreadsheets.values.batchGet=async(args)=>{
  batchCalls++;assert.equal(args.valueRenderOption,'UNFORMATTED_VALUE');assert.equal(args.dateTimeRenderOption,'SERIAL_NUMBER');
  assert.equal(args.ranges[0],"'Team''s Plan'!A1:H2001");
  if(fail)throw new Error('Sheets unavailable');
  const snapshot=structuredClone(raw);
  if(release)await new Promise(resolve=>{release=resolve});
  return {data:{valueRanges:args.ranges.map(r=>({values:snapshot[choose(r)]}))}};
 };
 try{
  invalidateWorkspaceRead();
  const [first,same]=await Promise.all([readWorkspace(),readWorkspace()]);
  assert.equal(metaCalls,1);assert.equal(batchCalls,1);assert.deepEqual(first,same);
  const [legacyCollection,legacyPlan]=await Promise.all([readTools(),readPlan()]);
  assert.equal(first.collection.revision,legacyCollection.revision);assert.equal(first.plan.revision,legacyPlan.revision);
  assert.deepEqual(first.collection.tools,legacyCollection.tools);assert.deepEqual(first.plan.tasks,legacyPlan.tasks);
  const calls=metaCalls;await readWorkspace();assert.equal(metaCalls,calls);
  Date.now=()=>original.now()+31000;await readWorkspace();assert.equal(metaCalls,calls+1);Date.now=original.now;
  raw[1]=encodeTools([{...tool,name:'Updated'}]);
  assert.equal((await readWorkspace(true)).collection.tools[0].name,'Updated');
  invalidateWorkspaceRead();fail=true;await assert.rejects(readWorkspace(),/Sheets unavailable/);
  fail=false;assert.equal((await readWorkspace()).collection.tools[0].name,'Updated');
  // An old in-flight read must not refill the cache after a save invalidates it.
  invalidateWorkspaceRead();release=true;const old=readWorkspace();
  while(typeof release!=='function')await Promise.resolve();
  invalidateWorkspaceRead();raw[1]=encodeTools([{...tool,name:'After save'}]);
  const finish=release;release=null;finish();await old;
  assert.equal((await readWorkspace()).collection.tools[0].name,'After save');
  properties=properties.slice(0,1);invalidateWorkspaceRead();assert.deepEqual((await readWorkspace()).collection.tools,[]);
  properties=[];invalidateWorkspaceRead();await assert.rejects(readWorkspace(),e=>e.status===404);
 }finally{invalidateWorkspaceRead();sheets.spreadsheets.get=original.get;sheets.spreadsheets.values.batchGet=original.batch;sheets.spreadsheets.values.get=original.values;Date.now=original.now}
});
