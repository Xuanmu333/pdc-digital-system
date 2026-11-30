import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildToolCards,exampleTasks,exampleTools,categories} from '../src/components/automation/model.ts';

test('each subtask produces exactly one card with one matching link',()=>{
 const cards=buildToolCards(exampleTasks,exampleTools,categories);
 const children=exampleTasks.filter(task=>task.parentId);
 assert.equal(cards.length,12);
 assert.deepEqual(cards.map(card=>card.workstreamIds),children.map(task=>[task.id]));
 assert.deepEqual(cards.map(card=>card.name),children.map(task=>task.name));
 assert.equal(new Set(cards.map(card=>card.id)).size,cards.length);
});

test('plan changes control card count and names while saved introductions are preserved',()=>{
 const task=exampleTasks.find(task=>task.parentId);
 const saved={...exampleTools[0],id:'saved-card',workstreamIds:[task.id],summary:'Saved introduction',problem:'Manual workflow',benefits:'50 minutes saved',version:'v3.0',language:'Python',sopUrl:'https://example.test/sop',cover:'https://example.test/cover.png'};
 const renamed=exampleTasks.map(item=>item.id===task.id?{...item,name:'Updated subtask'}:item);
 const cards=buildToolCards(renamed,[saved,saved],categories);
 assert.equal(cards.length,12);
 assert.equal(cards[0].name,'Updated subtask');
 assert.equal(cards[0].summary,saved.summary);
 assert.equal(cards[0].cover,saved.cover);
 for(const key of ['problem','benefits','version','language','sopUrl'])assert.equal(cards[0][key],saved[key]);
 assert.equal(buildToolCards(renamed.filter(item=>item.id!==task.id),[saved],categories).length,11);
 assert.deepEqual(buildToolCards(exampleTasks.filter(item=>!item.parentId),[saved],categories),[]);
});


test('completed independent tools keep their own names and IDs without adding plan tasks',()=>{
 const task=exampleTasks.find(task=>task.parentId);
 const completed={...exampleTools[0],id:task.id,name:'Existing completed tool',status:'Live',workstreamIds:[]};
 assert.deepEqual(buildToolCards([], [completed], categories),[completed]);
 const cards=buildToolCards(exampleTasks,[completed],categories);
 assert.equal(cards.length,13);
 assert.deepEqual(cards.at(-1),completed);
 assert.equal(new Set(cards.map(card=>card.id)).size,13);
 assert.equal(cards.filter(card=>card.workstreamIds.length===1).length,12);
});
