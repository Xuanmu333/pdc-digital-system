import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {COMPONENT_OVERVIEW_SHEETS,isStandardOrSpecialHeader,normalizeStandardValueColors} from '../src/lib/component-standard.ts';
const colors={Display:{Standard:{backgroundColor:'#dceaff',color:'#164f91'},Special:{backgroundColor:'#ffeedd',color:'#882211'}},Audio:{Standard:{backgroundColor:'#eeeeee',color:'#111111'}}};
test('standard labels recognize header case and spacing and only accept safe per-table colors',()=>{
 assert.equal(isStandardOrSpecialHeader(' Standard  or Special '),true);
 assert.equal(isStandardOrSpecialHeader('Standard or Specail'),true);
 assert.equal(isStandardOrSpecialHeader('Standard name'),false);
 const clean=normalizeStandardValueColors({...colors,Display:{...colors.Display,Invalid:{color:'red',backgroundColor:'url(unsafe)'}},Unknown:colors.Display});
 assert.deepEqual(clean.Display,colors.Display);assert.deepEqual(clean.Audio,colors.Audio);assert.equal(clean.Unknown,undefined);
 assert.deepEqual(normalizeStandardValueColors(null),{});
});
let settings=[['Component Standard Overview','','','','','','','',JSON.stringify({Display:['Standard or Special']}),'[]','{}','[]','{}','keep-card-order']];
const writes=[];
globalThis.__overviewColorsSheets={spreadsheets:{values:{
 batchGet:async()=>({data:{valueRanges:[...COMPONENT_OVERVIEW_SHEETS.map(()=>({values:[['Project','Standard or Special'],['Example','Standard']]})),{values:settings}]}}),
 update:async(input)=>{writes.push(input);return {data:{}}},
 batchUpdate:async(input)=>{for(const entry of input.requestBody.data){writes.push(entry);if(entry.range.endsWith('O2'))settings[0][14]=entry.values[0][0];else entry.values[0].forEach((value,i)=>settings[0][i]=value)}return {data:{}}},
 append:async(input)=>{writes.push(input);settings=input.requestBody.values;return {data:{updates:{updatedRange:"'Component Settings'!A2:O2"}}}},
 }}};
const source=new URL('../src/',import.meta.url);
const hook=registerHooks({resolve(s,c,next){if(s==='googleapis')return next('data:text/javascript,'+encodeURIComponent('export const google={auth:{GoogleAuth:class{}},sheets:()=>globalThis.__overviewColorsSheets}'),c);if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',source).href,c);if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.startsWith(source.href))return next(`${s}.ts`,c);return next(s,c)}});
const {readComponentOverview,saveComponentOverviewConfig}=await import('../src/lib/component-sheets.ts');hook.deregister();
const oldId=process.env.COMPONENT_SPREADSHEET_ID;process.env.COMPONENT_SPREADSHEET_ID='test-only';
after(()=>{delete globalThis.__overviewColorsSheets;if(oldId===undefined)delete process.env.COMPONENT_SPREADSHEET_ID;else process.env.COMPONENT_SPREADSHEET_ID=oldId});
test('overview colors persist and reload separately from existing card order and raw tables',async()=>{
 const current=await readComponentOverview(true);assert.deepEqual(current.config.standardValueColors.Display,{});
 await saveComponentOverviewConfig({...current.config,standardValueColors:colors});
 assert.equal(settings[0][13],'keep-card-order');
 assert.ok(writes.every(w=>w.range.startsWith("'Component Settings'!")));
 const loaded=await readComponentOverview(true);
 assert.deepEqual(loaded.config.standardValueColors.Display,colors.Display);assert.deepEqual(loaded.config.cardFields,current.config.cardFields);
 settings[0][14]='invalid JSON';assert.deepEqual((await readComponentOverview(true)).config.cardFields,current.config.cardFields);
 settings=[];const empty=await readComponentOverview(true);
 await saveComponentOverviewConfig({...empty.config,standardValueColors:colors});
 assert.deepEqual((await readComponentOverview(true)).config.standardValueColors.Audio,colors.Audio);
});
