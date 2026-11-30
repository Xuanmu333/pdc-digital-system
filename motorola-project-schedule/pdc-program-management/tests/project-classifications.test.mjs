import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
const hook=registerHooks({resolve(s,c,next){return next(s.startsWith('.')&&!/\.\w+$/.test(s)&&c.parentURL?.includes('/src/lib/')?s+'.ts':s,c);}});
const {defaultClassifications,changeClassification,classifyProject,classificationMove,classificationHeader,designGroups}=await import('../src/lib/project-classifications.ts');
const {changeRoadmap}=await import('../src/lib/roadmap-database-model.ts');
hook.deregister();
test('Roadmap assignments follow parent and child renames without changing project classification',()=>{
 const rows=defaultClassifications(),pd=changeClassification(rows,{kind:'pd',name:'Group A'}),vendor=changeClassification(rows,{kind:'vendor',name:'Group A'});
 const renamed=changeClassification([pd,vendor],{...pd,name:'New PD',previousName:pd.name,previousCategory:''});
 const teams=rows.map(r=>r.key==='Inhouse'?{...r,name:'Internal'}:r);
 const groups=designGroups(teams,[vendor,renamed]);
 assert.deepEqual(groups.find(g=>g.team==='Internal').options,[{value:'pd:Group A',label:'New PD'}]);
 assert.deepEqual(groups.find(g=>g.team==='ODM').options,[{value:'vendor:Group A',label:'Group A'}]);
 assert.equal(classifyProject(teams,'Internal','Moto G').designTeam,'Internal');
});
test('only official family names resolve; repeated renames sync the current name without alias storage',()=>{
 const rows=defaultClassifications(),original=rows.find(o=>o.name==='Watch/Band');
 const edited=changeClassification(rows,{...original,name:'Wearables',previousName:original.name,previousCategory:'IoT'}),catalog=rows.map(r=>r===original?edited:r);
 const projects=['Watch','Watch/Band','Earbuds'].map((product_family,i)=>({project_id:String(i),project_name:'P'+i,product_family,design_team:'ODM'}));
 const data={entries:[],prices:[],months:[],skus:[],projects};
 const changed=changeRoadmap(data,{action:'renameClassification',column:'product_family',names:[original.name],name:edited.name});
 assert.deepEqual(changed.projects.map(p=>p.product_family),['Watch','Wearables','Earbuds']);
 assert.equal(classifyProject(catalog,'ODM','Watch').productCategory,null);
 const again=changeClassification(catalog,{...edited,name:'Wearable devices',previousName:edited.name,previousCategory:'IoT'});
 assert.deepEqual(changeRoadmap(changed,{action:'renameClassification',column:'product_family',names:[edited.name],name:again.name}).projects.map(p=>p.product_family),['Watch','Wearable devices','Earbuds']);
 assert.deepEqual(classificationHeader,['kind','stable_key','name','product_category']);
 assert.equal(projects[0].product_family,'Watch');
});
test('new options require a valid category and reject duplicate or stale changes',()=>{
 const rows=defaultClassifications();
 const input={kind:'family',name:'New device',category:'Phone'};
 const added=changeClassification(rows,input);
 assert.equal(classifyProject([...rows,added],'Inhouse',added.name).productCategory,'Phone');
 for(const bad of [{...input,category:''},{...input,name:'Watch/Band'},{...input,key:'Watch/Band',previousName:'Wrong',previousCategory:'IoT'}])assert.throws(()=>changeClassification(rows,bad));
});
test('drag to a nonadjacent row in either direction, never across a group or over stale order',()=>{
 const rows=defaultClassifications(),keys=rows.filter(r=>r.kind==='family').map(r=>r.key);
 for(const [a,b] of [[0,4],[5,1]]){
   const {from,to}=classificationMove(rows,'family',keys[a],keys[b],keys);
   assert.equal(rows[from].key,keys[a]);assert.equal(rows[to].key,keys[b]);
 }
 assert.throws(()=>classificationMove(rows,'family',keys[0],'ODM',keys));
 assert.throws(()=>classificationMove(rows,'family',keys[0],keys[2],[...keys].reverse()));
});
