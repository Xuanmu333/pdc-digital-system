import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const hook = registerHooks({ resolve(s,c,next) { if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/')) return next(`${s}.ts`,c); return next(s,c); } });
const model = await import('../src/lib/roadmap-database-model.ts');
const cache = await import('../src/lib/read-cache.ts');
hook.deregister();
const matrix = [['',2026,'',2027],['','Jan','Feb','Jan'],[1999,'Alpha\n~~Beta~~','','Gamma'],[999,'','Delta']];
const header = ['Project',...Object.keys(model.ONEPAGE_FIELD_COLUMNS),'SKU'];
const detail = [header,['Alpha','Inhouse','Moto G',...Array(22).fill(''),'India, ROW']];
const fixtureData = () => {let n=0;return model.importRoadmapMatrix(matrix,()=>`id-${++n}`,detail);};
test('normalized records preserve matrix cells, empty axes, cancellation and SKU meanings',()=>{
 const data=fixtureData(), view=model.roadmapDatabaseView(data);
 assert.deepEqual(view,{prices:['1999','999'],months:['2026-01','2026-02','2027-01'],cells:{1999:{'2026-01':'Alpha\n~~Beta~~','2027-01':'Gamma'},999:{'2026-02':'Delta'}}});
 assert.equal(data.entries.length,4); assert.equal(data.projects.length,4);
 assert.deepEqual(data.skus.map(row=>row.sku),['India','ROW']);
 assert.equal(model.onepageDatabaseRows(data)[0].SKU,'India, ROW');
 assert.equal(model.onepageDatabaseRows(data)[0]['Product Family'],'Moto G');
 assert.equal(data.entries[0].project_id,data.projects[0].project_id);
});
test('a master project rename changes the display without changing the roadmap relationship',()=>{
 const data=fixtureData(), id=data.entries[0].entry_id;
 data.projects[0].project_name='Renamed';
 assert.equal(model.roadmapDatabaseView(data).cells[1999]['2026-01'],'Renamed\n~~Beta~~');
 assert.equal(data.entries[0].entry_id,id);
});
test('stable IDs, partial detail edits, clear, add/remove months and years',()=>{
 let n=0; const uuid=()=>`new-${++n}`; let data=fixtureData();const id=data.entries[0].entry_id;
 data=model.changeRoadmap(data,{action:'setCell',price:'1,999',month:'2026-01',value:'~~Alpha~~\nBeta'},uuid);
 assert.equal(data.entries.find(row=>row.entry_id===id).is_cancelled,true);
 data=model.changeRoadmap(data,{action:'saveDetails',project:'Alpha',fields:{Memory:'8+128GB',SKU:'NA, NA, ROW'}},uuid);
 assert.equal(model.onepageDatabaseRows(data)[0]['Product Family'],'Moto G');
 assert.equal(model.onepageDatabaseRows(data)[0].Memory,'8+128GB');
 assert.equal(model.onepageDatabaseRows(data)[0].SKU,'NA, ROW');
 data=model.changeRoadmap(data,{action:'setCell',price:'1999',month:'2026-01',value:''},uuid);
 assert.equal(model.roadmapDatabaseView(data).cells[1999]['2026-01'],undefined);
 assert.equal(data.projects.length,4); // Clearing placement never deletes product specifications.
 data=model.changeRoadmap(data,{action:'addYear',year:'2028'},uuid); assert.equal(data.months.length,15);
 data=model.changeRoadmap(data,{action:'deleteYear',year:'2028'},uuid);assert.equal(data.months.length,3);
 data=model.changeRoadmap(data,{action:'addMonth',month:'2025-12'},uuid); assert.equal(model.roadmapDatabaseView(data).months[0],'2025-12');
 data=model.changeRoadmap(data,{action:'deleteMonth',month:'2027-01'},uuid);assert.equal(data.entries.some(row=>row.launch_month==='2027-01'),false);
 data=model.changeRoadmap(data,{action:'addPrice',price:'2999'},uuid);assert.equal(model.roadmapDatabaseView(data).prices[0],'2999');
 assert.throws(()=>model.changeRoadmap(data,{action:'addPrice',price:'2,999'},uuid),/已存在/);
});
test('ambiguous migration data and invalid references fail instead of losing records',()=>{
 assert.throws(()=>model.importRoadmapMatrix([...matrix,[1999,'Other']],()=>Math.random().toString()),/重复/);
 const data=fixtureData();data.entries[0].project_id='missing';assert.throws(()=>model.validateRoadmapDatabase(data),/reference/);
 assert.throws(()=>model.roadmapMonth('2026-13'),/YYYY-MM/);
 assert.throws(()=>model.roadmapPrice(''),/Price/);
});

const storeSource=ts.transpileModule(readFileSync(new URL('../src/lib/roadmap-database-store.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function storeFixture(){
 const titles={entries:'Roadmap',prices:'Roadmap_prices',months:'Roadmap_months',projects:'Onepage',skus:'Onepage_skus'};
 const tables=Object.keys(titles), data=fixtureData();
 const grids=Object.fromEntries(tables.map(t=>[titles[t],[model.ROADMAP_COLUMNS[t],...data[t].map(row=>model.ROADMAP_COLUMNS[t].map(c=>row[c]))]]));
 const calls={reads:0,writes:[]};const env={};let uuid=0;
 const api={spreadsheets:{get:async()=>({data:{sheets:tables.filter(t=>grids[titles[t]]).map((t)=>({properties:{sheetId:tables.indexOf(t),title:titles[t],gridProperties:{rowCount:1000}}}))}}),values:{batchGet:async({ranges})=>{calls.reads++;return{data:{valueRanges:ranges.map(range=>({values:structuredClone(grids[range.slice(1,-1)])}))}};}},batchUpdate:async({requestBody})=>{
  calls.writes.push(requestBody.requests);
  for(const {updateCells:r,addSheet,appendCells,deleteDimension} of requestBody.requests){
   if(addSheet){const {sheetId,title}=addSheet.properties;tables[sheetId]=title;titles[title]=title;grids[title]=[];continue;}
   if(appendCells){grids[titles[tables[appendCells.sheetId]]].push(...appendCells.rows.map(row=>Array.from(row.values,c=>c.userEnteredValue.stringValue)));continue;}
   if(deleteDimension){const {sheetId,startIndex,endIndex}=deleteDimension.range;grids[titles[tables[sheetId]]].splice(startIndex,endIndex-startIndex);continue;}
   if(!r)continue;
   if(r.start){const row=grids[titles[tables[r.start.sheetId]]][r.start.rowIndex]??=[];row.splice(r.start.columnIndex,r.rows[0].values.length,...r.rows[0].values.map(c=>c.userEnteredValue.stringValue));continue;}
   const title=titles[tables[r.range.sheetId]]; grids[title]=[grids[title][0],...r.rows.map(row=>row.values.map(cell=>Object.values(cell.userEnteredValue)[0]))];}return{data:{}};
 }}};
 const exports={};runInNewContext(storeSource,{exports,process:{env},structuredClone,require:name=>name==='node:crypto'?{randomUUID:()=>`new-${++uuid}`,randomInt:()=>17}:name==='./read-cache'?cache:model});
 return{store:exports,api,calls,env,grids};
}
test('each project has one assignment; switching team and assignment is atomic',async()=>{
 const {store,api,grids,calls}=storeFixture();
 const save=fields=>store.writeRoadmapDatabase(api,'test','Roadmap',{action:'saveDetails',project:'Alpha',fields});
 await save({Memory:'8 GB'});assert.equal(grids.Onepage_design_assignments,undefined);
 await save({'Design Team':'Inhouse','Design Assignment':'pd:PD1'});
 const id=grids.Onepage[1][0];await save({'Design Team':'Inhouse','Design Assignment':'pd:PD2'});
 assert.deepEqual(grids.Onepage_design_assignments,[['project_id','design_option_key'],[id,'pd:PD2']]);
 const count=calls.writes.length;
 await save({'Design Team':'ODM','Design Assignment':''});assert.equal(calls.writes.length,count+1);assert.equal(grids.Onepage_design_assignments.length,1);
 await save({'Design Team':'ODM','Design Assignment':'vendor:Vendor1'});
 await save({Memory:'16 GB'});assert.equal(grids.Onepage_design_assignments[1][1],'vendor:Vendor1');
 await save({'Design Team':'ODM','Design Assignment':''});assert.equal(grids.Onepage_design_assignments.length,1);
 await save({'Design Team':'Inhouse','Design Assignment':''});assert.equal(grids.Onepage_design_assignments.length,1);
});
test('Roadmap and Onepage share reads; concurrent writes serialize fresh snapshots atomically',async()=>{
 const {store,api,calls}=storeFixture();
 await Promise.all([store.cachedRoadmapDatabase(api,'test','Roadmap'),store.cachedRoadmapDatabase(api,'test','Roadmap')]); assert.equal(calls.reads,1);
 await Promise.all([
  store.writeRoadmapDatabase(api,'test','Roadmap',{action:'setCell',price:'999',month:'2026-01',value:'Added'}),
  store.writeRoadmapDatabase(api,'test','Roadmap',{action:'saveDetails',project:'Alpha',fields:{Memory:'new'}}),
 ]);
 assert.equal(calls.writes.length,2);
 const {data}=await store.cachedRoadmapDatabase(api,'test','Roadmap');
 assert.equal(model.roadmapDatabaseView(data).cells[999]['2026-01'],'Added');
 assert.equal(model.onepageDatabaseRows(data)[0].Memory,'new');
 assert.equal(calls.writes[0].filter(r=>r.updateCells).length,2); // New project and placement are one batch.
});
test('maintenance prevents all writes; incomplete migration never falls back silently',async()=>{
 const {store,api,calls,env,grids}=storeFixture();env.ROADMAP_READ_ONLY='1';
 await assert.rejects(store.writeRoadmapDatabase(api,'test','Roadmap',{action:'addPrice',price:'10'}),/维护/);assert.equal(calls.writes.length,0);
 delete grids.Onepage_skus;await assert.rejects(store.readRoadmapDatabase(api,'test','Roadmap'),/不完整/);
});
test('a classification rename writes only matching cells even with an empty historical sheet row',async()=>{
 const {store,api,grids,calls}=storeFixture();grids.Onepage.splice(1,0,[]);
 const before=structuredClone(grids),expected=structuredClone(grids);
 expected.Onepage[2][3]='Moto G series';
 const change={action:'renameClassification',column:'product_family',names:['Moto G'],name:'Moto G series'};
 await store.writeRoadmapDatabase(api,'test','Roadmap',change);
 assert.notDeepEqual(grids,before);assert.deepEqual(grids,expected);
 await store.writeRoadmapDatabase(api,'test','Roadmap',change);assert.equal(calls.writes.length,1);
});
