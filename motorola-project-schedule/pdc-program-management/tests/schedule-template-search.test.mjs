import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';

const hook=registerHooks({resolve(s,c,next){
  return next(s.startsWith('./') && /\/(schedule-template-search|schedule-templates)\.ts$/.test(c.parentURL||'') ? s+'.ts' : s,c);
}});
const {searchScheduleTemplates}=await import('../src/lib/schedule-template-search.ts');
const {templateName,templateKey}=await import('../src/lib/schedule-templates.ts');
hook.deregister();
const standard={kind:'legacy',id:'standard',name:'Time Plan Template',version:60};
const parker={kind:'project',project:'Parker_27',version:5};
const harmony={kind:'project',project:'Harmony_27',version:2};
const catalog=[harmony,standard,parker];

test('blank search has no default suggestions',()=>{
  for(const query of ['', '   '])assert.deepEqual(searchScheduleTemplates(catalog,query),[]);
});
test('fuzzy project matches precede the fixed template and keep their original identity',()=>{
  assert.deepEqual(searchScheduleTemplates(catalog,'pkr27').map(templateName),['Parker_27']);
  assert.deepEqual(searchScheduleTemplates(catalog,'HARM').map(templateKey),[templateKey(harmony)]);
  assert.equal(searchScheduleTemplates(catalog,'parker')[0],parker);
});
test('the standard template remains after repeated searches, including no matches, without duplicates',()=>{
  const before=structuredClone(catalog);
  for(const query of ['Parker','missing project','time plan','Harmony','TIME PLAN TEMPLATE','']){
    const results=searchScheduleTemplates(catalog,query);
    assert.equal(results.filter(item=>item===standard).length,query.toLowerCase().startsWith('time plan')?1:0);
  }
  assert.deepEqual(catalog,before);
});
test('refreshed catalogs provide current revisions; an unavailable fixed template is never fabricated',()=>{
  const refreshed={...standard,version:61};assert.equal(searchScheduleTemplates([refreshed,parker],'time')[0],refreshed);
  assert.deepEqual(searchScheduleTemplates([parker],''),[]);assert.deepEqual(searchScheduleTemplates([parker],'parker'),[parker]);
  assert.deepEqual(searchScheduleTemplates([{...standard,name:' time plan template '}],'no match').map(item=>item.id),[]);
});
