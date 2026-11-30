import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';

test('layout-only edits survive reload in both directions without changing the standard fields',async t=>{
  let stored;
  const oldId=process.env.ACCESS_REQUESTS_SPREADSHEET_ID;
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID='test-workbook';
  t.after(()=>{if(oldId===undefined)delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID;else process.env.ACCESS_REQUESTS_SPREADSHEET_ID=oldId;delete globalThis.__layoutGoogle;});
  globalThis.__layoutGoogle={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{values:{
    get:async()=>({data:{values:[['scope','heatmap','fields_json'],stored]}}),
    update:async({requestBody})=>{[stored]=requestBody.values;},
  }}})};
  const hook=registerHooks({resolve(s,c,next){if(s==='googleapis')return next('data:text/javascript,export const google=globalThis.__layoutGoogle',c);return next(s.startsWith('.')&&c.parentURL?.includes('/src/lib/')&&!/\.\w+$/.test(s)?s+'.ts':s,c);}});
  t.after(()=>hook.deregister());
  const {standardCards}=await import('../src/lib/heatmap-standards.ts');
  const {readHeatmapTemplates,saveHeatmapTemplate}=await import('../src/lib/heatmap-standard-store.ts');
  const scope='iot:Watch/Band',sheet='SW Heatmap',fields=standardCards(scope,sheet);
  stored=[scope,sheet,JSON.stringify(fields)];
  let previous=null;
  for(const groupLayout of ['vertical','horizontal',null]){
    assert.equal(await saveHeatmapTemplate({scope,sheet,fields,groupLayout},fields,previous),true);
    const [reloaded]=await readHeatmapTemplates();
    assert.equal(reloaded.groupLayout,groupLayout);
    assert.deepEqual(reloaded.fields,fields);
    assert.equal(await saveHeatmapTemplate({scope,sheet,fields,groupLayout:previous},fields,previous),false);
    previous=groupLayout;
  }
  for(const [overrides,expected] of [[{Device:'vertical','CA & Cloud & AI':'vertical'},'vertical'],[{Device:'vertical','CA & Cloud & AI':'horizontal'},null]]){
    stored=[scope,sheet,JSON.stringify({fields,groupLayout:'horizontal',groupLayouts:overrides})];
    assert.equal(await saveHeatmapTemplate({scope,sheet,fields,groupLayout:'horizontal'},fields,expected),true);
    assert.equal(Object.hasOwn(JSON.parse(stored[2]),'groupLayouts'),false);
  }
});
