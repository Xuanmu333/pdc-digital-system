import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';

const calls=[];
globalThis.__antNfcTestGoogle={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{get:async()=>({data:{sheets:[{properties:{sheetId:0,title:'Phone'}}]}}),batchUpdate:async args=>calls.push(['structure',args]),values:{batchUpdate:async args=>calls.push(['values',args])}}})};
const source=new URL('../src/',import.meta.url);
const hooks=registerHooks({resolve(s,c,next){if(s==='googleapis')return{url:'test:nfc-google',shortCircuit:true};if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',source).href,c);return next(s,c);},load(url,c,next){if(url==='test:nfc-google')return{format:'module',shortCircuit:true,source:'export const google=globalThis.__antNfcTestGoogle;'};return next(url,c);}});
const{saveFunctionTable}=await import('../src/lib/function-data-sheets.ts');hooks.deregister();
const current={sheet:'Phone',headers:['Project','NFC Size (X*Y or D=x, mm)'],rows:[['Old','25*33'],['Circle','D=55'],['Area','750mm²']],hasHeaderRow:true};
const columnLayout=[{source:0,header:'Project'},{source:1,header:current.headers[1]},{source:null,header:'NFC Shape'}];

test('structured NFC saves typed numbers and rejects stale headers and incompatible fields before mutation',async()=>{
 calls.length=0;
 const table={sheet:'Phone',hasHeaderRow:true,headers:['Project','NFC Shape','NFC Diameter (mm)','NFC Length (mm)','NFC Width (mm)','NFC Area (mm²)'],rows:[['Circle','Circle','55','','','']]};
 await assert.rejects(saveFunctionTable('ant','phone',{expectedHeaders:current.headers,cells:[{row:0,column:2,value:'60'}]},table),/Reload/);
 await assert.rejects(saveFunctionTable('ant','phone',{cells:[{row:0,column:2,value:'D=60'}]},table),/positive number/);
 await assert.rejects(saveFunctionTable('ant','phone',{cells:[{row:0,column:3,value:'25'}]},table),/not used/);
 assert.equal(calls.length,0);
 await saveFunctionTable('ant','phone',{expectedHeaders:table.headers,cells:[{row:0,column:2,value:'60.5'}]},table);
 assert.equal(calls[0][1].requestBody.data[0].values[0][0],60.5);
 calls.length=0;
});

test('server rejects invalid NFC before any sheet mutation and safely appends only the shape column',async()=>{
 await assert.rejects(saveFunctionTable('ant','phone',{columnLayout,cells:[{row:0,column:1,value:'30*40mm'},{row:0,column:2,value:'Rectangle'}]},current),/Rectangular NFC/);assert.equal(calls.length,0);
 await saveFunctionTable('ant','phone',{columnLayout,cells:[{row:0,column:2,value:'Rectangle'},{row:1,column:2,value:'Circle'},{row:2,column:2,value:'Irregular'}]},current);
 assert.equal(calls.length,2);
 const structure=calls[0][1].requestBody.requests;
 assert.deepEqual(structure,[{insertDimension:{range:{sheetId:0,dimension:'COLUMNS',startIndex:2,endIndex:3},inheritFromBefore:true}}]);
 const values=calls[1][1].requestBody.data;
 assert.ok(values.some(item=>item.range==="'Phone'!C1"&&item.values[0][0]==='NFC Shape'));
 assert.ok(values.every(item=>!/^'Phone'![AB][2-9]/.test(item.range)),'Existing project names and NFC values must never be rewritten by shape migration');
 calls.length=0;
 const refreshed={...current,headers:[...current.headers,'NFC Shape'],rows:current.rows.map(row=>[...row,''])};
 await assert.rejects(saveFunctionTable('ant','phone',{columnLayout,cells:[]},refreshed),/Reload/);assert.equal(calls.length,0,'A concurrently added shape column must not be duplicated');
 await assert.rejects(saveFunctionTable('ant','phone',{cells:[{row:0,column:1,value:'750'},{row:0,column:2,value:'Irregular'}]},refreshed),/Irregular NFC/);assert.equal(calls.length,0);
});
