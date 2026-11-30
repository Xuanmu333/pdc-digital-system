import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {registerHooks} from 'node:module';
import {ScheduleSheet} from '../src/lib/schedule-generate-sheet.ts';
import {createScheduleService} from '../src/lib/schedule-generate-legacy.js';
import {readPlan,serializePlan} from '../src/lib/schedule-generator-model.ts';
import {TEMPLATE_HEADERS} from '../src/lib/schedule-template-store.ts';

const book=new Map(),writes=[];
function table(title,rows=[],id=book.size+1){const sheet={properties:{sheetId:id,title,gridProperties:{rowCount:1000,columnCount:Math.max(16,rows[0]?.length??0)}},rows};book.set(title,sheet);return sheet;}
const fixture=readPlan({settings:{roadmapProject:'One'},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'A',name:'EVT',date:'2026-04-14',cwvDate:'2026-04-15'},{id:'B',name:'CF',date:'2026-10-23'}]},{id:'ee',name:'EE',milestones:[{id:'ee',name:'Review',date:'2026-05-01',note:'Keep'}]}],holidays:[],generator:{version:1,connections:[]}});
const source=new ScheduleSheet(2,[]),service=createScheduleService({openById:()=>({getSheetByName:()=>source})},{getActiveUser:()=>({getEmail:()=> 'schedule-overview@internal.invalid'})},'test');
service.saveGanttProject('schedule-overview:One','One',serializePlan(fixture));
table('ganttData');table('Schedule overview',source.rows,2);table('HW Schedule',[['Project','EVT','EVT CWV','Owner','CF'],['One','2020-01-01','2020-02-01','Team',''],['New','2027-01-01','','New team','2027-09-01']]);
const value=v=>typeof v==='number'?{numberValue:v}:typeof v==='boolean'?{boolValue:v}:{stringValue:String(v??'')};
globalThis.__mainGoogle={auth:{GoogleAuth:class {}},sheets:()=>({spreadsheets:{
 get:async({ranges})=>({data:{sheets:[...book.values()].filter(s=>!ranges||ranges.some(r=>r===`'${s.properties.title}'`)).map(s=>({properties:s.properties,data:[{rowData:s.rows.map(row=>({values:row.map(v=>({effectiveValue:value(v)}))}))}]}))}}),
 batchUpdate:async({requestBody:{requests}})=>{
  writes.push(structuredClone(requests));
  for(const r of requests){
   if(r.addSheet){const p=r.addSheet.properties;const s=table(p.title,[],p.sheetId);s.properties=p;}
   if(r.updateSheetProperties){const {properties:p}=r.updateSheetProperties;const s=[...book.values()].find(s=>s.properties.sheetId===p.sheetId);s.properties={...s.properties,...p,gridProperties:{...s.properties.gridProperties,...p.gridProperties}};}
   if(r.updateCells){const u=r.updateCells,s=[...book.values()].find(s=>s.properties.sheetId===u.range.sheetId);const a=u.range.startRowIndex??0,b=u.range.startColumnIndex??0;
    for(let row=a;row<Math.min(s.rows.length,u.range.endRowIndex);row++)for(let col=b;col<u.range.endColumnIndex;col++)s.rows[row][col]='';
    (u.rows??[]).forEach((row,i)=>{s.rows[a+i]??=[];(row.values??[]).forEach((cell,j)=>{const v=cell.userEnteredValue??{};s.rows[a+i][b+j]=v.stringValue??v.numberValue??v.boolValue??'';});});
   }
  }
  return {data:{}};
 }
}})};
const root=new URL('../src/',import.meta.url).href,data=code=>'data:text/javascript,'+encodeURIComponent(code);
const approval=new URL('../src/lib/access-approval.ts',import.meta.url).href;
const approvalMock=data(`export * from ${JSON.stringify(approval)};export async function getAccessProfile(email){return {email,role:'user',canSignIn:true,permissions:globalThis.__mainAccess.permissions};}`);
const hook=registerHooks({resolve(s,c,next){
 if(s==='googleapis')return next(data('export const google=globalThis.__mainGoogle;'),c);
 if(s==='@/auth')return next(data('export async function auth(){return globalThis.__mainAccess.email?{user:{email:globalThis.__mainAccess.email}}:null;}'),c);
 if(s==='@/lib/access-approval')return next(approvalMock,c);
 if(s==='@/lib/roadmap-project-options')return next(data("export async function loadRoadmapProjects(){return ['One','New'];}"),c);
 if(s==='@/lib/sheets')return next(data("export async function readHardwareSchedule(){return {One:{EVT:'2020-01-01',Owner:'Team'},New:{EVT:'2027-01-01',Owner:'New team'},Unpublished:{PCL:'2027-02-01',Owner:'Future team'}};}"),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',root).href,c);
 if(s.startsWith('.')&&c.parentURL?.startsWith(root)&&!s.endsWith('.js')&&!s.endsWith('.ts'))return next(new URL(s+(s.endsWith('schedule-generate-legacy')?'.js':'.ts'),c.parentURL).href,c);
 return next(s,c);
}});
const originalEnv={db:process.env.SCHEDULE_GENERATE_SPREADSHEET_ID,hw:process.env.SCHEDULE_SPREADSHEET_ID};process.env.SCHEDULE_GENERATE_SPREADSHEET_ID='test';process.env.SCHEDULE_SPREADSHEET_ID='test';
const {runMainScheduleSave,runScheduleOverview,runHardwareSchedules,runScheduleTemplates,runProjectScheduleMutation}=await import('../src/lib/schedule-generate.ts');
const {importLegacySchedules,patchDomainSchedule,timelineDomain,editHwConfiguration,addHwConfiguration}=await import('../src/lib/project-schedule.ts');
const {catalogFromFields,DEFAULT_STANDARD_FIELDS}=await import('../src/lib/standard-milestone-library.ts');
const route=await import('../src/app/api/schedule-main/route.ts');hook.deregister();
after(()=>{delete globalThis.__mainGoogle;delete globalThis.__mainAccess;for(const [key,v]of [['SCHEDULE_GENERATE_SPREADSHEET_ID',originalEnv.db],['SCHEDULE_SPREADSHEET_ID',originalEnv.hw]])if(v===undefined)delete process.env[key];else process.env[key]=v;});

test('HW Save and Generator Save use the same record and revision; stale concurrent saves cannot overwrite',async()=>{
 const result=await runMainScheduleSave('One',[{milestoneId:'A',basis:'POR',value:'2026-04-18'},{milestoneId:'B',basis:'CWV',value:'2026-10-20'}],1);assert.equal(result.version,2);
 const loaded=await runScheduleOverview('One');assert.equal(loaded.plan.timelines[0].milestones[0].date,'2026-04-18');assert.deepEqual(loaded.plan.timelines[1],fixture.timelines[1]);
 const before=writes.length;assert.equal((await runScheduleOverview('One',serializePlan(fixture),1)).conflict,true);assert.equal(writes.length,before);
 loaded.plan.timelines[0].milestones.reverse();loaded.plan.timelines[0].milestones[0].name='Custom checkpoint';
 assert.equal((await runScheduleOverview('One',serializePlan(loaded.plan),2)).version,3);
 const view=await runHardwareSchedules({One:{EVT:'2020-01-01',Owner:'Team'}});assert.equal(view.mainSchedules.One.version,3);assert.deepEqual(view.mainSchedules.One.columns.map(c=>c.id),['A','B']);assert.equal(view.records.One['main:B:CWV'],'2026-10-20');assert.equal(view.records.One.EVT,'2026-04-18');assert.equal(view.records.One.Owner,'Team');
 const summary=await runHardwareSchedules({One:{EVT:'2020-01-01',Owner:'Team'}},false,true);
 assert.deepEqual(summary.overviewStages,view.overviewStages);
 assert.equal(summary.mainSchedules.One.overviewPhase,view.mainSchedules.One.overviewPhase);
 assert.deepEqual(summary.mainSchedules.One.columns,[]);
 assert.deepEqual(summary.records.One,{Owner:'Team',Phase:'',Status:''});
 const both=await Promise.all([runMainScheduleSave('One',[{milestoneId:'A',basis:'CWV',value:'2026-04-17'}],3),runMainScheduleSave('One',[{milestoneId:'A',basis:'CWV',value:'2026-04-20'}],3)]);assert.equal(both.filter(r=>r.ok).length,1);assert.equal(both.filter(r=>r.conflict).length,1);
 assert.equal((await runScheduleTemplates('another-editor@example.test')).templates.find(t=>t.project==='One').version,4);
 assert.ok(writes[0].some(r=>r.updateCells?.range.sheetId===2));assert.ok(book.has('Schedule records'));assert.ok(book.has('Schedule milestones'));
});
test('legacy header errors do not hide published templates and never rewrite either table',async()=>{
 const legacy=book.get('ganttData'),previous=legacy.rows;
 legacy.rows=[['unrecognized legacy header'],['existing data']];
 const snapshot=structuredClone([...book]),before=writes.length;
 try {
  const result=await runScheduleTemplates('legacy-header-fallback@example.test');
  assert.ok(result.templates.some(t=>t.project==='One'));
  assert.match(result.warning,/Legacy templates.*headers/);
  assert.equal(writes.length,before);
  assert.deepEqual([...book],snapshot);
 } finally {legacy.rows=previous;}
});
test('duplicate-tail legacy templates remain visible and self-template saves rebuild indexes without changing legacy data',async()=>{
 const legacy=book.get('ganttData'),previous=legacy.rows;
 const json=serializePlan(fixture);
 legacy.rows=[[...TEMPLATE_HEADERS,'gantt_json_10','user_permission'],['legacy-plan','Time Plan template',1,'2026-01-01',json,...Array(9).fill(''),'','preserve metadata']];
 legacy.rows.push(['owner@example.test','owned-plan','Old client template',1,'2026-10-28T04:00:00.000Z',json]);
 const original=structuredClone(legacy.rows),before=writes.length;
 try{
  const catalog=await runScheduleTemplates('duplicate-tail-catalog@example.test');
  assert.equal(catalog.warning,undefined);assert.ok(catalog.templates.some(t=>t.kind==='legacy'&&t.name==='Time Plan template'));assert.equal(writes.length,before);
  assert.ok(catalog.templates.some(t=>t.kind==='legacy'&&t.name==='Old client template'));
  const current=await runScheduleOverview('One'),draft=structuredClone(current.plan);draft.timelines[1].milestones[0].note='Self-template saved';
  const result=await runProjectScheduleMutation('One',current.version,async()=>draft);assert.equal(result.ok,true);assert.equal(result.version,current.version+1);
  assert.equal(writes.length,before+1);assert.deepEqual(legacy.rows,original);
  assert.ok(writes.at(-1).every(r=>r.updateCells?.range.sheetId!==legacy.properties.sheetId));
  const saved=await runScheduleOverview('One');assert.equal(saved.plan.timelines[1].milestones[0].note,'Self-template saved');
  assert.equal(saved.plan.timelines[0].milestones.find(p=>p.id==='A').cwvDate,current.plan.timelines[0].milestones.find(p=>p.id==='A').cwvDate);
  const records=book.get('Schedule records').rows;assert.ok(records.slice(1).some(r=>r[1]==='ganttData'&&r[2]==='legacy-plan'));
  const count=writes.length;assert.equal((await runProjectScheduleMutation('One',current.version,async()=>draft)).conflict,true);assert.equal(writes.length,count);
  legacy.rows[1][14]='unrecognized data';const invalid=structuredClone([...book]);
  await assert.rejects(()=>runProjectScheduleMutation('One',saved.version,async()=>draft),/Conflicting duplicate/);
  assert.deepEqual([...book],invalid);assert.equal(writes.length,count);
 }finally{legacy.rows=previous;}
});
test('published template read failures are still reported, not replaced by a partial catalog',async()=>{
 const published=book.get('Schedule overview'),previous=published.rows;
 published.rows=[['unrecognized published header']];
 try {await assert.rejects(()=>runScheduleTemplates('published-header-error@example.test'));}
 finally {published.rows=previous;}
});
test('SW, Camera and Generator mutations share one revision queue; stale drafts and clears are safe',async()=>{
 const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS),legacy={hw:{PCL:'2026-01-01'},sw:{'MS0 Exit':'2026-02-01'},camera:{RT:'2026-03-01'}};
 const first=await runProjectScheduleMutation('Unified',0,async current=>importLegacySchedules('Unified',current,legacy,catalog,'Phone').plan);assert.equal(first.version,1);
 const base=(await runScheduleOverview('Unified')).plan;
 const mutate=domain=>async current=>{
  const prepared=importLegacySchedules('Unified',current,legacy,catalog,'Phone').plan;
  const lanes=structuredClone(base.timelines.filter(l=>timelineDomain(l)===domain));lanes[0].milestones[0].date=null;
  return patchDomainSchedule(prepared,{domain,lanes},catalog,'Phone');
 };
 const results=await Promise.all([runProjectScheduleMutation('Unified',1,mutate('SW')),runProjectScheduleMutation('Unified',1,mutate('Camera'))]);
 assert.equal(results.filter(r=>r.ok).length,1);assert.equal(results.filter(r=>r.conflict).length,1);
 const saved=(await runScheduleOverview('Unified')).plan;assert.equal(saved.timelines.find(l=>timelineDomain(l)==='SW').milestones[0].date,null);
 assert.equal(saved.timelines.find(l=>timelineDomain(l)==='Camera').milestones[0].date,'2026-03-01');
 const reopened=importLegacySchedules('Unified',saved,legacy,catalog,'Phone').plan;assert.equal(reopened.timelines.find(l=>timelineDomain(l)==='SW').milestones[0].date,null);
 const before=writes.length;assert.equal((await runScheduleOverview('Unified',serializePlan(base),1)).conflict,true);assert.equal(writes.length,before);
});
test('Schedule reads the published configuration names and independent dates without replacing primary dates',async()=>{
 const catalog=catalogFromFields(DEFAULT_STANDARD_FIELDS),base=importLegacySchedules('Variants',null,{hw:{TR:'2027-01-05'},sw:{},camera:{}},catalog,'Phone').plan;
 const main=base.timelines.find(l=>timelineDomain(l)==='Main');
 const plan=addHwConfiguration(editHwConfiguration(base,main.id,'LTE'),'Wi-Fi',catalog,'Phone');
 const point=plan.timelines.at(-1).milestones.find(p=>p.name==='TR');point.date='2027-02-01';point.cwvDate='2027-02-04';
 await runProjectScheduleMutation('Variants',0,async()=>plan);
 const result=await runHardwareSchedules({Variants:{Phase:'Development'}},true);
 assert.deepEqual(result.configurations.Variants.map(row=>[row.label,row.record.TR]),[['LTE','2027-01-05'],['Wi-Fi','2027-02-01']]);
 assert.equal(result.configurations.Variants[1].record['TR CWV'],'2027-02-04');assert.equal(result.records.Variants.TR,'2027-01-05');
});
test('first HW save creates one project schedule while retaining every other legacy date and independent CWV',async()=>{
 const saved=await runMainScheduleSave('New',[{milestoneId:'hw:evt',basis:'CWV',value:'2027-01-03'}],0);assert.equal(saved.version,1);
 const opened=await runScheduleOverview('New');const points=opened.plan.timelines[0].milestones;assert.equal(points.find(p=>p.name==='EVT').date,'2027-01-01');assert.equal(points.find(p=>p.name==='EVT').cwvDate,'2027-01-03');assert.equal(points.find(p=>p.name==='CF').date,'2027-09-01');
 const before=writes.length;await assert.rejects(()=>runMainScheduleSave('New',[{milestoneId:'deleted',basis:'POR',value:'2027-01-01'}],1));assert.equal(writes.length,before);
});
test('the HW date endpoint enforces login, HW edit permission, origin, input validity and shared version conflicts',async()=>{
 const request=(body,origin='https://example.test')=>new Request('https://example.test/api/schedule-main',{method:'POST',headers:{origin,host:'example.test'},body:JSON.stringify(body)});
 const body={project:'New',version:1,edits:[{milestoneId:'hw:evt',basis:'CWV',value:'2027-01-02'}]};
 globalThis.__mainAccess={email:null,permissions:{}};assert.equal((await route.POST(request(body))).status,401);
 globalThis.__mainAccess={email:'reader@example.test',permissions:{schedule:'view'}};assert.equal((await route.POST(request(body))).status,403);
 globalThis.__mainAccess={email:'hw-editor@example.test',permissions:{schedule:'view','schedule-hw':'edit'}};
 assert.equal((await route.POST(request(body,'https://foreign.test'))).status,403);
 assert.equal((await route.POST(request({...body,edits:[{milestoneId:'hw:evt',basis:'BAD',value:''}]}))).status,400);
 assert.equal((await route.POST(request(body))).status,200);assert.equal((await route.POST(request(body))).status,409);
});
test('HW Status can load one shared Main schedule without Schedule Generator page permission',async()=>{
 globalThis.__mainAccess={email:'generator-reader@example.test',permissions:{'toolbox-schedule-generate':'view'}};
 assert.equal((await route.GET(new Request('https://example.test/api/schedule-main?project=One'))).status,403);
 globalThis.__mainAccess={email:'hw-reader@example.test',permissions:{schedule:'view'}};
 const response=await route.GET(new Request('https://example.test/api/schedule-main?project=One'));
 assert.equal(response.status,200);
 const body=await response.json();
 assert.ok(body.schedule.columns.some(column=>column.porField==='main:A:POR'));
 assert.equal(body.record['main:A:POR'],'2026-04-18');
 assert.equal(body.record.Owner,'Team');
 const unpublished=await (await route.GET(new Request('https://example.test/api/schedule-main?project=Unpublished'))).json();
 assert.equal(unpublished.schedule.version,0);
 assert.ok(unpublished.schedule.columns.some(column=>column.name==='PCL'));
 assert.equal(unpublished.record.Owner,'Future team');
});
