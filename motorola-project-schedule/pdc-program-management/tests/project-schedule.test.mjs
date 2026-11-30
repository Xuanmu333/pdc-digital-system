import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
const hook=registerHooks({resolve(s,c,next){if(s.startsWith('.')&&!/\.(ts|js|mjs)$/.test(s)&&c.parentURL?.includes('/src/lib/'))return next(s+'.ts',c);return next(s,c);}});
const {DEFAULT_STANDARD_FIELDS,catalogFromFields,updateStandardCatalog,copyStandardFields}=await import('../src/lib/standard-milestone-library.ts');
const {assertRequiredScheduleDomains,importLegacySchedules,projectStandardFields,addSwTimelines,updateSwTimeline,renameCustomTimeline,patchDomainSchedule,timelineDomain}=await import('../src/lib/project-schedule.ts');
const {productCategory,canonicalProductFamily}=await import('../src/lib/schedule-product-category.ts');
const {syncStandardScheduleRecords}=await import('../src/lib/sync-standard-schedule-records.ts');
const {emptyDatabase,encodeSchedule,decodeSchedule}=await import('../src/lib/unified-database-model.ts');
hook.deregister();
const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS),legacy={hw:{PCL:'2026-01-01'},sw:{'MS0 Exit':'2026-02-01','MS0 Exit CWV':'2026-02-03','MS0 Exit NA POR':'2026-02-06'},camera:{'RT':'2026-03-01','RT CWV':'2026-03-02'}};
const prepared=()=>importLegacySchedules('Test',null,legacy,catalog,'Phone');
test('unbound projection does not create required domains; Phone and IoT save requirements differ',()=>{
 const draft={settings:{},holidays:[],timelines:[{id:'custom',name:'Research',isMain:false,milestones:[]}],generator:{version:1,connections:[]}};
 const projected=projectStandardFields(draft,catalog,'Phone',false);assert.deepEqual(projected.timelines,draft.timelines);
 assert.throws(()=>assertRequiredScheduleDomains(draft,'Phone'),/required timelines.*Main.*SW.*Camera/);
 const iot={...draft,timelines:[{id:'main',name:'Main',isMain:true,milestones:[]},{id:'sw',name:'SW IoT',milestones:[]}]};
 assert.doesNotThrow(()=>assertRequiredScheduleDomains(iot,'IoT'));
 assert.throws(()=>assertRequiredScheduleDomains(iot,'Phone'),/required timelines.*Camera/);
 assert.throws(()=>assertRequiredScheduleDomains({...iot,timelines:[{...iot.timelines[0],independentCopy:true},iot.timelines[1]]},'IoT'),/required timelines.*Main/);
});
test('only custom timelines may be renamed; names stay non-reserved and dates and identities remain unchanged',()=>{
 const source=prepared().plan;source.timelines.push({id:'custom',name:'Timeline',milestones:[{id:'review',name:'Review',date:'2026-05-01',deps:[]}]});
 const before=structuredClone(source),next=renameCustomTimeline(source,'custom','  RF review  ');
 assert.deepEqual(source,before);assert.equal(next.timelines.at(-1).name,'RF review');assert.deepEqual(next.timelines.at(-1).milestones,source.timelines.at(-1).milestones);
 assert.deepEqual(next.generator,source.generator);assert.equal(timelineDomain(next.timelines.at(-1)),null);
 assert.equal(projectStandardFields(next,catalog,'Phone').timelines.at(-1).name,'RF review');
 for(const lane of source.timelines.filter(lane=>timelineDomain(lane)))assert.throws(()=>renameCustomTimeline(source,lane.id,'Changed'),/cannot be changed/);
 for(const name of ['', '  ', 'a'.repeat(151),'Main','camera','SW','SW Phone · ROW · BJ'])assert.throws(()=>renameCustomTimeline(source,'custom',name));
 assert.throws(()=>renameCustomTimeline(source,'missing','Review'));
});
for(const [category,count] of [['Phone',69],['IoT',39]])test(`empty ${category} schedules show standard defaults with no invented dates`,()=>{
 const source={hw:{},sw:{},camera:{}};
 const {plan,conflicts}=importLegacySchedules('Empty',null,source,catalog,category);
 assert.deepEqual(conflicts,[]);
 const main=plan.timelines.find(l=>timelineDomain(l)==='Main');
 assert.deepEqual(main.milestones.map(p=>p.name),['PCL','ID Fix','PEL','TR','EVB','EVT','DVT1','DVT2','DVT Exit','PVT','PVT Exit','CF','LE','TA','OK2Pilot','OK2Ramp','OK2Ship']);
 const sw=plan.timelines.find(l=>timelineDomain(l)==='SW');
 assert.equal(sw.milestones.length,count);
 assert.deepEqual(sw.milestones.map(p=>p.name),DEFAULT_STANDARD_FIELDS[`SW ${category}`]);
 if(category==='Phone')assert.deepEqual(plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones.map(p=>p.name),DEFAULT_STANDARD_FIELDS.Camera);
 else assert.equal(plan.timelines.some(l=>timelineDomain(l)==='Camera'),false);
 assert.ok(plan.timelines.flatMap(l=>l.milestones).every(p=>p.date===null&&p.cwvDate===null));
 assert.deepEqual(importLegacySchedules('Empty',plan,source,catalog,category).plan,plan);
});
test('existing empty lanes receive defaults once; trimming all or some fields remains respected',()=>{
 const p=prepared().plan;
 for(const lane of p.timelines){lane.milestones=[];delete lane.standardFieldsInitialized;}
 const defaults=projectStandardFields(p,catalog,'Phone');
 assert.deepEqual(defaults.timelines.map(l=>l.milestones.length),[17,69,15,69]);
 const sw=defaults.timelines.find(l=>timelineDomain(l)==='SW');
 sw.milestones=sw.milestones.slice(0,2);
 const camera=defaults.timelines.find(l=>timelineDomain(l)==='Camera');camera.milestones=[];
 const result=projectStandardFields(defaults,catalog,'Phone');
 assert.equal(result.timelines.find(l=>timelineDomain(l)==='SW').milestones.length,2);
 assert.equal(result.timelines.find(l=>timelineDomain(l)==='Camera').milestones.length,0);
 sw.milestones.forEach(p=>p.scheduleExcluded=true);
 assert.equal(projectStandardFields(defaults,catalog,'Phone').timelines.find(l=>timelineDomain(l)==='SW').milestones.filter(p=>!p.scheduleExcluded).length,0);
});
test('empty defaults follow current library rename, order and retirement; unknown SW category is not guessed',()=>{
 const updated=structuredClone(catalog);
 updated.Main.find(f=>f.name==='EVB').name='evb';
 updated['SW Phone'][0].name='Renamed SW POR';
 updated.Camera[0].retired=true;updated.Camera.reverse();
 const source={hw:{},sw:{},camera:{}};
 const plan=importLegacySchedules('Empty',null,source,updated,'Phone').plan;
 assert.ok(plan.timelines.find(l=>timelineDomain(l)==='Main').milestones.some(p=>p.name==='evb'));
 assert.equal(plan.timelines.find(l=>timelineDomain(l)==='SW').milestones[0].name,'Renamed SW POR');
 assert.deepEqual(plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones.map(p=>p.name),updated.Camera.filter(f=>!f.retired).map(f=>f.name));
 assert.equal(importLegacySchedules('Unknown',null,source,catalog,null).plan.timelines.find(l=>timelineDomain(l)==='SW').milestones.length,0);
});
test('legacy SW/Camera import preserves independent POR/CWV and produces required domains',()=>{
 const {plan,conflicts}=prepared();assert.deepEqual(conflicts,[]);assert.equal(plan.settings.domainScheduleSchema,1);
 assert.deepEqual(new Set(plan.timelines.map(timelineDomain)),new Set(['Main','SW','Camera']));
 const sw=plan.timelines.filter(l=>timelineDomain(l)==='SW');assert.equal(sw.length,2);assert.deepEqual(sw[0].swPd,[]);
 assert.equal(sw[0].milestones[0].date,'2026-02-01');assert.equal(sw[0].milestones[0].cwvDate,'2026-02-03');assert.equal(sw[1].milestones[0].cwvDate,null);
 assert.equal(plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date,'2026-03-01');
});
test('IoT Camera is optional: existing and legacy data stay, explicit deletion survives reload, Phone remains required',()=>{
 const p=importLegacySchedules('Watch',null,legacy,catalog,'IoT').plan;
 const camera=p.timelines.find(l=>timelineDomain(l)==='Camera');assert.ok(camera);assert.equal(camera.milestones[0].date,'2026-03-01');
 const before=structuredClone(p),removed=patchDomainSchedule(p,{domain:'Camera',lanes:[]},catalog,'IoT');
 assert.deepEqual(p,before);assert.equal(removed.timelines.some(l=>timelineDomain(l)==='Camera'),false);
 assert.deepEqual(removed.timelines,p.timelines.filter(l=>timelineDomain(l)!=='Camera'));
 assert.equal(importLegacySchedules('Watch',removed,legacy,catalog,'IoT').plan.timelines.some(l=>timelineDomain(l)==='Camera'),false);
 assert.equal(projectStandardFields(removed,catalog,'IoT').timelines.some(l=>timelineDomain(l)==='Camera'),false);
 assert.ok(projectStandardFields(removed,catalog,'Phone').timelines.some(l=>timelineDomain(l)==='Camera'));
 assert.throws(()=>patchDomainSchedule(p,{domain:'Main',lanes:[]},catalog,'IoT'));
 assert.throws(()=>patchDomainSchedule(p,{domain:'SW',lanes:[]},catalog,'IoT'));
 assert.throws(()=>patchDomainSchedule(p,{domain:'Camera',lanes:[camera,{...camera,id:'second'}]},catalog,'IoT'));
});
test('existing date conflicts are reported without overwriting the generator or marking imported',()=>{
 const p=prepared().plan;delete p.settings.domainScheduleSchema;p.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date='2026-04-01';
 const result=importLegacySchedules('Test',p,legacy,catalog,'Phone');assert.equal(result.conflicts.length,1);assert.equal(result.conflicts[0].status,'2026-03-01');assert.equal(result.conflicts[0].generator,'2026-04-01');assert.equal(result.plan.settings.domainScheduleSchema,undefined);
});
test('once unified, obsolete legacy tables never resurrect cleared dates',()=>{
 const p=prepared().plan;p.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date=null;
 const result=importLegacySchedules('Test',p,legacy,catalog,'Phone');assert.equal(result.conflicts.length,0);assert.equal(result.plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date,null);
});
test('library rename and order keep stable identity and existing dates; retirement is recoverable',()=>{
 const fields=copyStandardFields(DEFAULT_STANDARD_FIELDS),ids=structuredClone(catalog);const rt=fields.Camera.indexOf('RT');fields.Camera[rt]='Camera RT';ids.Camera[rt].name='Camera RT';
 let updated=updateStandardCatalog(catalog,fields,ids);let p=projectStandardFields(prepared().plan,updated,'Phone');let point=p.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0];assert.equal(point.name,'Camera RT');assert.equal(point.date,'2026-03-01');
 fields.Camera.splice(rt,1);ids.Camera.splice(rt,1);updated=updateStandardCatalog(updated,fields,ids);p=projectStandardFields(p,updated,'Phone');point=p.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0];assert.equal(point.standardHidden,true);assert.equal(point.cwvDate,'2026-03-02');
 fields.Camera.push('Camera RT');ids.Camera.push({id:'00000000-0000-4000-8000-000000000001',name:'Camera RT'});updated=updateStandardCatalog(updated,fields,ids);p=projectStandardFields(p,updated,'Phone');point=p.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0];assert.equal(point.standardHidden,undefined);assert.equal(point.date,'2026-03-01');
});
test('new standard fields do not force themselves into an existing trimmed project',()=>{
 const fields=copyStandardFields(DEFAULT_STANDARD_FIELDS),ids=structuredClone(catalog);fields.Camera.push('New stage');ids.Camera.push({id:'00000000-0000-4000-8000-000000000001',name:'New stage'});
 const p=projectStandardFields(prepared().plan,updateStandardCatalog(catalog,fields,ids),'Phone');assert.equal(p.timelines.find(l=>timelineDomain(l)==='Camera').milestones.length,1);
});
test('regional SW rows support joint PD; duplicate rows and invalid regions fail',()=>{
 const p=addSwTimelines(prepared().plan,['ROW','NA'],['XM','NJ'],'Phone');const lanes=p.timelines.filter(l=>timelineDomain(l)==='SW');assert.equal(lanes.length,2);assert.deepEqual(lanes[0].swPd,['NJ','XM']);assert.equal(lanes[0].milestones[0].date,'2026-02-01');
 assert.throws(()=>addSwTimelines(p,['ROW'],['NJ','XM'],'Phone'),/already exists/);assert.throws(()=>addSwTimelines(p,['INVALID'],['NJ'],'Phone'),/regions/);assert.throws(()=>addSwTimelines(p,['ROW'],['NJ'],null),/Product Family/);
});
test('BJ supports single and joint SW PD selection and survives domain save validation',()=>{
 for(const pd of [['BJ'],['NJ','BJ'],['NJ','SH','BJ'],['NJ','SH','XM','BJ']]){
  const original=prepared().plan;
  const plan=addSwTimelines(original,['ROW','NA'],pd,'Phone');
  const lanes=plan.timelines.filter(l=>timelineDomain(l)==='SW');
  assert.ok(lanes.every(l=>JSON.stringify(l.swPd)===JSON.stringify(pd)));
  const saved=patchDomainSchedule(original,{domain:'SW',lanes},catalog,'Phone');
  assert.ok(saved.timelines.filter(l=>timelineDomain(l)==='SW').every(l=>JSON.stringify(l.swPd)===JSON.stringify(pd)));
 }
 for(const pd of [[],['INVALID'],['NJ','NJ']])assert.throws(()=>addSwTimelines(prepared().plan,['ROW'],pd,'Phone'),/SW PD/);
});
test('Status changes affect only its domain, allow clearing, and archive trimmed fields',()=>{
 const p=prepared().plan,original=structuredClone(p),lanes=p.timelines.filter(l=>timelineDomain(l)==='Camera');lanes[0].milestones[0].date=null;
 let result=patchDomainSchedule(original,{domain:'Camera',lanes},catalog,'Phone');assert.equal(result.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date,null);assert.deepEqual(result.timelines.filter(l=>timelineDomain(l)!=='Camera'),original.timelines.filter(l=>timelineDomain(l)!=='Camera'));
 const trimmed=structuredClone(lanes);trimmed[0].milestones=[];result=patchDomainSchedule(result,{domain:'Camera',lanes:trimmed},catalog,'Phone');assert.equal(result.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].scheduleExcluded,true);assert.equal(result.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].cwvDate,'2026-03-02');
});
test('editing SW metadata preserves identity, dates and connections and rejects duplicate combinations',()=>{
 const original=prepared().plan,before=structuredClone(original),lane=original.timelines.find(l=>timelineDomain(l)==='SW');
 const next=updateSwTimeline(original,lane.id,'JP',['BJ','XM','SH','NJ'],'Phone');
 const updated=next.timelines.find(l=>l.id===lane.id);
 assert.equal(updated.name,'SW Phone · JP · NJ+SH+XM+BJ');assert.equal(updated.swRegion,'JP');assert.deepEqual(updated.swPd,['NJ','SH','XM','BJ']);
 assert.deepEqual(updated.milestones,lane.milestones);assert.deepEqual(next.generator,original.generator);
 assert.deepEqual(next.timelines.filter(l=>l.id!==lane.id),original.timelines.filter(l=>l.id!==lane.id));assert.deepEqual(original,before);
 const saved=patchDomainSchedule(original,{domain:'SW',lanes:next.timelines.filter(l=>timelineDomain(l)==='SW')},catalog,'Phone');
 assert.deepEqual(saved.timelines.find(l=>l.id===lane.id).swPd,updated.swPd);
 assert.throws(()=>updateSwTimeline(original,lane.id,'NA',[],'Phone'),/already exists/);
 assert.throws(()=>updateSwTimeline(original,lane.id,'INVALID',['NJ'],'Phone'),/Region/);
 assert.throws(()=>updateSwTimeline(original,lane.id,'ROW',['INVALID'],'Phone'),/SW PD/);
 for(const other of original.timelines.filter(l=>timelineDomain(l)!=='SW'))assert.throws(()=>updateSwTimeline(original,other.id,'ROW',['NJ'],'Phone'),/Only SW/);
});
test('server rejects nonstandard new milestones, cross-domain edits and deleting required lanes',()=>{
 const p=prepared().plan,lanes=structuredClone(p.timelines.filter(l=>timelineDomain(l)==='Camera'));lanes[0].milestones.push({id:'bad',name:'Free text',date:null,deps:[]});
 assert.throws(()=>patchDomainSchedule(p,{domain:'Camera',lanes},catalog,'Phone'),/standard/);assert.throws(()=>patchDomainSchedule(p,{domain:'Main',lanes:p.timelines.filter(l=>timelineDomain(l)==='SW')},catalog,'Phone'));assert.throws(()=>patchDomainSchedule(p,{domain:'Camera',lanes:[]},catalog,'Phone'));
});
test('Roadmap aliases and Phone/IoT categories are explicit, unknown families are not guessed',()=>{
 assert.equal(canonicalProductFamily('Watch'),'Watch');assert.equal(productCategory('Watch/Band'),'IoT');assert.equal(productCategory('Razar'),null);assert.equal(productCategory('Moto Edge'),'Phone');assert.equal(productCategory('PIN'),'IoT');assert.equal(productCategory('Uncategorized'),null);
});
test('empty configured optional regions survive import',()=>{
 const result=importLegacySchedules('Test',null,{hw:{},camera:{},sw:{'Regions Config':'["ROW","JP"]'}},catalog,'Phone');
 assert.deepEqual(result.plan.timelines.filter(l=>timelineDomain(l)==='SW').map(l=>l.swRegion),['ROW','JP']);
 assert.equal(result.plan.timelines.find(l=>l.swRegion==='JP').milestones.length,69);
});
test('duplicate field identities and historical name collisions cannot create ambiguous mappings',()=>{
 const p=prepared().plan,lanes=structuredClone(p.timelines.filter(l=>timelineDomain(l)==='Camera'));lanes[0].milestones.push({...lanes[0].milestones[0],id:'different-point'});
 assert.throws(()=>patchDomainSchedule(p,{domain:'Camera',lanes},catalog,'Phone'),/Duplicate standard field/);
 const fields=copyStandardFields(DEFAULT_STANDARD_FIELDS),ids=structuredClone(catalog);fields.Camera[0]='RT';fields.Camera[2]='Another RT';
 assert.throws(()=>updateStandardCatalog(catalog,fields,ids),/historical field/);
});
function archivedSwAliasFixture(){
 const original=importLegacySchedules('Santos_26',null,{hw:{},sw:{},camera:{}},catalog,'IoT').plan;
 const lane=original.timelines.find(l=>timelineDomain(l)==='SW'),linked=lane.milestones.find(p=>p.name==='SR4 Exit');
 Object.assign(linked,{scheduleExcluded:true,standardHidden:true,visible:false});
 const historical={id:'legacy:SW:ROW:SQR4 Exit',name:'SQR4 Exit',date:'2026-07-22',cwvDate:'2026-09-18',deps:[],scheduleExcluded:true,standardHidden:true,visible:false};
 lane.milestones.push(historical);
 const renamed=structuredClone(catalog),field=renamed['SW IoT'].find(f=>f.id===linked.standardFieldId);
 field.name='SQR4';field.aliases.push('SR4 Exit','SQR4 Exit');
 return {original,renamed,linked,historical};
}
test('Santos SW status can save after rename without binding or erasing the archived historical dates',()=>{
 const {original,renamed,linked,historical}=archivedSwAliasFixture();
 const projected=projectStandardFields(original,renamed,'IoT'),lanes=structuredClone(projected.timelines.filter(l=>timelineDomain(l)==='SW'));
 lanes[0].swPd=['SH'];
 const saved=patchDomainSchedule(projected,{domain:'SW',lanes},renamed,'IoT');
 const points=saved.timelines.find(l=>timelineDomain(l)==='SW').milestones;
 assert.deepEqual(points.find(p=>p.id===historical.id),historical);
 assert.equal(points.filter(p=>p.standardFieldId===linked.standardFieldId).length,1);
 assert.equal(points.find(p=>p.id===linked.id).name,'SQR4');
});
test('library sync also leaves unlinked archived milestones independent of renamed standard fields',()=>{
 const {original,renamed,linked,historical}=archivedSwAliasFixture();
 const data={...emptyDatabase(),...encodeSchedule({schedule_id:'s',record_type:'project',revision:1},original)};
 syncStandardScheduleRecords(data,renamed,catalog,{});
 const points=decodeSchedule(data,data.schedules[0]).timelines.find(l=>timelineDomain(l)==='SW').milestones;
 assert.deepEqual(points.find(p=>p.id===historical.id),historical);
 assert.equal(points.find(p=>p.id===linked.id).name,'SQR4');
 assert.equal(points.find(p=>p.id===linked.id).date,null);
});
test('reviewed Santos conversion uses IoT fields with blank dates and retains ROW and archived dates',()=>{
 const source={hw:{},sw:{'MS0 Exit':'2026-03-31','MS0 Exit CWV':'2026-04-10'},camera:{}};
 const {plan,conflicts}=importLegacySchedules('Santos_26',null,source,catalog,'IoT');
 assert.deepEqual(conflicts,[]);
 const lane=plan.timelines.find(l=>timelineDomain(l)==='SW');
 assert.equal(lane.swRegion,'ROW');assert.deepEqual(lane.swPd,[]);assert.match(lane.name,/SW IoT/);
 const active=lane.milestones.filter(p=>!p.scheduleExcluded&&!p.standardHidden);
 assert.deepEqual(active.map(p=>p.name),DEFAULT_STANDARD_FIELDS['SW IoT']);
 assert.ok(active.every(p=>p.date===null&&p.cwvDate===null));
 const archived=lane.milestones.find(p=>p.name==='MS0 Exit');
 assert.equal(archived.date,'2026-03-31');assert.equal(archived.cwvDate,'2026-04-10');assert.equal(archived.visible,false);
 const edited=structuredClone(plan);edited.timelines.find(l=>timelineDomain(l)==='SW').milestones[0].scheduleExcluded=true;
 assert.deepEqual(importLegacySchedules('Santos_26',edited,source,catalog,'IoT').plan,projectStandardFields(edited,catalog,'IoT'));
 assert.throws(()=>importLegacySchedules('Santos_26',null,source,catalog,'Phone'),/classified as IoT/);
});
test('reviewed Parker removes only three nonstandard Camera fields, retaining standard dates and other domains',()=>{
 const original=prepared().plan,camera=original.timelines.find(l=>timelineDomain(l)==='Camera');
 for(const [i,name]of ['Design fix RFQ done','TR','saturn module for bring up'].entries())camera.milestones.push({id:`custom-${i}`,name,date:'2026-04-01',cwvDate:'2026-04-03',deps:[]});
 const saved=structuredClone(original),result=importLegacySchedules('Parker_27',original,legacy,catalog,'Phone').plan;
 assert.deepEqual(original,saved);
 const updated=result.timelines.find(l=>timelineDomain(l)==='Camera'),active=updated.milestones.filter(p=>!p.scheduleExcluded&&!p.standardHidden);
 assert.deepEqual(active.map(p=>p.name),DEFAULT_STANDARD_FIELDS.Camera);
 assert.equal(active.find(p=>p.name==='RT').date,'2026-03-01');
 assert.ok(active.filter(p=>p.name!=='RT').every(p=>p.date===null&&p.cwvDate===null));
 assert.equal(updated.milestones.filter(p=>p.scheduleExcluded&&p.date==='2026-04-01').length,3);
 assert.deepEqual(result.timelines.filter(l=>timelineDomain(l)!=='Camera'),original.timelines.filter(l=>timelineDomain(l)!=='Camera'));
});
test('historical Zeus ROW and NA can save dates without assigning PD, and can assign PD later',()=>{
 const plan=importLegacySchedules('Zeus_27',null,legacy,catalog,'Phone').plan;
 const lanes=structuredClone(plan.timelines.filter(l=>timelineDomain(l)==='SW'));
 assert.deepEqual(lanes.map(l=>l.swRegion),['ROW','NA']);
 lanes[0].milestones[0].cwvDate='2026-02-04';
 const result=patchDomainSchedule(plan,{domain:'SW',lanes},catalog,'Phone');
 assert.deepEqual(result.timelines.filter(l=>timelineDomain(l)==='SW').map(l=>l.swPd),[[],[]]);
 lanes[0].swPd=['NJ','SH'];
 assert.deepEqual(patchDomainSchedule(result,{domain:'SW',lanes},catalog,'Phone').timelines.find(l=>l.swRegion==='ROW').swPd,['NJ','SH']);
});
