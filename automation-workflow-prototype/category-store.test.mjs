import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canEditCategories} from './category-auth.mjs';
import {categories,validateCategoryNames,prepareCategoryChange,readTools,saveCategories,encodeTools} from './tool-store.mjs';
import {sheets} from './plan-store.mjs';
const tool={id:'t1',name:'Report',summary:'Summary',description:'',category:'Reporting',status:'Pilot',owner:'',tags:'',url:'',cover:'',workstreamIds:[]};
const entries=categories.map(name=>({original:name,name}));
test('only the trusted PDC owner capability grants editing; anonymous and failed auth deny',async()=>{
 let called=false;
 assert.equal(await canEditCategories({headers:{}},async()=>{called=true}),false);assert.equal(called,false);
 const req={headers:{cookie:'test-session=fake'}};
 for(const session of [{},{email:'user@example.test',role:'super_admin',canAdmin:false},{email:'user@example.test',canAdmin:'true'},{canAdmin:true}]){
  assert.equal(await canEditCategories(req,async()=>Response.json(session)),false);
 }
 assert.equal(await canEditCategories(req,async(url,options)=>{assert.equal(new URL(url).pathname,'/api/me');assert.equal(options.redirect,'error');return Response.json({email:'owner@example.test',canAdmin:true})}),true);
 assert.equal(await canEditCategories(req,async()=>{throw new Error('unavailable')}),false);
 assert.equal(await canEditCategories(req,async()=>new Response('',{status:503})),false);
});
test('reject blank, duplicate, reserved and oversized category lists',()=>{
 for(const names of [[],[' '],['Reports',' reports '],['All tools'],['x'.repeat(81)],Array.from({length:31},(_,i)=>String(i))])assert.throws(()=>validateCategoryNames(names));
 assert.deepEqual(validateCategoryNames([' Reports ']),['Reports']);
});
test('rename migrates linked tools and removal cannot orphan tools',()=>{
 const changed=entries.map(e=>({...e,name:e.name==='Reporting'?'Insights':e.name}));
 assert.equal(prepareCategoryChange(changed,{categories,tools:[tool]}).tools[0].category,'Insights');
 assert.throws(()=>prepareCategoryChange(entries.filter(e=>e.original!=='Reporting'),{categories,tools:[tool]}));
 assert.throws(()=>prepareCategoryChange([{original:'Unknown',name:'Unknown'}],{categories,tools:[]}));
 assert.equal(prepareCategoryChange(entries.filter(e=>e.original!=='Quality'),{categories,tools:[tool]}).names.includes('Quality'),false);
});
test('sheet save is atomic, persistent and rejects stale revisions',async()=>{
 const original={get:sheets.spreadsheets.get,values:sheets.spreadsheets.values.get,batch:sheets.spreadsheets.batchUpdate};
 const data=new Map([[11,encodeTools([tool])]]);let batches=0;
 const properties=[{sheetId:11,title:'Automation Tools',gridProperties:{rowCount:1000,columnCount:11}}];
 sheets.spreadsheets.get=async()=>({data:{sheets:properties.map(p=>({properties:p}))}});
 sheets.spreadsheets.values.get=async({range})=>({data:{values:data.get(properties.find(p=>range.startsWith("'"+p.title+"'!")).sheetId)}});
 sheets.spreadsheets.batchUpdate=async({requestBody:{requests}})=>{
  batches++;assert.ok(requests.some(r=>r.updateCells?.start?.columnIndex===4));assert.ok(requests.some(r=>r.updateCells?.range?.startColumnIndex===0));
  for(const r of requests){
   if(r.addSheet){properties.push(r.addSheet.properties);data.set(r.addSheet.properties.sheetId,[])}
   if(r.updateCells){const u=r.updateCells,at=u.start||{sheetId:u.range.sheetId,rowIndex:u.range.startRowIndex,columnIndex:u.range.startColumnIndex};const rows=data.get(at.sheetId);u.rows.forEach((row,i)=>{rows[at.rowIndex+i]??=[];row.values.forEach((cell,j)=>rows[at.rowIndex+i][at.columnIndex+j]=cell.userEnteredValue?.stringValue||'')})}
  }
  return {data:{}};
 };
 try{
  const before=await readTools();
  const changed=entries.map(e=>({...e,name:e.name==='Reporting'?'Insights':e.name}));
  const after=await saveCategories(changed,before.revision);
  assert.equal(after.tools[0].category,'Insights');assert.ok(after.categories.includes('Insights'));
  assert.deepEqual((await readTools()).categories,after.categories);
  await assert.rejects(saveCategories(changed,before.revision),e=>e.status===409);assert.equal(batches,1);
 }finally{sheets.spreadsheets.get=original.get;sheets.spreadsheets.values.get=original.values;sheets.spreadsheets.batchUpdate=original.batch}
});
