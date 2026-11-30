import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const state={loggedIn:true,canEdit:false,writes:[]};
globalThis.__overviewColorApi=state;
const source=new URL('../src/',import.meta.url);
const mocks={
 'next/server':'export const NextResponse={json:(value,init)=>Response.json(value,init)}',
 '@/lib/auth-guard':'export async function getEditSession(){const s=globalThis.__overviewColorApi;return s.loggedIn?{canAccess:true,canEdit:s.canEdit}:null}',
 '@/lib/component-sheets':'export async function readComponentOverview(){return {tables:[{sheet:"Display",headers:["Standard or Special"],rows:[["Standard"]]}],config:{}}};export async function saveComponentOverviewConfig(config){globalThis.__overviewColorApi.writes.push(config)}',
 '@/lib/sheets':'export async function readRoadmap(){return {prices:[],months:[]}};export async function readOnepageProjectMeta(){return {}};export function readProjectReference(){throw Error("Optional reference is unconfigured")}',
};
const hook=registerHooks({resolve(s,c,next){if(mocks[s])return next('data:text/javascript,'+encodeURIComponent(mocks[s]),c);if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',source).href,c);return next(s,c)}});
const {GET,PATCH}=await import('../src/app/api/component-overview/route.ts');hook.deregister();
after(()=>delete globalThis.__overviewColorApi);
test('colors retain existing overview edit permissions and reject unsafe CSS values',async()=>{
 const config={cardFields:{Display:['Standard or Special']},standardValueColors:{Display:{Standard:{backgroundColor:'#ccddee',color:'#112233'},Invalid:{backgroundColor:'url(unsafe)',color:'red'}}}};
 const req=()=>new Request('http://localhost/api/component-overview',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({config})});
 assert.equal((await PATCH(req())).status,403);state.loggedIn=false;assert.equal((await PATCH(req())).status,401);assert.equal(state.writes.length,0);
 state.loggedIn=true;state.canEdit=true;assert.equal((await PATCH(req())).status,200);
 assert.deepEqual(state.writes[0].standardValueColors.Display,{Standard:{backgroundColor:'#ccddee',color:'#112233'}});
});
test('an unconfigured optional reference cannot block overview data',async()=>{
 const response=await GET();assert.equal(response.status,200);assert.equal((await response.json()).tables.length,1);
});
