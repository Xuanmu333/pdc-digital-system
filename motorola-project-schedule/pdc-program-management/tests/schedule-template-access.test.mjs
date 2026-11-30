import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {registerHooks} from 'node:module';
import {ScheduleSheet} from '../src/lib/schedule-generate-sheet.ts';
import {createSharedTemplateService,runSharedTemplateAction} from '../src/lib/schedule-template-store.ts';
import {createScheduleService} from '../src/lib/schedule-generate-legacy.js';

const sheet=new ScheduleSheet(1,[]),legacy=createScheduleService({openById:()=>({getSheetByName:()=>sheet})},{getActiveUser:()=>({getEmail:()=> 'creator@example.test'})},'test');
legacy.saveGanttProject('shared','Shared template','{"timelines":[]}');
const srcUrl=new URL('../src/',import.meta.url).href;
const moduleUrl=code=>'data:text/javascript,'+encodeURIComponent(code);
const approvalUrl=new URL('../src/lib/access-approval.ts',import.meta.url).href;
const approvalMock=moduleUrl(`export * from ${JSON.stringify(approvalUrl)}; export async function getAccessProfile(email){ return {email,role:'user',canSignIn:true,permissions:globalThis.__templateAccess.permissions}; }`);
const authMock=moduleUrl('export async function auth(){return globalThis.__templateAccess.email?{user:{email:globalThis.__templateAccess.email}}:null;}');
const runtimeMock=moduleUrl(`export const SCHEDULE_ACTIONS=['getProjectList','loadGanttProject','saveGanttProject','renameProject','deleteProject'];export const WRITE_ACTIONS=new Set(['saveGanttProject','renameProject','deleteProject']);export async function runScheduleAction(action,args){return globalThis.__templateAction(action,args);}export async function runScheduleTemplates(){return {templates:globalThis.__templateAction('getProjectList',[])};}`);
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==='@/auth')return next(authMock,context);
 if(specifier==='@/lib/access-approval')return next(approvalMock,context);
 if(specifier==='@/lib/schedule-generate')return next(runtimeMock,context);
 if(specifier.startsWith('@/'))return next(new URL('../src/'+specifier.slice(2)+'.ts',import.meta.url).href,context);
 if(specifier.startsWith('.')&&context.parentURL?.startsWith(srcUrl)&&!/\.[a-z]+$/i.test(specifier))return next(new URL(specifier+'.ts',context.parentURL).href,context);
 return next(specifier,context);
}});
const rpc=await import('../src/app/api/schedule-generate/route.ts');
const catalog=await import('../src/app/api/schedule-templates/route.ts');hook.deregister();
globalThis.__templateAction=(action,args)=>runSharedTemplateAction(sheet,action,args);
after(()=>{delete globalThis.__templateAccess;delete globalThis.__templateAction;});
const session=(email,permissions)=>{globalThis.__templateAccess={email,permissions};};
const request=(action,args=[],origin='https://example.test')=>new Request('https://example.test/api/schedule-generate',{method:'POST',headers:{origin,host:'example.test','content-type':'application/json'},body:JSON.stringify({action,args})});

test('page-authorized readers see the same formerly private template without ownership metadata',async()=>{
 const before=structuredClone(sheet.rows);
 for(const email of ['editor-a@example.test','editor-b@example.test']){
  session(email,{'toolbox-schedule-generate':'view',schedule:'view'});
  const response=await rpc.POST(request('loadGanttProject',['shared','outdated-owner@example.test']));assert.equal(response.status,200);
  const {result}=await response.json();assert.equal(result.gantt_json,'{"timelines":[]}');assert.equal('owner_id' in result,false);assert.equal('permission' in result,false);
  assert.equal((await catalog.GET()).status,200);
 }
 assert.deepEqual(sheet.rows,before);
});
test('another editor updates the shared ID while view-only users cannot write or delete',async()=>{
 session('reader@example.test',{'toolbox-schedule-generate':'view',schedule:'view'});
 const before=structuredClone(sheet.rows);
 for(const [action,args]of [['saveGanttProject',['shared','Changed','{"timelines":[]}',null,1]],['renameProject',['shared','Renamed']],['deleteProject',['shared']]])assert.equal((await rpc.POST(request(action,args))).status,403);
 assert.deepEqual(sheet.rows,before);
 session('editor-b@example.test',{'toolbox-schedule-generate':'edit',schedule:'edit'});
 const response=await rpc.POST(request('saveGanttProject',['shared','Updated','{"timelines":[]}',null,1]));assert.equal(response.status,200);assert.equal((await response.json()).result.ok,true);
 assert.equal(sheet.rows.length,2);assert.equal(createSharedTemplateService(sheet).loadGanttProject('shared').project_version,2);
});
test('sign-in, both catalog page permissions and same-origin restrictions remain required',async()=>{
 session(null,{});assert.equal((await rpc.POST(request('getProjectList'))).status,401);assert.equal((await catalog.GET()).status,401);
 session('blocked@example.test',{schedule:'view'});assert.equal((await rpc.POST(request('getProjectList'))).status,403);assert.equal((await catalog.GET()).status,403);
 session('generator-only@example.test',{'toolbox-schedule-generate':'view'});assert.equal((await catalog.GET()).status,403);
 session('editor@example.test',{'toolbox-schedule-generate':'edit',schedule:'edit'});assert.equal((await rpc.POST(request('deleteProject',['shared'],'https://foreign.test'))).status,403);
});
