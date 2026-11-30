import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
const srcUrl=new URL('../src/',import.meta.url).href;
const approvalUrl=new URL('../src/lib/access-approval.ts',import.meta.url).href;
const source=await readFile(new URL(approvalUrl),'utf8');
const owner=source.match(/const CODE_OWNER_EMAILS = \["([^"]+)"\]/)[1];
const moduleUrl=code=>'data:text/javascript,'+encodeURIComponent(code);
const approvalMock=moduleUrl(`export * from ${JSON.stringify(approvalUrl)}; export async function getAccessProfile(email){ return {email,role:globalThis.__adminOwnerTest.role,canSignIn:true,permissions:{'*':'edit'}}; }`);
const authMock=moduleUrl('export async function auth(){const t=globalThis.__adminOwnerTest;return t.email?{user:{email:t.email}}:null;}');
const nextMock=moduleUrl('export const NextResponse={json:(body,init)=>Response.json(body,init)};');
const hook=registerHooks({resolve(specifier,context,next){
 if(specifier==='@/auth')return next(authMock,context);
 if(specifier==='@/lib/access-approval')return next(approvalMock,context);
 if(specifier==='next/server')return next(nextMock,context);
 if(specifier.startsWith('@/'))return next(new URL('../src/'+specifier.slice(2)+'.ts',import.meta.url).href,context);
 if(specifier.startsWith('.')&&context.parentURL?.startsWith(srcUrl)&&!/\.[a-z]+$/i.test(specifier))return next(new URL(specifier+'.ts',context.parentURL).href,context);
 return next(specifier,context);
}});
const guard=await import('../src/lib/auth-guard.ts');
const me=await import('../src/app/api/me/route.ts');
const routes=await Promise.all(['access-requests','access-pages','roles','permission-packages','project-classifications'].map(name=>import(`../src/app/api/admin/${name}/route.ts`)));
hook.deregister();
after(()=>{delete globalThis.__adminOwnerTest;});
const session=(email,role='user')=>{globalThis.__adminOwnerTest={email,role};};
test('the owner can administer and sees the badge capability',async()=>{
 session(owner.toUpperCase(),'super_admin');
 assert.equal((await guard.requireAdministrationOwner()).ok,true);
 assert.equal((await (await me.GET(new Request('https://example.test/api/me'))).json()).canAdmin,true);
});
test('other admin roles do not grant Admin access or badge visibility',async()=>{
 for(const role of ['user','admin','super_admin']){
  session('another-person@example.test',role);
  const result=await guard.requireAdministrationOwner();assert.equal(result.ok,false);assert.equal(result.response.status,403);
  const profile=await (await me.GET(new Request('https://example.test/api/me'))).json();assert.equal(profile.canAdmin,false);
 }
 // The separate administrator guard used by Prototype is unchanged.
 session('another-person@example.test','admin');assert.equal((await guard.requireAdministrator()).ok,true);
});
test('every Admin data and write endpoint rejects other users and anonymous requests',async()=>{
 for(const route of routes)for(const [method,handler]of Object.entries(route).filter(([method,value])=>['GET','POST','PATCH'].includes(method)&&typeof value==='function')){
  for(const role of ['user','admin','super_admin']){
   session('another-person@example.test',role);
   const response=await handler(new Request('https://example.test/api/admin/test',{method}));assert.equal(response.status,403);
  }
  session(null);const response=await handler(new Request('https://example.test/api/admin/test',{method}));assert.equal(response.status,401);
 }
 session(null);assert.equal((await (await me.GET(new Request('https://example.test/api/me'))).json()).canAdmin,false);
});
