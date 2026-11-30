import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
import {ScheduleStorageSchemaError} from '../src/lib/schedule-template-store.ts';
const source=new URL('../src/',import.meta.url),moduleText=code=>'data:text/javascript,'+encodeURIComponent(code);
globalThis.__selfTemplateRoute={version:1,writes:0,canEdit:true};
const hooks=registerHooks({resolve(s,c,next){
 if(s==='@/lib/auth-guard')return next(moduleText(`export async function requireViewer(){return {ok:true,session:{canEdit:true}};}export async function requireEditor(){return globalThis.__selfTemplateRoute.canEdit?{ok:true,session:{canEdit:true}}:{ok:false,response:Response.json({}, {status:403})};}`),c);
 if(s==='@/lib/schedule-generate')return next(moduleText(`export async function runScheduleOverview(){return {version:globalThis.__selfTemplateRoute.version};}`),c);
 if(s==='@/lib/roadmap-project-options')return next(moduleText(`export async function loadRoadmapProjects(){return ['Own'];}`),c);
 if(s==='@/lib/project-schedule-service')return next(moduleText(`export class ProjectScheduleValidationError extends Error{};export async function loadProjectSchedule(){return {};};export async function saveProjectSchedule(project,version,libraryVersion,plan){const state=globalThis.__selfTemplateRoute;if(state.error)throw state.error;if(version!==state.version)return {ok:false,conflict:true,version:state.version};state.plan=plan;state.writes++;return {ok:true,version:++state.version};}`),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',source).href,c);
 if(s.startsWith('.')&&c.parentURL?.startsWith(source.href)&&!s.endsWith('.ts'))return next(s+'.ts',c);
 return next(s,c);
}});
const {POST}=await import('../src/app/api/schedule-overview/route.ts');hooks.deregister();after(()=>delete globalThis.__selfTemplateRoute);
const payload=version=>({project:'Own',templateProject:'Own',version,libraryVersion:1,plan:{settings:{roadmapProject:'Own'},timelines:[{id:'main',name:'Main',isMain:true,milestones:[{id:'pcl',name:'PCL',date:'2026-10-01',cwvDate:'2026-10-03',deps:[]}]}],holidays:[],generator:{version:1,connections:[]}}});
const request=(body,origin='https://test.invalid')=>new Request('https://test.invalid/api/schedule-overview?context=generator',{method:'POST',headers:{origin,host:'test.invalid','Content-Type':'application/json'},body:JSON.stringify(body)});
test('self-template API permits same source/destination and still enforces versions, origin and edit access',async()=>{
 assert.equal((await POST(request(payload(1)))).status,200);assert.equal(globalThis.__selfTemplateRoute.writes,1);
 assert.equal(globalThis.__selfTemplateRoute.plan.timelines[0].milestones[0].cwvDate,'2026-10-03');
 assert.equal((await POST(request(payload(1)))).status,409);assert.equal(globalThis.__selfTemplateRoute.writes,1);
 assert.equal((await POST(request(payload(2),'https://invalid.example'))).status,403);
 globalThis.__selfTemplateRoute.canEdit=false;assert.equal((await POST(request(payload(2)))).status,403);assert.equal(globalThis.__selfTemplateRoute.writes,1);
});
test('unrecognized or conflicting storage columns return an actionable error without reporting success or writing',async()=>{
 const state=globalThis.__selfTemplateRoute;state.canEdit=true;const writes=state.writes;
 try{
  for(const message of ['Unexpected schedule columns.','Conflicting duplicate schedule JSON column; original data has not been changed.']){
   state.error=new ScheduleStorageSchemaError(message);
   const result=await POST(request(payload(state.version)));assert.equal(result.status,422);
   const body=await result.json();assert.match(body.error,/table headers/);assert.match(body.error,/Nothing was saved/);assert.ok(!body.error.includes('Please retry'));assert.equal(state.writes,writes);
  }
 }finally{delete state.error;}
});
