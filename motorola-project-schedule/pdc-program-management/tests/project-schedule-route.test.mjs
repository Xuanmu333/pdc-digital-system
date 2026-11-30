import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const data=code=>'data:text/javascript,'+encodeURIComponent(code),src=new URL('../src/',import.meta.url).href;
globalThis.__domainAccess={permissions:{},signedIn:true,writes:0};
const hooks=registerHooks({resolve(s,c,next){
 if(s==='@/lib/auth-guard')return next(data(`export async function requireViewer(page){const a=globalThis.__domainAccess;return a.signedIn&&a.permissions[page]?{ok:true,session:{canEdit:a.permissions[page]==='edit'}}:{ok:false,response:Response.json({}, {status:a.signedIn?403:401})};}export async function getEditSession(page){return {canEdit:globalThis.__domainAccess.permissions[page]==='edit'};}`),c);
 if(s==='@/lib/project-schedule-service')return next(data(`export class ProjectScheduleValidationError extends Error{};export async function loadProjectSchedule(){return {version:2};}export async function saveProjectSchedule(project,version){if(version!==2)return {ok:false,conflict:true,version:2};globalThis.__domainAccess.writes++;return {ok:true,version:3};}`),c);
 if(s==='@/lib/roadmap-project-options')return next(data("export async function loadRoadmapProjects(){return ['Known'];}"),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',src).href,c);
 return next(s,c);
}});
const route=await import('../src/app/api/project-schedule/route.ts');hooks.deregister();after(()=>delete globalThis.__domainAccess);
const request=(body,origin='https://example.test')=>new Request('https://example.test/api/project-schedule',{method:'POST',headers:{origin,host:'example.test'},body:JSON.stringify(body)});
const body={project:'Known',version:2,libraryVersion:1,changes:{domain:'SW',lanes:[]}};
test('Status and Database schedule readers can load shared schedules without widening write permissions',async()=>{
 globalThis.__domainAccess.permissions={'schedule-all':'view'};
 assert.equal((await route.GET(new Request('https://example.test/api/project-schedule?project=Known'))).status,200);
 assert.equal((await route.POST(request(body))).status,403);
 globalThis.__domainAccess.permissions={schedule:'view','schedule-sw':'edit'};
 assert.equal((await route.POST(request(body))).status,200);
 assert.equal((await route.POST(request({...body,changes:{domain:'Camera',lanes:[]}}))).status,403);
 assert.equal(globalThis.__domainAccess.writes,1);
});
test('authentication, origin, project identity and optimistic version are checked before write',async()=>{
 globalThis.__domainAccess.signedIn=false;
 assert.equal((await route.POST(request(body))).status,401);globalThis.__domainAccess.signedIn=true;
 assert.equal((await route.POST(request(body,'https://foreign.test'))).status,403);
 assert.equal((await route.POST(request({...body,libraryVersion:undefined}))).status,400);
 assert.equal((await route.POST(request({...body,project:'Unknown',version:0}))).status,400);
 assert.equal((await route.POST(request({...body,version:1}))).status,409);
 assert.equal(globalThis.__domainAccess.writes,1);
});
