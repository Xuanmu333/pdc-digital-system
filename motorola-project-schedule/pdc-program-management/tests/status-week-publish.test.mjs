import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/app/schedule/page.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let save;
function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === 'savePageChanges') save = node.getText(tree); ts.forEachChild(node, visit); }
visit(tree);
const code = ts.transpileModule(save, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

for (const name of ['HW', 'SW', 'Camera']) {
  test(`${name}: each save-dialog opening defaults to the current week, not the viewed or previously chosen week`, () => {
    const openDialog = source.match(/if \(pageEditing\) \{([\s\S]*?)\n              \}/)?.[1];
    assert.ok(openDialog);
    let saveWeek = '2026-10-26', now = '2026-11-02', open = false;
    const context = { selectedWeek: '2026-10-26', thisWeek: '2026-10-26', currentStatusWeek: () => now,
      setMessage: () => {}, setSaveWeek: value => { saveWeek = value; }, setSaveConfirmOpen: value => { open = value; } };
    runInNewContext(openDialog, context);
    assert.equal(saveWeek, '2026-11-02');
    assert.equal(open, true);
    saveWeek = '2026-10-19'; open = false;
    runInNewContext(openDialog, context);
    assert.equal(saveWeek, '2026-11-02');
    now = '2026-11-09';
    runInNewContext(openDialog, context);
    assert.equal(saveWeek, '2026-11-09');
  });

  test(`${name}: explicitly publish W44 to W45 without changing content; both sections are snapshotted`, async () => {
    const domain = { schedule: `${name} Schedule`, heatmap: `${name} Heatmap`, issues: `${name} Issues` };
    const heatmapRecord = { Example: 'middle' }, issueRecord = { Summary: 'Unchanged report text' };
    const requests = [], state = {};
    let history = {}, selectedWeeks = {};
    const context = {
      familyMap:null,profile:null,duplicateHeatmapModule:()=>null,
      historyReads: { current: new Map() }, domain, selectedProject: 'Test', selectedWeek: '2026-10-26', heatmapWeek: '2026-10-26', issuesWeek: '2026-10-26', thisWeek: '2026-11-02', weekKey: name,
      domainEditAllowed: true, pendingEdits: {}, heatmapRecord, issueRecord, issueBlockConfig: null,
      isStatusWeek: value => value === '2026-11-02', hasBlankHeatmapLabel: () => false, hasBlankIssueBlockTitle: () => false,
      projectScheduleRef: { current: { dirty: false, save: async () => {} } }, liveStatusBeforeEdit: { current: null }, issueBlockDrafts: { current: new Map() },
      SCHEDULE_TABLES: { [domain.heatmap]: ['Example'], [domain.issues]: ['Summary'] },
      statusKey: sheet => sheet, statusDraftKey: (...parts) => JSON.stringify(parts),
      setStatusHistory: fn => { history = fn(history); }, setStatusDrafts: fn => fn({}), setSelectedWeeks: fn => { selectedWeeks = fn(selectedWeeks); },
      fetch: async (url, options) => { const body = JSON.parse(options.body); requests.push({ url, ...body }); return { ok: true, json: async () => ({ records: Object.fromEntries(body.records.map(entry => [entry.sheet, entry.record])) }) }; },
    };
    for (const key of ['Message', 'SavingPage', 'PageEditing', 'PendingEdits']) context[`set${key}`] = value => { state[key] = value; };
    const result = await runInNewContext(`${code}; savePageChanges('2026-11-02');`, context);
    assert.equal(result, true);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].records.map(item => item.sheet), [domain.heatmap, domain.issues]);
    assert.ok(requests.every(item => item.url === '/api/status-history' && item.week === '2026-11-02'));
    assert.deepEqual(requests[0].records[0].record, heatmapRecord);
    assert.deepEqual(requests[0].records[1].record, issueRecord);
    assert.equal(selectedWeeks[name], '2026-11-02');
    assert.equal(state.PageEditing, false);
  });
}

