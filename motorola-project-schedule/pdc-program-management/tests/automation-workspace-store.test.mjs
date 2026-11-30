import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after} from 'node:test';
const uploadDirectory=await mkdtemp(join(tmpdir(),'automation-covers-test-'));
const previousUploadDirectory=process.env.AUTOMATION_UPLOAD_DIR;
process.env.AUTOMATION_UPLOAD_DIR=uploadDirectory;
after(async()=>{if(previousUploadDirectory===undefined)delete process.env.AUTOMATION_UPLOAD_DIR;else process.env.AUTOMATION_UPLOAD_DIR=previousUploadDirectory;await rm(uploadDirectory,{recursive:true,force:true})});
import {dateProgress} from '../src/lib/automation/progress.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sheets,readPlan} from '../src/lib/automation/plan-store.mjs';
import {readTools} from '../src/lib/automation/tool-store.mjs';
import {saveWorkspace,saveToolWithPlan,saveCategoriesWithPlan} from '../src/lib/automation/workspace-store.mjs';
import {validateWorkspace} from '../src/lib/automation/validation.mjs';
const parent={id:'parent',parentId:'',name:'Delivery',startDate:'2026-11-01',endDate:'2026-11-30',progress:dateProgress('2026-11-01','2026-11-30'),owner:'Team',notes:''};
const child={...parent,id:'child',parentId:parent.id,name:'Tool task'};
const tool={id:'tool',name:child.name,summary:'=literal introduction',description:'',category:'Operations',status:'Planned',owner:'Team',tags:'',url:'',cover:'',workstreamIds:[child.id]};
const draft={tasks:[parent,child],categories:['Operations'],tools:[tool]};
test('workspace drafts reject parent links, duplicate cards and orphan links',()=>{
 assert.deepEqual(validateWorkspace(draft),draft);
 for(const workstreamIds of [[],['parent'],['missing'],['child','parent']])assert.throws(()=>validateWorkspace({...draft,tools:[{...tool,workstreamIds}]}));
 assert.throws(()=>validateWorkspace({...draft,tools:[tool,{...tool,id:'duplicate'}]}));
 assert.throws(()=>validateWorkspace({...draft,categories:['Different']}));
});

test('completed tools can be saved without a plan or linked subtask',()=>{
 const completed={...tool,name:'Existing tool',status:'Live',workstreamIds:[]};
 assert.deepEqual(validateWorkspace({...draft,tasks:[],tools:[completed]}).tools,[completed]);
 assert.deepEqual(validateWorkspace({...draft,tools:[tool, {...completed,id:'completed'}]}).tasks,draft.tasks);
});

