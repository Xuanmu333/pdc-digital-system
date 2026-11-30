import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

const root=new URL('../src/',import.meta.url),mod=code=>'data:text/javascript,'+encodeURIComponent(code);
const hook=registerHooks({resolve(s,c,next){
  if(s==='googleapis')return next(mod('export const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:globalThis.pkgSheets})}'),c);
  if(s==='next/server')return next(mod('export const NextResponse=Response'),c);
  if(s.startsWith('@/'))return next(new URL(s.slice(2)+'.ts',root).href,c);
  if(s.startsWith('.')&&c.parentURL?.startsWith(root.href)&&!s.endsWith('.ts'))return next(s+'.ts',c);
  return next(s,c);
}});
const store=await import('../src/lib/access-approval.ts');
const {POST}=await import('../src/app/api/access-requests/route.ts');
hook.deregister();

test('legacy packages are private; edits preserve ID and grants; published requests require approval',async()=>{
  const email='test@motorola.com',initial=[{page:'roadmap',permission:'view'}];
  const packages=[['package_id','name','permissions_json'],['p','Test',JSON.stringify(initial)]];
  const approved=['now','Test',email,'','Existing access','Approved','roadmap','view','user','','','previous'];
  const requests=[store.REQUEST_HEADERS,approved];
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID='test';
  globalThis.pkgSheets={
    get:async()=>({data:{sheets:[{properties:{title:'Permission Packages'}}]}}),
    values:{get:async({range})=>({data:{values:range.startsWith('Requests!')?requests:packages}}),
      batchUpdate:async({requestBody:{data}})=>{for(const change of data){const [,col,n]=change.range.match(/!([AD])(\d+)/);packages[n-1].splice(col==='D'?3:0,change.values[0].length,...change.values[0]);}},
      append:async({requestBody:{values}})=>{requests.push(...values);}}
  };
  const submit=(scopes)=>POST(new Request('https://example.test/api/access-requests',{method:'POST',body:JSON.stringify({packageId:'p',name:'Test',email,reason:'Review',requests:scopes})}));
  try{
    assert.deepEqual(await store.listPublishedPackages(),[]);
    assert.equal((await submit(initial)).status,409);
    const scopes=[...initial,{page:'schedule-hw',permission:'edit'}];
    const pkg=await store.savePermissionPackage('Team',scopes,true,'p');
    assert.deepEqual(await store.listPublishedPackages(),[pkg]);assert.equal(packages.length,2);
    assert.equal((await submit(initial)).status,409);
    assert.equal((await submit(scopes)).status,200);
    assert.equal(requests.length,3);assert.deepEqual(requests[2].slice(5,9),['Pending','schedule-hw','edit','user']);
    const mixed=(packages, requests)=>POST(new Request('https://example.test/api/access-requests',{method:'POST',
      body:JSON.stringify({name:'Test',email,reason:'Review',packages,requests})}));
    const extra=[{page:'schedule-hw',permission:'view'},{page:'function-me',permission:'view'}];
    packages.push(['q','Second',JSON.stringify(extra),'true']);
    const picks=[{id:'p',scopes},{id:'q',scopes:extra}];
    assert.equal((await mixed([picks[0],{id:'q',scopes:initial}],[{page:'function-sw',permission:'*'}])).status,400);
    assert.equal((await mixed([picks[0],{id:'q',scopes:initial}],[])).status,409);
    assert.equal(requests.length,3);
    const result=await mixed(picks,[{page:'function-me',permission:'edit'}]);
    assert.equal(result.status,200);assert.equal((await result.json()).count,2);
    assert.deepEqual(requests.slice(3).map(r=>r.slice(5,8)).sort(),[
      ['Pending','function-me','edit'],['Pending','schedule-hw','edit']]);
    assert.equal(requests[3][11],requests[4][11]);
    packages.pop();
    await store.setPackageVisibility('p',false);
    await store.savePermissionPackage('Renamed',initial,undefined,'p');
    await store.setPackageVisibility('p',true);
    assert.deepEqual((await store.listPublishedPackages())[0],{id:'p',name:'Renamed',scopes:initial,published:true});
    await store.setPackageVisibility('p',false);
    await assert.rejects(store.setPackageVisibility('missing',true),/no longer available/);
    assert.equal(requests[1],approved);assert.equal(requests[2][5],'Pending');assert.deepEqual(await store.listPublishedPackages(),[]);
    assert.equal((await submit(initial)).status,409);
  }finally{delete globalThis.pkgSheets;delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID;}
});
