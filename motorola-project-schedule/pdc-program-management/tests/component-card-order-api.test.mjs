import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const state={loggedIn:true,canEdit:false,writes:[]};
globalThis.__cardOrderApi=state;
const sourceRoot=new URL('../src/',import.meta.url);
const mocks={
 'next/server':'export const NextResponse={json:(value,init)=>Response.json(value,init)}',
 '@/lib/auth-guard':'export async function getEditSession(){const s=globalThis.__cardOrderApi;return s.loggedIn?{canAccess:true,canEdit:s.canEdit}:null}',
 '@/lib/component-sheets':'export async function readComponentDetailPage(){throw Error("No page read expected")};export async function readComponentTable(){throw Error("No data read expected for a config-only request")};export async function saveComponentTable(sheet,input){globalThis.__cardOrderApi.writes.push({sheet,input})}',
 '@/lib/roadmap-project-options':'export async function loadRoadmapProjects(){return []}',
 '@/lib/sheets-error':'export function sheetsErrorResponse(){return {status:500,error:"Test failure"}}',
};
const hook=registerHooks({resolve(s,c,next){
 if(mocks[s])return next('data:text/javascript,'+encodeURIComponent(mocks[s]),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',sourceRoot).href,c);
 return next(s,c);
}});
const {PATCH}=await import('../src/app/api/component/route.ts');hook.deregister();
after(()=>delete globalThis.__cardOrderApi);
test('card order uses aggregation edit permission and is normalized before saving',async()=>{
 const config={groupBy:['Size'],categoryBy:['Type'],cardFields:['Project'],cardOrder:{scope:['b','b',null,'a']}};
 const request=()=>new Request('http://localhost/api/component',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({sheet:'display',config})});
 assert.equal((await PATCH(request())).status,403);assert.equal(state.writes.length,0);
 state.loggedIn=false;assert.equal((await PATCH(request())).status,401);assert.equal(state.writes.length,0);
 state.loggedIn=true;state.canEdit=true;assert.equal((await PATCH(request())).status,200);
 assert.deepEqual(state.writes[0].input.config.cardOrder,{scope:['b','a']});
 assert.deepEqual(state.writes[0].input.cells,[]);assert.equal(state.writes[0].input.columnLayout,undefined);
 config.cardOrder={scope:['x'.repeat(45001)]};assert.equal((await PATCH(request())).status,400);assert.equal(state.writes.length,1);
});
