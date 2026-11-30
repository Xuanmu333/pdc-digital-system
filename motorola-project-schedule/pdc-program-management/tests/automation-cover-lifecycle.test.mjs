import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,mkdir,access} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {cleanupCovers,validateNewCovers} from '../src/lib/automation/cover-files.mjs';
import {sheets} from '../src/lib/automation/plan-store.mjs';
import {encodeTools,readTools,saveTools} from '../src/lib/automation/tool-store.mjs';
import {saveWorkspace} from '../src/lib/automation/workspace-store.mjs';
import {readPlan} from '../src/lib/automation/plan-store.mjs';
const directory=await mkdtemp(join(tmpdir(),'automation-cover-lifecycle-'));
const priorDirectory=process.env.AUTOMATION_UPLOAD_DIR;process.env.AUTOMATION_UPLOAD_DIR=directory;
after(async()=>{if(priorDirectory===undefined)delete process.env.AUTOMATION_UPLOAD_DIR;else process.env.AUTOMATION_UPLOAD_DIR=priorDirectory;await rm(directory,{recursive:true,force:true})});
const oldName='11111111-1111-4111-8111-111111111111.png',newName='22222222-2222-4222-8222-222222222222.png';
const cover=name=>'/api/automation/covers/'+name;
const tool={id:'one',name:'Tool',summary:'Summary',description:'',category:'Engineering',status:'Live',owner:'',tags:'',url:'',cover:cover(oldName),workstreamIds:[]};
const exists=async name=>access(join(directory,name)).then(()=>true,()=>false);

test('both save paths delete old covers only after verified persistence, preserving shared files and failed saves',async()=>{
 const original={get:sheets.spreadsheets.get,values:sheets.spreadsheets.values.get,batch:sheets.spreadsheets.batchUpdate};
 let raw=encodeTools([tool,{...tool,id:'two'}]),rejectBatch=false,ignoreWrite=false,batches=0;
 const properties=[{sheetId:0,title:'Automation Plan',gridProperties:{rowCount:1000,columnCount:8}},{sheetId:1,title:'Automation Tools',gridProperties:{rowCount:1000,columnCount:16}}];
 sheets.spreadsheets.get=async()=>({data:{properties:{title:'D team'},sheets:properties.map(properties=>({properties}))}});
 sheets.spreadsheets.values.get=async({range})=>({data:{values:range.includes('Automation Tools')?raw:[]}});
 sheets.spreadsheets.batchUpdate=async({requestBody:{requests}})=>{
  batches++;if(rejectBatch)throw new Error('Simulated save failure');
  if(!ignoreWrite)for(const r of requests)if(r.updateCells?.range.sheetId===1)raw=r.updateCells.rows.map(row=>row.values.map(cell=>cell.userEnteredValue?.stringValue||''));
  return {data:{}};
 };
 try{
  await writeFile(join(directory,oldName),'original image');await writeFile(join(directory,newName),'replacement image');
  let current=await readTools();
  rejectBatch=true;
  await assert.rejects(saveTools([{...tool,cover:cover(newName)}],current.revision),/Simulated/);
  assert.equal(await exists(oldName),true);
  rejectBatch=false;ignoreWrite=true;
  await assert.rejects(saveTools([{...tool,cover:cover(newName)}],current.revision),/verification/);
  assert.equal(await exists(oldName),true);ignoreWrite=false;
  await assert.rejects(saveTools([{...tool,cover:cover('33333333-3333-4333-8333-333333333333.png')}],current.revision),/unavailable/);
  current=await saveTools([{...tool,cover:cover(newName)},{...tool,id:'two',cover:'/covers/'+oldName}],current.revision);
  assert.equal(await exists(oldName),true,'another card still uses the old file');
  const plan=await readPlan();
  const input={tasks:[],tools:[{...tool,cover:cover(newName)}],categories:current.categories,collectionRevision:current.revision,planRevision:plan.revision};
  rejectBatch=true;await assert.rejects(saveWorkspace(input),/Simulated/);assert.equal(await exists(oldName),true);rejectBatch=false;
  const saved=await saveWorkspace(input);
  assert.equal(await exists(oldName),false);assert.equal(await exists(newName),true);
  await assert.rejects(saveWorkspace(input),error=>error.status===409);assert.equal(await exists(newName),true);
  await saveTools([{...saved.collection.tools[0],cover:''}],saved.collection.revision);
  assert.equal(await exists(newName),false,'reset cover removes the final reference');
  assert.ok(batches>=5);
 }finally{sheets.spreadsheets.get=original.get;sheets.spreadsheets.values.get=original.values;sheets.spreadsheets.batchUpdate=original.batch}
});

test('cleanup failures are queued and retried; retained covers and external paths are never deleted',async()=>{
 await mkdir(join(directory,oldName));
 assert.match(await cleanupCovers([tool],[]),/Changes saved/);
 assert.deepEqual(JSON.parse(await readFile(join(directory,'.pending-deletions.json'),'utf8')),[oldName]);
 await rm(join(directory,oldName),{recursive:true});await writeFile(join(directory,oldName),'retry');
 assert.equal(await cleanupCovers([],[]),undefined);assert.equal(await exists(oldName),false);
 await writeFile(join(directory,newName),'shared');
 await writeFile(join(directory,'.pending-deletions.json'),JSON.stringify([newName]));
 await cleanupCovers([],[{cover:cover(newName)}]);assert.equal(await exists(newName),true);
 await cleanupCovers([{cover:'https://example.test/'+newName},{cover:'../../'+newName},{cover:'/api/automation/covers/../'+newName}],[]);
 assert.equal(await exists(newName),true);
 await validateNewCovers([],[{cover:cover(newName)}]);
 await cleanupCovers([{cover:cover(newName)}],[]);assert.equal(await exists(newName),false);
 assert.equal(await cleanupCovers([tool],[]),undefined,'already missing files are harmless');
});
