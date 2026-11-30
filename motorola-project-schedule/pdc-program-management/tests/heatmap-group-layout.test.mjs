import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
const hook=registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!/\.\w+$/.test(s)&&c.parentURL?.includes('/src/lib/')?s+'.ts':s,c);}});
const {resolveHeatmap,standardCards}=await import('../src/lib/heatmap-standards.ts');
hook.deregister();
const scope='iot:Watch/Band',sheet='SW Heatmap',saved={custom:[],hidden:[],order:[]};
test('every product type and map supports one optional direction, including unnamed fields',()=>{
 for(const product of ['phone','iot:Watch/Band','iot:Earbuds','iot:New family'])for(const map of ['HW Heatmap','SW Heatmap','Camera Heatmap']){
   const fields=standardCards(product,map);
   const render=groupLayout=>resolveHeatmap([{scope:product,sheet:map,fields,groupLayout}],product,map,{},saved);
   const baseline=resolveHeatmap([],product,map,{},saved);
   for(const direction of ['horizontal','vertical'])assert.equal(render(direction).groupLayout,direction);
   assert.equal(render(null).groupLayout,baseline.groupLayout);
 }
});
test('new and previously saved Watch/Band SW templates use rows; Camera and other scopes keep columns',()=>{
 for(const templates of [[],[{scope,sheet,fields:standardCards(scope,sheet)}]]){
   const watch=resolveHeatmap(templates,scope,sheet,{},saved);
   assert.equal(watch.groupLayout,'horizontal');
   assert.deepEqual(watch.groupNames,['Device','CA & Cloud & AI']);
   for(const family of [scope,'phone','iot:Earbuds']){
     const camera=resolveHeatmap(templates,family,'Camera Heatmap',{},saved);
     assert.equal(camera.groupLayout,'vertical');assert.deepEqual(camera.groupNames,['HW','IQ','SW','UX']);
   }
 }
});
test('an explicit change of layout changes neither groups nor project-specific cards, order or rating',()=>{
 const fields=standardCards(scope,sheet),config={custom:[{id:'local',label:'Review',risk:'high'}],hidden:[fields[0].id],order:['local']};
 const render=groupLayout=>resolveHeatmap([{scope,sheet,fields,groupLayout}],scope,sheet,{},config);
 assert.deepEqual(render('horizontal'),{...render('vertical'),groupLayout:'horizontal'});
});
