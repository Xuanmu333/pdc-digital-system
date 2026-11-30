import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const moduleURL=code=>'data:text/javascript,'+encodeURIComponent(code);
const guards=moduleURL(`const guard=kind=>{const role=globalThis.__automationRole;const allowed=kind==='owner'?role==='owner':kind==='editor'?['editor','owner'].includes(role):!!role;return allowed?{ok:true,session:{email:role+'@example.test',canEdit:role==='editor'||role==='owner'}}:{ok:false,response:Response.json({error:'Denied'},{status:role?403:401})}};export const requireViewer=async()=>guard('viewer');export const requireEditor=async()=>guard('editor');export const requireAdministrationOwner=async()=>guard('owner');`);
const store=moduleURL(`const data={tasks:[],tools:[],categories:['Engineering'],revision:'r1'};export const readTools=async()=>data;export const readPlan=async()=>data;export const saveTools=async()=>data;export const savePlan=async()=>data;export const saveCategories=async()=>data;export const saveWorkspace=async()=>data;export const saveCategoriesWithPlan=async()=>({collection:data,plan:data});export const saveToolWithPlan=async()=>({collection:data,plan:data});export class PlanError extends Error{constructor(message,status=400){super(message);this.status=status}}`);
const approval=moduleURL(`export const isAdministrationOwner=email=>email==='owner@example.test';`);
const readStore=moduleURL(`export const readWorkspace=async(refresh)=>{globalThis.__workspaceReads=(globalThis.__workspaceReads||0)+1;globalThis.__workspaceRefresh=refresh;return {collection:{tools:[],categories:[],revision:'c'},plan:{tasks:[],revision:'p'}}};export const invalidateWorkspaceRead=()=>{globalThis.__workspaceInvalidations=(globalThis.__workspaceInvalidations||0)+1};`);
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==='@/lib/auth-guard')return next(guards,context);
 if(specifier==='@/lib/access-approval')return next(approval,context);
 if(specifier==='@/lib/automation/workspace-read')return next(readStore,context);
 if(specifier.endsWith('/plan-store.mjs')||specifier.endsWith('/tool-store.mjs')||specifier.endsWith('/workspace-store.mjs'))return next(store,context);
 if(specifier.startsWith('@/'))return next(new URL('../src/'+specifier.slice(2)+(/\.[a-z]+$/.test(specifier)?'':'.ts'),import.meta.url).href,context);
 if(specifier.startsWith('.')&&!/\.[a-z]+$/.test(specifier)&&context.parentURL?.endsWith('/covers.ts'))return next(new URL(specifier+'.ts',context.parentURL).href,context);
 return next(specifier,context);
}});
const routes=Object.fromEntries(await Promise.all(['tools','plan','categories','covers','workspace'].map(async name=>[name,await import(`../src/app/api/automation/${name}/route.ts`)])));
hook.deregister();after(()=>delete globalThis.__automationRole);
const req=(method='PUT',origin='http://localhost:3000')=>new Request('http://localhost:3000/api/automation/test',{method,headers:{host:'localhost:3000',origin,'content-type':'application/json'},body:'{}'});
test('anonymous requests cannot read or change workspace data',async()=>{
 globalThis.__automationRole=null;
 const reads=globalThis.__workspaceReads||0;
 assert.equal((await routes.workspace.GET(new Request('http://localhost/api/automation/workspace'))).status,401);
 assert.equal(globalThis.__workspaceReads||0,reads);
 for(const name of ['tools','plan'])assert.equal((await routes[name].GET()).status,401);
 for(const name of ['tools','plan','categories','workspace'])assert.equal((await routes[name].PUT(req())).status,401);
 assert.equal((await routes.covers.POST(req('POST'))).status,401);
});
test('combined reads check each user permission and explicit refresh; writes invalidate cached snapshots',async()=>{
 for(const role of ['viewer','owner']){
  globalThis.__automationRole=role;
  const response=await routes.workspace.GET(new Request('http://localhost/api/automation/workspace?refresh=1'));
  assert.equal(response.headers.get('cache-control'),'no-store');
  const data=await response.json();assert.equal(data.collection.canManage,role==='owner');assert.equal(data.collection.canEdit,true);assert.equal(globalThis.__workspaceRefresh,true);
 }
 for(const name of ['tools','plan','categories','workspace']){
  const before=globalThis.__workspaceInvalidations||0;
  assert.equal((await routes[name].PUT(req())).status,200);
  assert.equal(globalThis.__workspaceInvalidations,before+1);
 }
});
test('viewer can edit tools but cannot bulk edit; editors cannot change owner settings',async()=>{
 globalThis.__automationRole='viewer';assert.equal((await routes.tools.GET()).status,200);
 assert.equal((await (await routes.tools.GET()).json()).canEdit,true);
 for(const name of ['tools','plan','categories','workspace'])assert.equal((await routes[name].PUT(req())).status,403);
 globalThis.__automationRole='editor';assert.equal((await routes.tools.PUT(req())).status,200);
 for(const name of ['plan','categories','workspace'])assert.equal((await routes[name].PUT(req())).status,403);
 const data=await (await routes.tools.GET()).json();assert.equal(data.canManage,false);assert.equal(data.canEdit,true);
});
test('owner can edit through same-origin routes; cross-origin writes fail',async()=>{
 globalThis.__automationRole='owner';assert.equal((await (await routes.tools.GET()).json()).canManage,true);
 for(const name of ['tools','plan','categories','workspace']){assert.equal((await routes[name].PUT(req())).status,200);assert.equal((await routes[name].PUT(req('PUT','https://untrusted.example'))).status,403)}
});

test('all page viewers can submit a tool with its plan but not unrestricted plans or settings',async()=>{
 const submission=()=>new Request('http://localhost:3000/api/automation/tools',{method:'PUT',headers:{host:'localhost:3000',origin:'http://localhost:3000','content-type':'application/json'},body:JSON.stringify({tool:{id:'one'},plan:{}})});
 for(const [role,status]of [[null,401],['viewer',200],['editor',200],['owner',200]]){globalThis.__automationRole=role;const response=await routes.tools.PUT(submission());assert.equal(response.status,status);if(status===200)assert.ok((await response.json()).plan)}
 globalThis.__automationRole='editor';assert.equal((await routes.workspace.PUT(req())).status,403);assert.equal((await routes.plan.PUT(req())).status,403);
});

test('authorized uploads write image bytes to the server directory and reject disguised files',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'automation-upload-route-')),previous=process.env.AUTOMATION_UPLOAD_DIR;
 process.env.AUTOMATION_UPLOAD_DIR=directory;globalThis.__automationRole='viewer';
 const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1Z8AAAAASUVORK5CYII=','base64');
 const upload=body=>new Request('http://localhost:3000/api/automation/covers',{method:'POST',headers:{host:'localhost:3000',origin:'http://localhost:3000','content-type':'image/png'},body});
 try{
  const response=await routes.covers.POST(upload(bytes));assert.equal(response.status,201);
  const {url}=await response.json();assert.match(url,/^\/api\/automation\/covers\/[a-f0-9-]{36}\.png$/);
  assert.deepEqual(await readFile(join(directory,url.split('/').at(-1))),bytes);
  assert.equal((await routes.covers.POST(upload('not an image'))).ok,false);
 }finally{if(previous===undefined)delete process.env.AUTOMATION_UPLOAD_DIR;else process.env.AUTOMATION_UPLOAD_DIR=previous;await rm(directory,{recursive:true,force:true})}
});
