import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {registerHooks} from 'node:module';
const src=new URL('../src/',import.meta.url).href,data=code=>'data:text/javascript,'+encodeURIComponent(code);
const approval=new URL('../src/lib/access-approval.ts',import.meta.url).href;
globalThis.__standardFieldAccess={email:'editor@example.test',role:'user',permissions:{'*':'edit'},writes:[],version:1};
const hook=registerHooks({resolve(s,c,next){
 if(s==='@/auth')return next(data('export async function auth(){const a=globalThis.__standardFieldAccess;return a.email?{user:{email:a.email}}:null;}'),c);
 if(s==='@/lib/access-approval')return next(data(`export * from ${JSON.stringify(approval)};export async function getAccessProfile(email){const a=globalThis.__standardFieldAccess;if(a.fail)throw Error('Unavailable');return {email,role:a.role,canSignIn:true,permissions:a.permissions};}`),c);
 if(s==='@/lib/standard-milestone-library-store')return next(data(`export class StandardLibraryConflict extends Error{};export async function readStandardMilestoneLibrary(){const a=globalThis.__standardFieldAccess;return {fields:a.fields,version:a.version,catalog:{}};}export async function saveStandardMilestoneLibrary(fields,version,identities){const a=globalThis.__standardFieldAccess;if(version!==a.version)throw new StandardLibraryConflict('A newer library exists.');a.writes.push({fields,version,identities});a.fields=fields;return {fields,version:++a.version,catalog:{}};}`),c);
 if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',src).href,c);
 if(s.startsWith('.')&&c.parentURL?.startsWith(src)&&!s.endsWith('.ts'))return next(s+'.ts',c);
 return next(s,c);
}});
const {GET,POST}=await import('../src/app/api/schedule-standard-fields/route.ts');
const {DEFAULT_STANDARD_FIELDS}=await import('../src/lib/standard-milestone-library.ts');hook.deregister();
globalThis.__standardFieldAccess.fields=structuredClone(DEFAULT_STANDARD_FIELDS);
after(()=>delete globalThis.__standardFieldAccess);
const state=globalThis.__standardFieldAccess;
const request=(body,origin='https://pdc.test')=>new Request('https://pdc.test/api/schedule-standard-fields',{method:'POST',headers:{origin,host:'pdc.test'},body:JSON.stringify(body)});
test('all authorized roles can read, but only super_admin gets the standard field edit capability',async()=>{
 for(const role of ['user','admin','super_admin']){
  state.role=role;const response=await GET();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
  const body=await response.json();assert.equal(body.canEdit,role==='super_admin');assert.deepEqual(body.fields,DEFAULT_STANDARD_FIELDS);
 }
});
test('ordinary editors and administrators cannot write even with wildcard edit or forged client role flags',async()=>{
 const before=structuredClone(state.fields);
 for(const role of ['user','admin']){
  state.role=role;state.permissions={'*':'edit'};
  const response=await POST(request({fields:DEFAULT_STANDARD_FIELDS,version:1,canEdit:true,role:'super_admin'}));
  assert.equal(response.status,403);assert.equal(state.writes.length,0);assert.deepEqual(state.fields,before);
 }
});
test('super administrators can save, while stale versions and invalid input keep the existing library intact',async()=>{
 state.role='super_admin';state.permissions={'toolbox-schedule-generate':'view'};
 const fields=structuredClone(DEFAULT_STANDARD_FIELDS);fields.Main[5]='evb';
 const response=await POST(request({fields,version:1}));assert.equal(response.status,200);assert.equal(state.writes.length,1);assert.equal(state.fields.Main[5],'evb');
 assert.equal((await POST(request({fields,version:1}))).status,409);assert.equal(state.writes.length,1);
 assert.equal((await POST(request({fields:{},version:2}))).status,400);assert.equal(state.writes.length,1);
 assert.equal((await POST(request({fields,version:2,identities:{Main:[{overviewPhase:'x'.repeat(81)}]}}))).status,400);assert.equal(state.writes.length,1);
 assert.equal((await POST(request({fields,version:2,identities:{Camera:[{overviewPhase:'PVT'}]}}))).status,400);assert.equal(state.writes.length,1);
 assert.equal((await POST(request({fields,version:2},'https://foreign.test'))).status,403);assert.equal(state.writes.length,1);
});
test('signed-out, unavailable permissions and missing page access fail closed for both endpoints',async()=>{
 state.email=null;assert.equal((await GET()).status,401);assert.equal((await POST(request({}))).status,401);
 state.email='editor@example.test';state.permissions={};assert.equal((await GET()).status,403);assert.equal((await POST(request({}))).status,403);
 state.fail=true;assert.equal((await GET()).status,503);assert.equal((await POST(request({}))).status,503);assert.equal(state.writes.length,1);
});
