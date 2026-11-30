import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after} from 'node:test';
const uploadDirectory=await mkdtemp(join(tmpdir(),'automation-covers-test-'));
const previousUploadDirectory=process.env.AUTOMATION_UPLOAD_DIR;
process.env.AUTOMATION_UPLOAD_DIR=uploadDirectory;
after(async()=>{if(previousUploadDirectory===undefined)delete process.env.AUTOMATION_UPLOAD_DIR;else process.env.AUTOMATION_UPLOAD_DIR=previousUploadDirectory;await rm(uploadDirectory,{recursive:true,force:true})});
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTools, encodeTools, decodeTools, safeURL, readTools, saveTools, toolHeaders } from '../src/lib/automation/tool-store.mjs';
import {sheets} from '../src/lib/automation/plan-store.mjs';
const tool = {id:'tool-1',name:'Report Studio',summary:'Weekly reports',description:'A description',category:'Reporting',status:'Pilot',owner:'PMO',tags:'reports, weekly',url:'https://example.com',cover:'',workstreamIds:['plan-1','plan-2']};
test('tool fields and multiple workstream links roundtrip',()=>assert.deepEqual(decodeTools(encodeTools([tool])),[tool]));
test('reject unsafe links and image URLs',()=>{for(const url of ['javascript:alert(1)','data:text/html,test','https://user:password@example.com']){assert.equal(safeURL(url),false);assert.throws(()=>validateTools([{...tool,cover:url}]))}});
test('reject missing descriptions, unknown stages and duplicate IDs',()=>{assert.throws(()=>validateTools([{...tool,summary:' '}])) ;assert.throws(()=>validateTools([{...tool,status:'Unknown'}]));assert.throws(()=>validateTools([tool,tool]))});
test('reject invalid or corrupt workstream links',()=>{assert.throws(()=>validateTools([{...tool,workstreamIds:'plan-1'}]));const rows=encodeTools([tool]);rows[1][10]='invalid';assert.throws(()=>decodeTools(rows))});
test('reject schema changes and preserve empty sheets',()=>{assert.deepEqual(decodeTools([]),[]);assert.throws(()=>decodeTools([['Name']]))});
test('treat formula-like descriptions as strings',()=>assert.equal(encodeTools([{...tool,summary:'=SUM(A1:A5)'}])[1][2],'=SUM(A1:A5)'));

const profile={...tool,problem:'Scenario: trial production\nCurrent process: manual submission',description:'Generate the required BR template.',benefits:'60 min → 10 min\n8 times per project\n6.7 hours saved\nFewer errors',owner:'Contributor A\nContributor B',version:'v3.0',language:'Python',sopUrl:'https://docs.google.com/presentation/d/example/edit'};
test('structured profiles roundtrip and legacy 11-column rows remain readable',()=>{
 assert.deepEqual(decodeTools(encodeTools([profile])),[profile]);
 assert.deepEqual(decodeTools(encodeTools([tool]).map(row=>row.slice(0,11))),[tool]);
 for(const sopUrl of ['javascript:alert(1)','https://user:secret@example.test'])assert.throws(()=>validateTools([{...profile,sopUrl}]));
 assert.throws(()=>validateTools([{...profile,benefits:'x'.repeat(5001)}]));
 assert.throws(()=>validateTools([{...profile,version:3}]));
 const rows=encodeTools([profile]);rows[0][11]='Wrong column';assert.throws(()=>decodeTools(rows));
});
test('saving a profile expands a legacy sheet without losing old fields; clearing fields persists',async()=>{
 const original={get:sheets.spreadsheets.get,values:sheets.spreadsheets.values.get,batch:sheets.spreadsheets.batchUpdate};
 const properties={sheetId:11,title:'Automation Tools',gridProperties:{rowCount:1000,columnCount:11}};
 let raw=encodeTools([tool]).map(row=>row.slice(0,11)),batches=0;
 sheets.spreadsheets.get=async()=>({data:{sheets:[{properties}]}});
 sheets.spreadsheets.values.get=async({range})=>{assert.ok(range.includes(properties.gridProperties.columnCount===11?'A1:K':'A1:P'));return {data:{values:raw}}};
 sheets.spreadsheets.batchUpdate=async({requestBody:{requests}})=>{
  batches++;
  for(const r of requests){
   if(r.updateSheetProperties)Object.assign(properties.gridProperties,r.updateSheetProperties.properties.gridProperties);
   if(r.updateCells){assert.equal(r.updateCells.range.endColumnIndex,toolHeaders.length);raw=r.updateCells.rows.map(row=>row.values.map(cell=>cell.userEnteredValue?.stringValue||''))}
  }
  return {data:{}};
 };
 try{
  const before=await readTools();assert.deepEqual(before.tools,[tool]);
  const saved=await saveTools([profile],before.revision);
  assert.equal(batches,1);assert.equal(properties.gridProperties.columnCount,16);assert.deepEqual(saved.tools,[profile]);
  const cleared=await saveTools([tool],saved.revision);assert.deepEqual(cleared.tools,[tool]);
 }finally{sheets.spreadsheets.get=original.get;sheets.spreadsheets.values.get=original.values;sheets.spreadsheets.batchUpdate=original.batch}
});
