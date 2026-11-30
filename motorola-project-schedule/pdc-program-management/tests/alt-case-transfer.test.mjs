import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(s,c,n){return n(s==='./alt-dvt'?s+'.ts':s,c);}});
const {altTemplate,previewAltCsv}=await import('../src/lib/alt-case-transfer.ts');
const {resultKey}=await import('../src/lib/alt-dvt.ts');hook.deregister();
const testCase=(id,name,source='standard',productType='Phone')=>({id,name,source,productType,category:'HW',standard:'ME'});
const project='Project A',one='DVT1 · 1st',two='DVT1 · 2nd',email='owner@example.invalid';
const k=(t,n=1)=>resultKey(t,'DVT1',n);
const d={version:'v1',projectType:'Phone',stages:['DVT1','PVT'],suppliers:{DVT1:2,PVT:0},selected:['template-2','project-c'],
 tests:[testCase('template-2','Renamed numeric'),testCase('s','Shock, "A"\nRev 2'),testCase('project-c','Shock, "A"\nRev 2','custom'),testCase('ear','Seal','standard','Earbuds')],
 results:{[k('template-2')]:4.47,[k('project-c',2)]:'Pass'}};
const build=(full=true)=>altTemplate(project,d,full,email).sheets[0];
function matrix(sheet){return sheet.data[0].rowData.map(r=>r.values.map(c=>String(c.userEnteredValue?.stringValue??c.userEnteredValue?.boolValue??'').replace(/^(true|false)$/,s=>s.toUpperCase())));}
const csv=rows=>'\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
const parse=(r,current=d)=>previewAltCsv(project,current,csv(r));
const toggle=(row,checked)=>{row[0]=row[0].replace(/^(TRUE|FALSE)\|/,(checked?'TRUE':'FALSE')+'|');};
test('case notes travel with each row; CSV updates the right sibling, even for renamed ALT2019',async()=>{
 const {altCaseRows,columnPassRate}=await import('../src/lib/alt-dvt.ts');
 const current={...d,caseRows:[{id:'project-c',caseId:'project-c',note:'一配色'},{id:'second',caseId:'project-c',note:'TCC 复测'},{id:'alt-r',caseId:'template-2',note:'二配色'}],selected:[...d.selected,'second','alt-r']};
 const sheet=altTemplate(project,current,false,email).sheets[0],m=matrix(sheet);
 assert.deepEqual(m.slice(1).map(r=>[r[4],r[5]]),[['template-2','Renamed numeric'],['alt-r','Renamed numeric · 二配色'],['project-c',current.tests[2].name+' · 一配色'],['second',current.tests[2].name+' · TCC 复测']]);
 m[2][6]='0';m[3][6]='Fail';m[4][6]='Marginal Pass';
 const r=parse(m,current);assert.deepEqual(r.issues,[]);assert.equal(r.draft.results[k('template-2')],4.47);assert.equal(r.draft.results[k('alt-r')],0);
 assert.deepEqual(columnPassRate(altCaseRows(current),r.draft.results,'DVT1',1),{passed:1,total:2});
 m[2][6]='Pass';assert.match(parse(m,current).issues[0],/enter a number/);
});
test('EVT variants export and reimport only for scheduled stages and in project-stage order',()=>{
 for(const scheduled of [['EVT'],['EVT1'],['EVT2'],['EVT','EVT1','EVT2']]){
  const current={...d,stages:['PVT',...scheduled,'DVT1'],suppliers:{EVT:1,EVT1:1,EVT2:1,DVT1:1,PVT:1}};
  const m=matrix(altTemplate(project,current,false,email).sheets[0]);
  assert.deepEqual(m[0].slice(6),[...scheduled,'DVT1','PVT'].map(s=>s+' · 1st'));
  m[1][6]='0';
  const r=parse(m,current);assert.deepEqual(r.issues,[]);assert.equal(r.draft.results[resultKey('template-2',scheduled[0],1)],0);
  assert.throws(()=>parse(m,{...current,stages:['DVT1','PVT']}),/no longer active stage/);
 }
});
test('template scope, native data types, protection and validation',()=>{
 const sheet=build(),m=matrix(sheet),h=m[0],id=h.indexOf('Case ID');
 assert.deepEqual(m.slice(1).map(r=>r[id]),['template-2','s','project-c']);
 assert.deepEqual(matrix(build(false)).slice(1).map(r=>r[id]),['template-2','project-c']);
 assert.deepEqual(h,['Include in project','Source','Category','Testing standard','Case ID','Testing item',one,two]);
 for(const [i,selected] of [true,false,true].entries()){
  const checkbox=sheet.data[0].rowData[i+1].values[0],condition=checkbox.dataValidation.condition;
  assert.equal(condition.type,'BOOLEAN');assert.equal(condition.values.length,2);
  assert.equal(checkbox.userEnteredValue.stringValue,condition.values[selected?0:1].userEnteredValue);
 }
 assert.equal(sheet.data[0].rowData[1].values[h.indexOf(one)].dataValidation.condition.type,'CUSTOM_FORMULA');
 assert.equal(sheet.data[0].rowData[2].values[h.indexOf(one)].dataValidation.condition.values.length,4);
 assert.deepEqual(sheet.protectedRanges[0].unprotectedRanges.map(c=>[c.startColumnIndex,c.endColumnIndex]),[[0,1],[6,8]]);
 assert.equal(m[3][h.indexOf('Source')],'Custom');
 assert.equal(parse(m).changes.length,0);
});
test('round trip: explicit inclusion, pending test, numeric zero, history retained and identical names match by ID',()=>{
 const m=matrix(build()),h=m[0];m[1][h.indexOf(one)]='0';toggle(m[2],true);toggle(m[3],false);
 const r=parse(m);assert.deepEqual(r.issues,[]);assert.deepEqual(r.draft.selected,['template-2','s']);assert.equal(r.draft.results[k('template-2')],0);
 assert.equal(r.draft.results[k('project-c',2)],'Pass');assert.equal(d.results[k('template-2')],4.47);assert.equal(r.changes.length,1);
});
test('partial CSV: omitted rows and columns, blanks and unrelated concurrent writes stay intact',()=>{
 const [h,row]=matrix(build());const columns=h.map((_,i)=>i).filter(i=>h[i]!==two).reverse();
 const r=parse([h,row].map(r=>columns.map(i=>r[i])),{...d,results:{...d.results,[k('template-2',2)]:0}});
 assert.deepEqual(r.issues,[]);assert.deepEqual(r.draft.selected,d.selected);assert.equal(r.draft.results[k('template-2',2)],0);
});
test('row-level invalid entries and same-cell conflicts block apply; identical incoming results are idempotent',()=>{
 for(const [i,col,val] of [[1,one,'Pass'],[3,one,'unknown'],[2,one,'Pass'],[2,'Case ID',''],[3,'Case ID','template-2'],[3,'Source','Standard'],[2,'Include in project','maybe']]){
  const m=matrix(build());m[i][m[0].indexOf(col)]=val;assert.ok(parse(m).issues.some(s=>s.includes('Row '+(i+1))));
 }
 const m=matrix(build());m[1][m[0].indexOf(one)]='8';const changed={...d,results:{...d.results,[k('template-2')]:7}};
 assert.match(parse(m,changed).issues[0],/conflict/);assert.deepEqual(parse(m,{...d,results:{...d.results,[k('template-2')]:8}}).changes,[]);
 toggle(m[1],false);m[1][m[0].indexOf(one)]='';assert.match(parse(m,changed).issues[0],/Scope conflict/);
});
test('new CSV cannot be imported into another project or with a checkbox copied from another row',()=>{
 const m=matrix(build());
 assert.match(previewAltCsv('Other project',d,csv(m)).issues[0],/Different project/);
 m[1][0]=m[2][0];assert.match(parse(m).issues[0],/Case ID/);
});
test('previously issued CSV with separate project, ID and baseline columns still imports safely',()=>{
 const h=['Include in project','Source','Category','Testing standard','Testing item',one,two,'Project','Case ID','Original scope and results'];
 const row=['TRUE','Standard','HW','ME','Renamed numeric','0','',project,'template-2',JSON.stringify([true,{[one]:4.47,[two]:''}])];
 const r=parse([h,row]);assert.deepEqual(r.issues,[]);assert.equal(r.draft.results[k('template-2')],0);
 row[7]='Other';assert.match(parse([h,row]).issues[0],/Different project/);
});
