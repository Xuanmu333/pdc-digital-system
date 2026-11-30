import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseTemplates,runRows,BASE,EXTRA,readingStatus,summarizeThermalReadings} from '../src/lib/thermal-mdu30.ts';
const s=[['scenario_id','scenario_name','version_code','scenario_order','ambient_c','duration_min','category'],['v10a','Video','V10','1','35','10','General Test'],['v09a','Video','V09','1','25','10','General Test']];
const f=[['scenario_id','field_code','field_label','field_order','value_type','slot_start','limit_kind','limit_c'],['v10a','front','Front','1','decimal','1','specified','48'],['v10a','front','Front','1','decimal','2','specified','50'],['v09a','front','Front','1','decimal','1','specified','42']];
const defs=parseTemplates(s,f),headers=[...BASE,...EXTRA], id=crypto.randomUUID();
const entry=(posture)=>({scenario:'v10a',posture,values:{'front:1':'0','front:2':'50.5'}});
const run={id,project:'QA',form:'Foldable',version:'V10',entries:[entry('Close'),entry('Open')]};
test('one run may have independent readings per posture and slot; blank never becomes zero',()=>{
 const rows=runRows(run,defs,headers).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]])));
 assert.deepEqual(rows.map(r=>[r.Posture,r.Slot,r.Front]),[['Close',1,0],['Close',2,50.5],['Open',1,0],['Open',2,50.5]]);
 assert.ok(rows.every(r=>r['Test ID']===id&&r.Backlight===''));
});
test('both versions work for Bar and Foldable; incompatible selections fail before writing',()=>{
 for(const [version,scenario] of [['V09','v09a'],['V10','v10a']])for(const [form,posture] of [['Bar',''],['Foldable','Open'],['Foldable','Close']])
 assert.equal(runRows({...run,form,version,entries:[{scenario,posture,values:{'front:1':'37'}}]},defs,headers).length,1);
 for(const bad of [{...run,form:'Bar'},{...run,version:'V09'},{...run,entries:[entry('')]},{...run,entries:[entry('Close'),entry('Close')]},{...run,entries:[{...entry('Open'),values:{'front:1':'abc'}}]}])assert.throws(()=>runRows(bad,defs,headers));
});
test('additional items work in both states without altering template definitions',()=>{
 const scenario='custom:'+crypto.randomUUID();const entries=['Open','Close'].map(posture=>({scenario,posture,name:'QA custom',values:{'back_glass:1':'37.8','comments:1':'OK'}}));
 const rows=runRows({...run,entries},defs,headers);assert.equal(rows.length,2);assert.equal(rows[0][headers.indexOf('Category')],'Additional test');assert.equal(defs.length,2);
});
test('never infer Front slot or Backlight limits on historical records',()=>{
 const fields=defs.find(s=>s.version==='V10').fields;
 assert.equal(readingStatus('49',fields,'Front','').status,'unrated');
 assert.equal(readingStatus('49',fields,'Front','1').status,'over');assert.equal(readingStatus('49',fields,'Front','2').status,'within');
 assert.equal(readingStatus('35',fields,'Backlight','').status,'unrated');assert.equal(readingStatus('',fields,'Front','1').status,'unrated');
});
test('surface rates exclude unrated and missing values; exceptions rank by excess, not temperature',()=>{
 const cell=(value,limit)=>({value,limit,status:limit===null?'unrated':Number(value)>limit?'over':'within'});
 const rows=[{cells:[cell('47',40),cell('52',50)]},{cells:[cell('0',40),cell('38',null)]},{cells:[cell('',null),cell('50',50)]}];
 const {surfaces,exceptions}=summarizeThermalReadings(rows);
 assert.deepEqual(surfaces.slice(0,3).map(s=>[s.recorded,s.rated,s.over]),[[2,2,1],[3,2,1],[0,0,0]]);
 assert.deepEqual(exceptions.map(e=>[e.value,e.delta]),[['47',7],['52',2]]);
});
