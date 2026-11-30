import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {BASE,EXTRA} from '../src/lib/thermal-mdu30.ts';

test('saving appends typed readings and extends the actual header once, without touching legacy rows or templates',async()=>{
 const history={sheet:'Thermal MDU30 ',headers:[...BASE],rows:[['Previous','V09','General Test','Video','41']]};
 const scenario=[['scenario_id','scenario_name','version_code','scenario_order','ambient_c','duration_min','category'],['s','Video','V10','1','35','10','General Test']];
 const fields=[['scenario_id','field_code','field_label','field_order','value_type','slot_start','limit_kind','limit_c'],['s','front','Front','1','decimal','1','specified','48']];
 let writes=0,invalidations=0;
 const sheets={spreadsheets:{get:async()=>({data:{sheets:[{properties:{title:history.sheet,sheetId:71,gridProperties:{columnCount:26}}}]}}),values:{batchGet:async()=>({data:{valueRanges:[{values:scenario},{values:fields}]}})},batchUpdate:async({requestBody:{requests}})=>{
   writes++;assert.deepEqual(requests.map(r=>Object.keys(r)[0]),['updateCells','appendCells']);const [header,data]=requests;
   assert.deepEqual(header.updateCells.start,{sheetId:71,rowIndex:0,columnIndex:10});assert.equal(data.appendCells.sheetId,71);
   history.headers.push(...header.updateCells.rows[0].values.map(c=>c.userEnteredValue.stringValue));assert.deepEqual(history.headers,[...BASE,...EXTRA]);
   for(const row of data.appendCells.rows){assert.deepEqual(row.values[4].userEnteredValue,{numberValue:43.5});history.rows.push(row.values.map(c=>String(c.userEnteredValue?.numberValue??c.userEnteredValue?.stringValue??'')));}
 }}};
 globalThis.thermalSheetFixture={sheets,history,invalidate:()=>invalidations++};
 const mock='data:text/javascript,'+encodeURIComponent('export const functionSpreadsheetId=()=>"test",getFunctionSheets=()=>globalThis.thermalSheetFixture.sheets,readFunctionTable=async()=>globalThis.thermalSheetFixture.history,invalidateFunctionProjectNames=()=>globalThis.thermalSheetFixture.invalidate();');
 const hook=registerHooks({resolve(s,c,next){if(s==='./function-data-sheets')return next(mock,c);if(['./thermal-mdu30','./read-cache'].includes(s))return next(s+'.ts',c);return next(s,c);}});
 try{
  const {appendThermalRun}=await import('../src/lib/thermal-mdu30-store.ts');
  const run={id:crypto.randomUUID(),form:'Foldable',version:'V10',project:'QA',entries:['Close','Open'].map(posture=>({scenario:'s',posture,values:{'front:1':'43.5'}}))};
  const first=await appendThermalRun(run);assert.equal(first.rows.length,2);const retry=await appendThermalRun(run);assert.deepEqual(first,retry);assert.equal(writes,1);assert.equal(invalidations,1);
  assert.equal(history.rows[0].length,5);assert.deepEqual(history.rows.slice(1).map(r=>r[11]),['Close','Open']);
  await assert.rejects(appendThermalRun({...run,form:'Bar'}));assert.equal(writes,1);
 }finally{hook.deregister();delete globalThis.thermalSheetFixture;}
});