test('all Status views read snapshots and offer only saved weeks', () => {
  assert.match(source, /const weeks = savedStatusWeeks\(currentWeek, versions\)/);
  assert.match(source, /return statusVersionRecord\(week, statusHistory/);
  assert.doesNotMatch(source, /if \(week === thisWeek\) return payload/);
  assert.doesNotMatch(source, /heatmapWeek === thisWeek \|\|/);
  assert.doesNotMatch(source, /targetWeek === selectedWeek && !edits.some/);
  assert.doesNotMatch(source, /switch the page to this week before editing/);
});

for(const name of ['HW','SW','Camera'])for(const scenario of ['current','past','unified','schedule failure','live failure','snapshot failure'])test(`${name}: ${scenario} batches fields, preserves week semantics and keeps failed drafts`,async()=>{
  const domain={label:name,schedule:`${name} Schedule`,heatmap:`${name} Heatmap`,issues:`${name} Issues`};
  const edits=[{sheet:domain.schedule,project:'Test',field:'Owner',value:'Owner'},...Array.from({length:5},(_,i)=>({sheet:domain.heatmap,project:'Test',field:`Risk${i}`,value:'high'})),{sheet:domain.issues,project:'Test',field:'Summary',value:'  Text\n'}];
  const requests=[],state={},history={},target=scenario==='past'?'2026-10-19':'2026-11-02';
  const original={heatmap:{Risk0:'low'},issues:{Summary:'Original'}};
  const context={payload:scenario==='unified'?{storageMode:'unified'}:null,historyReads:{current:new Map()},domain,domainEditAllowed:true,selectedProject:'Test',selectedWeek:'2026-11-02',thisWeek:'2026-11-02',weekKey:name,
    pendingEdits:Object.fromEntries(edits.map((edit,i)=>[i,edit])),heatmapRecord:{Risk0:'high'},issueRecord:{Summary:'  Text\n'},heatmapConfig:{},issueBlockConfig:null,
    familyMap:null,profile:null,duplicateHeatmapModule:()=>null,isStatusWeek:()=>true,hasBlankHeatmapLabel:()=>false,hasBlankIssueBlockTitle:()=>false,
    projectScheduleRef:{current:{dirty:true,save:async()=>{requests.push({url:'schedule'});if(scenario==='schedule failure')throw Error('Conflict');}}},
    liveStatusBeforeEdit:{current:original},issueBlockDrafts:{current:new Map([['draft','Keep']])},
    SCHEDULE_TABLES:{[domain.heatmap]:['Risk0'],[domain.issues]:['Summary']},statusKey:sheet=>sheet,statusDraftKey:(...args)=>JSON.stringify(args),
    setStatusHistory:fn=>Object.assign(history,fn(history)),setStatusDrafts:()=>{state.draftsCleared=true;},setSelectedWeeks:fn=>{state.weeks=fn({});},setPayload:()=>{state.liveRestored=true;},
    fetch:async(url,options)=>{const body=JSON.parse(options.body);requests.push({url,...body});const failed=(url==='/api/schedule-dashboard'&&scenario==='live failure')||(url==='/api/status-history'&&scenario==='snapshot failure');return {ok:!failed,json:async()=>failed?{error:'Save failed'}:{records:Object.fromEntries((body.records??[]).map(e=>[e.sheet,e.record]))}};},
  };
  for(const key of ['Message','SavingPage','PageEditing','PendingEdits'])context[`set${key}`]=value=>{state[key]=value;};
  const success=await runInNewContext(`${code};savePageChanges('${target}');`,context);
  const failure=scenario.includes('failure');assert.equal(success,!failure);assert.equal(state.SavingPage,false);
  assert.equal(requests.length,scenario==='schedule failure'?1:scenario==='live failure'?2:3);
  if(requests.length>1)assert.equal(requests[1].edits.length,['past','unified'].includes(scenario)?1:7);
  if(failure){assert.notEqual(state.PageEditing,false);assert.equal(state.PendingEdits,undefined);assert.equal(state.draftsCleared,undefined);assert.equal(context.issueBlockDrafts.current.size,1);assert.equal(Object.keys(history).length,0);}
  else{assert.equal(requests[2].week,target);assert.equal(requests[2].records.length,2);assert.equal(state.PageEditing,false);assert.equal(state.draftsCleared,true);assert.equal(state.weeks[name],target);if(scenario==='past')assert.equal(state.liveRestored,true);}
});
