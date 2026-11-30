import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareCategoryPlan} from '../src/lib/automation/category-plan.mjs';
const parent={id:'parent',parentId:'',name:'Engineering',startDate:'2026-11-01',endDate:'2026-11-30'};
const child={...parent,id:'child',parentId:'parent',name:'Tool'};
const current={categories:['Engineering','Empty'],tools:[{id:'tool',category:'Engineering'}],tasks:[parent,child,{...parent,id:'empty',name:'Empty'}]};
test('category rename updates workstream and tools without changing child identity or dates',()=>{
 const before=structuredClone(current);
 const next=prepareCategoryPlan([{original:'Engineering',name:'Delivery'},{original:'Empty',name:'Empty'}],current);
 assert.equal(next.tasks[0].name,'Delivery');assert.equal(next.tools[0].category,'Delivery');
 assert.deepEqual(next.tasks[1],child);assert.deepEqual(current,before);
});
test('empty categories can be removed or added without inventing dates',()=>{
 const next=prepareCategoryPlan([{original:'Engineering',name:'Engineering'},{original:null,name:'New'}],current);
 assert.deepEqual(next.categories,['Engineering','New']);assert.deepEqual(next.tasks,[parent,child]);
});
test('linked workstreams cannot be removed even if their tools have no introduction',()=>{
 assert.throws(()=>prepareCategoryPlan([{original:'Empty',name:'Empty'}],{...current,tools:[]}),/Move tools/);
});
test('ambiguous or unmatched legacy workstreams fail safely',()=>{
 for(const tasks of [[{...parent,name:'Unmatched'}],[parent,{...parent,id:'duplicate'}]]){
  assert.throws(()=>prepareCategoryPlan([{original:'Engineering',name:'New'},{original:'Empty',name:'Empty'}],{...current,tasks}),e=>e.status===409);
 }
});