test('one Save atomically creates and updates all sheets; no-op, conflicts and failed batches do not write partial data',async()=>{
 const original={get:sheets.spreadsheets.get,values:sheets.spreadsheets.values.get,batch:sheets.spreadsheets.batchUpdate};
 let properties=[{sheetId:0,title:'Automation Plan',gridProperties:{rowCount:1000,columnCount:8}}];
 let data=new Map([[0,[]]]),batches=0,rejectBatch=false;
 sheets.spreadsheets.get=async()=>({data:{properties:{title:'D team'},sheets:properties.map(properties=>({properties}))}});
 sheets.spreadsheets.values.get=async({range})=>({data:{values:data.get(properties.find(p=>range.startsWith("'"+p.title+"'!")).sheetId)}});
 sheets.spreadsheets.batchUpdate=async({requestBody:{requests}})=>{
  batches++;if(rejectBatch)throw new Error('Simulated Sheets failure');
  const next=structuredClone(data),nextProperties=structuredClone(properties);
  for(const request of requests){
   if(request.addSheet){nextProperties.push(request.addSheet.properties);next.set(request.addSheet.properties.sheetId,[])}
   if(request.updateCells){const u=request.updateCells;assert.equal(u.fields,'userEnteredValue');const rows=next.get(u.range.sheetId);u.rows.forEach((row,i)=>{rows[i]=row.values.map(cell=>cell.userEnteredValue?.numberValue??cell.userEnteredValue?.stringValue??'')})}
  }
  if(batches===1){assert.equal(requests.filter(r=>r.updateCells).length,3);assert.equal(requests.filter(r=>r.addSheet).length,2)}
  data=next;properties=nextProperties;return {data:{}};
 };
 try{
  const [initialCollection,initialPlan]=await Promise.all([readTools(),readPlan()]);
  const first={...draft,collectionRevision:initialCollection.revision,planRevision:initialPlan.revision};
  const saved=await saveWorkspace(first);
  assert.deepEqual(saved.collection.tools,[tool]);assert.deepEqual(saved.plan.tasks,draft.tasks);assert.equal(batches,1);
  await assert.rejects(saveWorkspace(first),e=>e.status===409);assert.equal(batches,1);
  const current={...draft,collectionRevision:saved.collection.revision,planRevision:saved.plan.revision};
  await saveWorkspace(current);assert.equal(batches,1);
  const before=structuredClone(data);rejectBatch=true;
  await assert.rejects(saveWorkspace({...current,tasks:[parent,{...child,endDate:'2026-11-15',progress:40}],tools:[{...tool,summary:'Updated introduction'}]}),/Simulated/);
  assert.deepEqual(data,before);
  rejectBatch=false;
  const retried=await saveWorkspace({...current,tasks:[parent,{...child,endDate:'2026-11-15',progress:40}],tools:[{...tool,summary:'Updated introduction'}]});
  assert.equal(retried.plan.tasks[1].endDate,'2026-11-15');assert.equal(retried.plan.tasks[1].progress,dateProgress(child.startDate,'2026-11-15'));assert.equal(retried.collection.tools[0].summary,'Updated introduction');
  assert.equal(retried.plan.tasks[0].endDate,'2026-11-15');
  assert.equal(data.get(0)[1][4],data.get(0)[2][4],'Sheets stores the derived parent end date');
  const completed={...tool,id:'completed',name:'Existing completed tool',status:'Live',workstreamIds:[],problem:'Manual work',benefits:'50 minutes saved',version:'v3.0',language:'Python',sopUrl:'https://example.test/sop'};
  const withCompleted=await saveWorkspace({tasks:retried.plan.tasks,categories:draft.categories,tools:[...retried.collection.tools,completed],collectionRevision:retried.collection.revision,planRevision:retried.plan.revision});
  assert.deepEqual(withCompleted.plan,retried.plan);
  assert.deepEqual(withCompleted.collection.tools.at(-1),completed);
  const addInput={tool:{...tool,id:'integrated',name:'New integrated tool',workstreamIds:[]},plan:{startDate:'2026-11-04',endDate:'2026-11-18',notes:'Test delivery'},collectionRevision:withCompleted.collection.revision,planRevision:withCompleted.plan.revision};
  const batchBefore=batches,integrated=await saveToolWithPlan(addInput);
  assert.equal(batches,batchBefore+1,'A tool and its task must be committed in one Sheets batch');
  const integratedTool=integrated.collection.tools.find(t=>t.id==='integrated'),integratedTask=integrated.plan.tasks.find(t=>t.id===integratedTool.workstreamIds[0]);
  assert.equal(integratedTask.name,'New integrated tool');assert.equal(integratedTask.notes,'Test delivery');
  assert.deepEqual(integrated.plan.tasks.slice(0,withCompleted.plan.tasks.length),withCompleted.plan.tasks);
  await assert.rejects(saveToolWithPlan(addInput),e=>e.status===409);assert.equal(batches,batchBefore+1,'Stale integrated submissions cannot duplicate tools');
  const failBefore=structuredClone(data);rejectBatch=true;
  await assert.rejects(saveToolWithPlan({...addInput,tool:{...integratedTool,name:'Retry rename'},collectionRevision:integrated.collection.revision,planRevision:integrated.plan.revision}),/Simulated/);
  assert.deepEqual(data,failBefore,'Neither tool nor plan changes on failed atomic save');
  rejectBatch=false;
  // Align this legacy fixture's root, then verify the category-only management flow.
  const aligned=await saveWorkspace({categories:integrated.collection.categories,tools:integrated.collection.tools,tasks:integrated.plan.tasks.filter(t=>t.id!=='parent').map(t=>t.parentId==='parent'?{...t,parentId:integratedTask.parentId}:t.parentId?t:{...t,startDate:parent.startDate,endDate:parent.endDate}),collectionRevision:integrated.collection.revision,planRevision:integrated.plan.revision});
  const categoriesInput={categories:[{original:'Operations',name:'Delivery tools'}],collectionRevision:aligned.collection.revision,planRevision:aligned.plan.revision};
  const categoryBefore=structuredClone(data),beforeRename=batches;rejectBatch=true;
  await assert.rejects(saveCategoriesWithPlan(categoriesInput),/Simulated/);assert.deepEqual(data,categoryBefore);
  rejectBatch=false;
  const renamed=await saveCategoriesWithPlan(categoriesInput);
  assert.equal(batches,beforeRename+2);assert.deepEqual(renamed.collection.categories,['Delivery tools']);
  assert.ok(renamed.collection.tools.every(t=>t.category==='Delivery tools'));
  assert.ok(renamed.plan.tasks.filter(t=>!t.parentId).every(t=>t.name==='Delivery tools'));
  assert.deepEqual(renamed.plan.tasks.filter(t=>t.parentId),aligned.plan.tasks.filter(t=>t.parentId));
  await assert.rejects(saveCategoriesWithPlan(categoriesInput),e=>e.status===409);
  // Simulate old manually entered parent dates in Sheets: reads derive without writes,
  // and the next authorized save persists corrected bounds even with no other edits.
  const rootRow=data.get(0).find(row=>row[0]===integratedTask.parentId);
  rootRow[3]-=30;rootRow[4]+=30;
  const beforeRead=batches,legacy=await readPlan();
  assert.equal(batches,beforeRead);assert.equal(legacy.needsDateSync,true);
  const root=legacy.tasks.find(t=>t.id===integratedTask.parentId);
  assert.deepEqual([root.startDate,root.endDate],['2026-11-01','2026-11-18']);
  await saveWorkspace({tasks:legacy.tasks,tools:renamed.collection.tools,categories:renamed.collection.categories,collectionRevision:renamed.collection.revision,planRevision:legacy.revision});
  assert.equal(batches,beforeRead+1);assert.equal((await readPlan()).needsDateSync,false);
 }finally{sheets.spreadsheets.get=original.get;sheets.spreadsheets.values.get=original.values;sheets.spreadsheets.batchUpdate=original.batch}
});
