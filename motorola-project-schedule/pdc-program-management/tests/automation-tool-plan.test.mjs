import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareToolPlan} from '../src/lib/automation/tool-plan.mjs';
import {validateWorkspace} from '../src/lib/automation/validation.mjs';
const tool={id:'new-tool',name:'Report Studio',summary:'Weekly reports',description:'',category:'Reporting',status:'Planned',owner:'Contributor',tags:'',url:'',cover:'',workstreamIds:[]};
const plan={startDate:'2026-11-02',endDate:'2026-11-16',notes:'Build, test and launch'};
const empty={tasks:[],tools:[],categories:['Reporting','Engineering']};
test('name and category create a linked subtask and category workstream in one draft',()=>{
 const draft=prepareToolPlan({tool,plan},empty),parent=draft.tasks.find(t=>!t.parentId),task=draft.tasks.find(t=>t.parentId);
 assert.equal(parent.name,'Reporting');assert.equal(task.name,tool.name);assert.equal(task.owner,tool.owner);assert.equal(task.notes,plan.notes);
 assert.deepEqual(draft.tools[0].workstreamIds,[task.id]);assert.equal(task.parentId,parent.id);assert.doesNotThrow(()=>validateWorkspace(draft));assert.deepEqual(empty.tasks,[]);
 const again=prepareToolPlan({tool:{...draft.tools[0],name:'Renamed tool'},plan:{...plan,endDate:'2026-12-01'}},draft);
 assert.equal(again.tasks.length,2);assert.equal(again.tasks[1].id,task.id);assert.equal(again.tasks[1].name,'Renamed tool');assert.equal(again.tasks[0].endDate,'2026-12-01');
 assert.equal(draft.tasks[0].endDate,'2026-11-16','Applying must not mutate the saved plan');
 const second=prepareToolPlan({tool:{...tool,id:'second-tool',name:'Another tool'},plan},again);
 assert.equal(second.tasks.length,3);assert.equal(second.tasks.filter(t=>!t.parentId).length,1);
});
test('existing legacy task links survive editing and only the edited task moves on category change',()=>{
 const first=prepareToolPlan({tool,plan},empty);first.tasks[0].name='Legacy workstream';
 const other={...first.tasks[1],id:'other',name:'Unrelated task'};first.tasks.push(other);
 const updated=prepareToolPlan({tool:first.tools[0],plan},first);
 assert.equal(updated.tasks.length,3);assert.equal(updated.tasks[0].name,'Legacy workstream');
 const moved=prepareToolPlan({tool:{...updated.tools[0],category:'Engineering'},plan},updated);
 assert.equal(moved.tasks.find(t=>t.id===other.id).parentId,other.parentId);
 assert.equal(moved.tasks.find(t=>t.id===moved.tasks[1].parentId).name,'Engineering');
 assert.equal(moved.tools[0].workstreamIds[0],first.tools[0].workstreamIds[0]);
});
test('completed tools skip planning; invalid dates, rebinding and duplicate links cannot change data',()=>{
 assert.deepEqual(prepareToolPlan({tool:{...tool,status:'Live'},plan:null},empty).tasks,[]);
 assert.throws(()=>prepareToolPlan({tool,plan:null},empty),/Live/);
 assert.throws(()=>prepareToolPlan({tool,plan:{...plan,endDate:'2026-11-01'}},empty),/valid start/);
 assert.throws(()=>prepareToolPlan({tool,plan:{...plan,notes:'x'.repeat(2001)}},empty),/2000/);
 const current=prepareToolPlan({tool,plan},empty);
 assert.throws(()=>prepareToolPlan({tool:{...current.tools[0],workstreamIds:[]},plan},current),/link changed/);
 assert.throws(()=>prepareToolPlan({tool:current.tools[0],plan:null},current),/existing delivery plan/);
 assert.throws(()=>prepareToolPlan({tool:{...current.tools[0],id:'another'},plan},current),/another tool/);
 assert.throws(()=>prepareToolPlan({tool,plan},{...empty,tasks:[{...current.tasks[0],id:'a'},{...current.tasks[0],id:'b'}]}),/Multiple workstreams/);
});

test('editing and moving a tool recalculates both workstreams, including shrinking',()=>{
 const first=prepareToolPlan({tool,plan},empty);
 const second=prepareToolPlan({tool:{...tool,id:'second'},plan:{...plan,startDate:'2026-10-01',endDate:'2026-12-20'}},first);
 const third=prepareToolPlan({tool:{...tool,id:'third',category:'Engineering'},plan:{...plan,startDate:'2026-11-05',endDate:'2026-11-10'}},second);
 const moved=prepareToolPlan({tool:{...third.tools[1],category:'Engineering'},plan:{...plan,startDate:'2026-11-03',endDate:'2026-11-12'}},third);
 const reporting=moved.tasks.find(t=>!t.parentId&&t.name==='Reporting'),engineering=moved.tasks.find(t=>!t.parentId&&t.name==='Engineering');
 assert.deepEqual([reporting.startDate,reporting.endDate],['2026-11-02','2026-11-16']);
 assert.deepEqual([engineering.startDate,engineering.endDate],['2026-11-03','2026-11-12']);
 const shortened=prepareToolPlan({tool:moved.tools[1],plan:{...plan,startDate:'2026-11-06',endDate:'2026-11-08'}},moved);
 const updated=shortened.tasks.find(t=>t.id===engineering.id);
 assert.deepEqual([updated.startDate,updated.endDate],['2026-11-05','2026-11-10']);
});
