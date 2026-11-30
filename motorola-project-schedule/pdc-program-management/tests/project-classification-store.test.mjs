import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {google} from 'googleapis';
const hook=registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!/\.\w+$/.test(s)&&c.parentURL?.includes('/src/lib/')?s+'.ts':s,c);}});
const {deleteClassification,moveClassification,readClassifications,saveClassification}=await import('../src/lib/project-classification-store.ts');
hook.deregister();

test('deletion checks current identity, children and project usage before removing exactly one row',async()=>{
 const catalog=[['kind','stable_key','name','product_category'],['team','Inhouse','Inhouse'],['family','old','Wearable','IoT']];
 const children=[['kind','stable_key','name'],['pd','pd3','PD III'],['vendor','v1','Vendor 1']];
 const original=google.sheets,oldId=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
 process.env.ACCESS_REQUESTS_SPREADSHEET_ID='test';
 const table=range=>range.startsWith('project_design_options!')?children:catalog;
 google.sheets=()=>({spreadsheets:{values:{get:async({range})=>({data:{values:structuredClone(table(range))}})},
   get:async({ranges})=>({data:{sheets:[{properties:{sheetId:table(ranges[0])===catalog?1:2}}]}}),
   batchUpdate:async({requestBody:{requests:[{deleteDimension:{range}}]}})=>{
     assert.equal(range.endIndex,range.startIndex+1);assert.equal(range.dimension,'ROWS');
     (range.sheetId===1?catalog:children).splice(range.startIndex,1);
   }}});
 const family={kind:'family',key:'old',previousName:'Wearable',previousCategory:'IoT'};
 try{
   await assert.rejects(deleteClassification({...family,previousName:'stale'},async()=>{}),/changed/);
   await assert.rejects(deleteClassification({kind:'team',key:'Inhouse',previousName:'Inhouse',previousCategory:''},async()=>{}),/child options/);
   await assert.rejects(deleteClassification(family,async()=>{throw Error('in use');}),/in use/);
   assert.equal(catalog.length,3);assert.equal(children.length,3);
   await deleteClassification(family,async item=>assert.equal(item.key,'old'));
   assert.deepEqual(catalog.slice(1),[['team','Inhouse','Inhouse']]);
   await deleteClassification({kind:'pd',key:'pd3',previousName:'PD III',previousCategory:''},async()=>{});
   assert.deepEqual(children.slice(1),[['vendor','v1','Vendor 1']]);
 }finally{google.sheets=original;if(oldId===undefined)delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID;else process.env.ACCESS_REQUESTS_SPREADSHEET_ID=oldId;}
});

test('sheet row order survives reload, with correct header offset and retryable history updates',async()=>{
 const header=['kind','stable_key','name','product_category'];
 const sheet=[header,['team','ODM','ODM'],...['A','B','C'].map(n=>['family',n,n,'IoT'])];
 const original=google.sheets, id=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
 process.env.ACCESS_REQUESTS_SPREADSHEET_ID='test';
 let updates=0;
 google.sheets=()=>({spreadsheets:{
   values:{get:async()=>({data:{values:structuredClone(sheet)}}),update:async({range,requestBody})=>{assert.equal(range,'project_classifications!A3:D3');sheet[2]=requestBody.values[0];updates++;}},
   get:async()=>({data:{sheets:[{properties:{sheetId:17}}]}}),
   batchUpdate:async({requestBody:{requests:[{moveDimension:{source,destinationIndex}}]}})=>{
     assert.equal(source.sheetId,17);assert.equal(source.dimension,'ROWS');assert.equal(source.endIndex,source.startIndex+1);
     const [row]=sheet.splice(source.startIndex,1);
     sheet.splice(destinationIndex-(destinationIndex>source.startIndex?1:0),0,row);
   },
 }});
 try{
   assert.equal((await readClassifications())[0].category,'');
   for(const [key,target,before,after] of [['A','C',['A','B','C'],['B','C','A']],['A','B',['B','C','A'],['A','B','C']]]){
     const input={kind:'family',key,target,previousOrder:before};
     assert.deepEqual((await moveClassification(input)).slice(1).map(r=>r.key),after);
     assert.deepEqual((await readClassifications()).slice(1).map(r=>r.key),after);
     await assert.rejects(moveClassification(input),/order changed/);
   }
   assert.deepEqual(sheet.slice(0,2),[header,['team','ODM','ODM']]);
   const edit={kind:'family',key:'A',name:'New',category:'IoT',previousName:'A',previousCategory:'IoT'};
   await assert.rejects(saveClassification(edit,async()=>{throw Error('Sync failed');}),/Sync failed/);assert.equal(updates,0);
   const previous=[];const sync=async(_,name)=>{previous.push(name);};
   await saveClassification(edit,sync);
   await saveClassification({...edit,previousName:'B'},sync);
   await saveClassification({...edit,name:'Next',previousName:'New'},sync);
   assert.deepEqual(previous,['A','New']);assert.equal(updates,2);
 }finally{google.sheets=original;if(id===undefined)delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID;else process.env.ACCESS_REQUESTS_SPREADSHEET_ID=id;}
});
