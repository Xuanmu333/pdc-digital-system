import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import ts from 'typescript';

const page=readFileSync(new URL('../src/app/schedule/page.tsx',import.meta.url),'utf8');
const tree=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let reset;
function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='resetPageEditor')reset=node.getText(tree);ts.forEachChild(node,visit);}
visit(tree);
for(const pastWeek of [false,true])test(`Cancel discards ${pastWeek?'historical':'current'} week drafts, owner and schedule edits without saving`,()=>{
 const domain={schedule:'HW Schedule',heatmap:'HW Heatmap',issues:'HW Issues'},selectedProject='Test',thisWeek='2026-10-26',selectedWeek=pastWeek?'2026-10-19':thisWeek;
 const original={schedule:{Owner:'Original owner'},heatmap:{ME:'low'},issues:{Schedule:'Original text'}};
 let payload={tables:{[domain.schedule]:{Test:{Owner:'Changed'}},[domain.heatmap]:{Test:pastWeek?original.heatmap:{ME:'high'}},[domain.issues]:{Test:pastWeek?original.issues:{Schedule:'Draft'}}}};
 const statusDraftKey=(sheet,project,week)=>JSON.stringify([sheet,project,week]);
 let drafts={[statusDraftKey(domain.heatmap,selectedProject,selectedWeek)]:{ME:'high'},[statusDraftKey(domain.issues,selectedProject,selectedWeek)]:{Schedule:'Draft'},unrelated:{keep:true}};
 const state={},issueBlockDrafts={current:new Map([['draft',{}]])},liveStatusBeforeEdit={current:original};let cancelled=false;
 const context={domain,selectedProject,thisWeek,selectedWeek,statusDraftKey,issueBlockDrafts,liveStatusBeforeEdit,projectScheduleRef:{current:{cancel:()=>{cancelled=true;}}},setPayload:fn=>{payload=fn(payload);},setStatusDrafts:fn=>{drafts=fn(drafts);}};
 for(const key of ['SaveConfirmOpen','ScheduleDirty','PageEditing','PendingEdits','NewHeatmapItem'])context[`set${key}`]=value=>{state[key]=value;};
 runInNewContext(`${reset}; resetPageEditor();`,context);
 assert.equal(cancelled,true);assert.equal(state.PageEditing,false);assert.equal(state.ScheduleDirty,false);assert.equal(state.SaveConfirmOpen,false);
 assert.equal(Object.keys(state.PendingEdits).length,0);assert.equal(issueBlockDrafts.current.size,0);assert.equal(liveStatusBeforeEdit.current,null);
 assert.deepEqual(payload.tables[domain.schedule].Test,original.schedule);assert.deepEqual(payload.tables[domain.heatmap].Test,original.heatmap);assert.deepEqual(payload.tables[domain.issues].Test,original.issues);
 assert.deepEqual(Object.keys(drafts),['unrelated']);
});
test('edit dock provides Cancel and schedule date cells have no Clear button',()=>{
 assert.match(page,/\(overviewEditing \|\| pageEditing\).*?<button[\s\S]*?>Cancel<\/button>/);
 const component=readFileSync(new URL('../src/components/ProjectStatusSchedule.tsx',import.meta.url),'utf8');
 assert.ok(!component.includes('>Clear</button>'));
 assert.match(component,/cancel: \(\) => \{ if \(snapshot\) setPlan\(copyPlan\(snapshot.plan\)\); \}/);
});
