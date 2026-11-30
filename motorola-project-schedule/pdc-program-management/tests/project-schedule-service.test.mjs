import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const src=new URL('../src/',import.meta.url).href, data=code=>'data:text/javascript,'+encodeURIComponent(code);
globalThis.__domainService={version:0,plan:null,library:null};
const hooks=registerHooks({resolve(s,c,next){
 if(c.parentURL?.endsWith('/project-schedule-service.ts')&&s==='./sheets')return next(data(`export async function readSchedulePlanTables(){return {'HW Schedule':{},'SW Schedule':{},'Camera Schedule':{}};}export async function readOnepageProjectMeta(){return {New:{productFamily:'Moto G'},IoTNew:{productFamily:'Watch/Band'}};}export async function readProjectReference(){return {};}`),c);
 if(c.parentURL?.endsWith('/project-schedule-service.ts')&&s==='./standard-milestone-library-store')return next(data('export async function readStandardMilestoneLibrary(){return globalThis.__domainService.library;}'),c);
 if(c.parentURL?.endsWith('/project-schedule-service.ts')&&s==='./schedule-generate')return next(data(`export async function runScheduleOverview(){return globalThis.__domainService;}export async function runProjectScheduleMutation(project,version,mutate){const state=globalThis.__domainService;if(state.version!==version)return {ok:false,conflict:true,version:state.version};state.plan=await mutate(structuredClone(state.plan));return {ok:true,version:++state.version};}`),c);
 if(s.startsWith('.')&&!/\.(ts|mjs|js)$/.test(s)&&c.parentURL?.startsWith(src))return next(s+'.ts',c);
 return next(s,c);
}});
const {saveProjectSchedule,loadProjectSchedule}=await import('../src/lib/project-schedule-service.ts');
const {catalogFromFields,DEFAULT_STANDARD_FIELDS}=await import('../src/lib/standard-milestone-library.ts');
const {emptyPlan,removeTimeline}=await import('../src/lib/schedule-generator-model.ts');
const {addHwConfiguration,editHwConfiguration,isPrimaryHw,projectStandardFields,timelineDomain}=await import('../src/lib/project-schedule.ts');hooks.deregister();
const library={fields:DEFAULT_STANDARD_FIELDS,catalog:catalogFromFields(DEFAULT_STANDARD_FIELDS),version:1};
globalThis.__domainService.library=library;
after(()=>delete globalThis.__domainService);
test('HW Status and Generator share configured schedules without changing Main dates', async () => {
 const state=globalThis.__domainService, original=structuredClone(state);
 try {
  state.plan=null; state.version=0;
  const base=(await loadProjectSchedule('New')).plan;
  const main=base.timelines.find(l=>timelineDomain(l)==='Main');
  main.milestones[0].date='2027-01-01';
  const added=addHwConfiguration(base,'  Wi-Fi  ',library.catalog,'Phone');
  assert.throws(()=>addHwConfiguration(added,'wi-fi',library.catalog,'Phone'),/already exists/);
  const variant=added.timelines.at(-1);
  assert.ok(variant.milestones.length && variant.milestones.every(p=>!p.date&&!p.cwvDate));
  variant.milestones[0].date='2027-02-02';
  await saveProjectSchedule('New',0,1,{domain:'Main',lanes:added.timelines.filter(l=>timelineDomain(l)==='Main')});
  const generator=(await loadProjectSchedule('New')).plan;
  const other=generator.timelines.find(l=>l.hwConfiguration==='Wi-Fi');
  assert.equal(other.milestones[0].date,'2027-02-02');
  other.milestones[0].cwvDate='2027-02-05';
  await saveProjectSchedule('New',1,1,addHwConfiguration(generator,'5G',library.catalog,'Phone'));
  const final=(await loadProjectSchedule('New')).plan;
  assert.equal(final.timelines.find(l=>l.isMain).milestones[0].date,'2027-01-01');
  assert.deepEqual(final.timelines.filter(l=>l.hwConfiguration).map(l=>l.hwConfiguration),['Wi-Fi','5G']);
  assert.equal(final.timelines.find(l=>l.hwConfiguration==='Wi-Fi').milestones[0].cwvDate,'2027-02-05');
  const named=editHwConfiguration(final,main.id,'  4G  ');
  const renamed=editHwConfiguration(named,other.id,'Wireless');
  assert.throws(()=>editHwConfiguration(renamed,other.id,'4g'),/already exists/);
  assert.throws(()=>editHwConfiguration(renamed,other.id,'Main'),/other than Main/);
  await saveProjectSchedule('New',2,1,renamed);
  const status=(await loadProjectSchedule('New')).plan;
  assert.equal(status.timelines.find(isPrimaryHw).id,main.id);
  assert.equal(status.timelines.find(isPrimaryHw).hwConfiguration,'4G');
  assert.equal(status.timelines.find(isPrimaryHw).milestones[0].date,'2027-01-01');
  assert.equal(status.timelines.find(l=>l.id===other.id).name,'HW · Wireless');
  assert.equal(status.timelines.find(l=>l.id===other.id).milestones[0].cwvDate,'2027-02-05');
  assert.equal(editHwConfiguration(status,main.id,'Main').timelines.find(isPrimaryHw).hwConfiguration,undefined);
  const swapped=structuredClone(status); swapped.timelines.find(isPrimaryHw).isMain=false; swapped.timelines.find(l=>l.id===main.id).name='HW · 4G'; swapped.timelines.find(l=>l.id===other.id).isMain=true;
  await assert.rejects(()=>saveProjectSchedule('New',3,1,swapped),/original Main/);
 } finally {Object.assign(state,original);}
});
test('new project can use a standard template; later Status and Generator edits read one source',async()=>{
 const template=projectStandardFields({...emptyPlan(),settings:{roadmapProject:'New'},timelines:[{id:'template-main',name:'Main',isMain:true,milestones:[{id:'evt',name:'EVT',date:'2027-01-01',cwvDate:null,deps:[]}]}]},library.catalog,'Phone');
 assert.equal((await saveProjectSchedule('New',0,1,template)).version,1);
 let current=await loadProjectSchedule('New');assert.equal(current.plan.settings.domainScheduleSchema,1);
 const camera=current.plan.timelines.filter(l=>timelineDomain(l)==='Camera');
 assert.equal(camera[0].milestones.length,15);
 assert.equal(current.plan.timelines.find(l=>timelineDomain(l)==='SW').milestones.length,69);
 Object.assign(camera[0].milestones.find(p=>p.name==='RT'),{date:'2027-02-01',cwvDate:'2027-02-02'});
 assert.equal((await saveProjectSchedule('New',1,1,{domain:'Camera',lanes:camera})).version,2);
 current=await loadProjectSchedule('New');assert.equal(current.plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones.find(p=>p.name==='RT').date,'2027-02-01');
 assert.equal(current.plan.timelines.find(l=>timelineDomain(l)==='Main').milestones[0].date,'2027-01-01');
 const before=structuredClone(globalThis.__domainService.plan);
 await assert.rejects(()=>saveProjectSchedule('New',2,0,current.plan),/standard fields changed/);assert.deepEqual(globalThis.__domainService.plan,before);
 assert.equal((await saveProjectSchedule('New',1,1,template)).conflict,true);
});
test('Generator rejects missing required domains before projection can silently add them',async()=>{
 const state=globalThis.__domainService,before=structuredClone(state),plan=structuredClone(state.plan);
 plan.timelines=plan.timelines.filter(lane=>timelineDomain(lane)!=='Camera');
 await assert.rejects(()=>saveProjectSchedule('New',state.version,library.version,plan),/required timelines.*Camera/);
 assert.deepEqual(state,before);
 plan.timelines=[];
 await assert.rejects(()=>saveProjectSchedule('New',state.version,library.version,plan),/required timelines.*Main.*SW.*Camera/);
 assert.deepEqual(state,before);
});
test('standard changes project onto existing saved dates without rewriting records',async()=>{
 const saved=structuredClone(globalThis.__domainService.plan),catalog=structuredClone(library.catalog);
 const field=catalog.Camera.find(f=>f.name==='RT');field.aliases.push(field.name);field.name='Camera RT';
 globalThis.__domainService.library={...library,catalog,version:2};
 const current=await loadProjectSchedule('New'),point=current.plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones.find(p=>p.standardFieldId===field.id);
 assert.equal(point.name,'Camera RT');assert.equal(point.date,'2027-02-01');assert.deepEqual(globalThis.__domainService.plan,saved);
});
test('IoT generator saves and reloads with no Camera, can opt in, then remove it without automatic recreation',async()=>{
 const state=globalThis.__domainService,before=structuredClone(state);
 Object.assign(state,{version:0,plan:null,library});
 try{
  let plan=projectStandardFields({...emptyPlan(),settings:{roadmapProject:'IoTNew'}},library.catalog,'IoT');
  assert.equal(plan.timelines.some(l=>timelineDomain(l)==='Camera'),false);
  assert.equal((await saveProjectSchedule('IoTNew',0,1,plan)).version,1);
  plan=(await loadProjectSchedule('IoTNew')).plan;assert.equal(plan.timelines.some(l=>timelineDomain(l)==='Camera'),false);
  plan.timelines.push({id:'opt-camera',name:'Camera',scheduleDomain:'Camera',milestones:[{id:'rt',name:'RT',date:'2027-02-01',deps:[]}]});
  assert.equal((await saveProjectSchedule('IoTNew',1,1,plan)).version,2);
  plan=(await loadProjectSchedule('IoTNew')).plan;assert.equal(plan.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date,'2027-02-01');
  plan=removeTimeline(plan,'opt-camera');assert.equal((await saveProjectSchedule('IoTNew',2,1,plan)).version,3);
  const loaded=await loadProjectSchedule('IoTNew');assert.equal(loaded.plan.timelines.some(l=>timelineDomain(l)==='Camera'),false);assert.equal(loaded.plan.timelines.find(l=>timelineDomain(l)==='SW').milestones.length,39);
  assert.equal((await saveProjectSchedule('IoTNew',3,1,{domain:'Camera',lanes:[]})).version,4);
 }finally{Object.assign(state,before);}
});
