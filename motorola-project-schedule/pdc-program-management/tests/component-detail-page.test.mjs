import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(s,c,next){return next(s==='./component-database-model'?s+'.ts':s,c);}});
const {normalizedDetailPage,legacyDetailPage}=await import('../src/lib/component-detail-page.ts');hook.deregister();

test('normalized detail pages fetch only ranked page bodies; filters use display values across all pages',async()=>{
  const records=Array.from({length:123},(_,i)=>['id'+i,122-i,'{"fy":"project_fiscal_year"}',i%2?'a':'b','']);
  const headers=['record_id','sort_order','derived_fields_json','project_id','fy'];
  const bodies=[];
  const read=async ranges=>ranges.map(range=>{
    const fixed={'component_meta!A2:B2':[['normalized-v1','r']], 'component_meta!B2':[['r']],
      'component_fields!A2:E':[['Battery','project_id','Project','project',0],['Battery','fy','Year','text',1]],
      'component_projects!A2:B':[['a','Alpha_27'],['b','Beta_28']], 'component_settings!A2:P':[],
      'component_battery!1:1':[headers], 'component_battery!A2:B':records.map(r=>r.slice(0,2))};
    if (range in fixed) return fixed[range];
    const col=range.match(/^component_battery!([CDE])2:\1$/);
    if(col)return records.map(row=>[row[col[1].charCodeAt(0)-65]]);
    const run=range.match(/^component_battery!(\d+):(\d+)$/);assert.ok(run,range);
    const rows=records.slice(+run[1]-2,+run[2]-1); bodies.push(...rows);return rows;
  });
  const first=await normalizedDetailPage('Battery',0,{},read);
  assert.equal(first.pages,3);
  assert.equal(bodies.length,50);assert.equal(first.nextOffset,50);assert.deepEqual(first.rowIndices,Array.from({length:50},(_,i)=>i));
  bodies.length=0;const last=await normalizedDetailPage('Battery',50,{0:'alpha',1:'fy27'},read);
  assert.equal(last.pages,2);
  assert.equal(last.nextOffset,null);assert.equal(bodies.length,11);assert.equal(last.rowIndices[0],101);
  assert.deepEqual(last.rows,Array.from({length:11},()=>['Alpha_27','FY27']));
});
test('legacy cursor preserves physical row indices across gaps and sparse matches',async()=>{
  const rows=Array.from({length:151},(_,i)=>i%3===0?[]:[String(i),i%2?'odd':'even']);
  const read=async ranges=>ranges.map(r=>{
    if(r.endsWith('!1:1'))return [['N','Type']];
    const [,start,end]=r.match(/!(\d+):(\d+)$/);assert.ok(+end-+start<=50);return rows.slice(+start-2,+end-1);
  });
  const a=await legacyDetailPage('Audio',0,{},152,read),b=await legacyDetailPage('Audio',a.nextOffset,{},152,read);
  assert.equal(a.rows.length,50);assert.equal(b.rows.length,50);assert.equal(b.nextOffset,null);
  assert.deepEqual([...a.rowIndices,...b.rowIndices],rows.flatMap((r,i)=>r.length?[i]:[]));
  const odd=await legacyDetailPage('Audio',0,{1:'ODD'},152,read);assert.equal(odd.nextOffset,null);assert.ok(odd.rows.every(r=>r[1]==='odd'));
});
