import assert from 'node:assert/strict';
import {test} from 'node:test';
import {registerHooks} from 'node:module';
import {integrationPath,swiftIntegration} from '../src/lib/page-integrations.ts';

let grid=null, writes=0, owner=true, member=false;
globalThis.__integrationApi={
  values:{
    async get(){if(!grid)throw Error('Unable to parse range: Page Integrations!A:C');return {data:{values:structuredClone(grid)}};},
    async append({requestBody}){grid.push(...requestBody.values);writes++;},
    async update({range,requestBody}){grid[Number(range.match(/!A(\d+)/)[1])-1]=requestBody.values[0];writes++;},
  },
  async batchUpdate({requestBody}){grid=requestBody.requests[1].updateCells.rows.map(r=>r.values.map(c=>c.userEnteredValue.stringValue));writes++;},
};
globalThis.__integrationGuard=k=>(k==='owner'?owner:member)?{ok:true}:{ok:false,response:Response.json({}, {status:403})};
const data=s=>'data:text/javascript,'+encodeURIComponent(s);
const hook=registerHooks({resolve(s,c,next){
  if(s==='googleapis')return next(data('export const google={sheets:()=>({spreadsheets:globalThis.__integrationApi}),auth:{GoogleAuth:class{}}}'),c);
  if(s==='@/lib/auth-guard')return next(data('export const requireAdministrationOwner=()=>globalThis.__integrationGuard("owner"), requireViewer=()=>globalThis.__integrationGuard("member");'),c);
  if(s.startsWith('@/lib/'))return next(new URL('../src/'+s.slice(2)+'.ts',import.meta.url).href,c);
  if(s==='./page-integrations')return next(s+'.ts',c);
  return next(s,c);
}});
const admin=await import('../src/app/api/admin/page-integrations/route.ts');
const viewer=await import('../src/app/api/page-integrations/[id]/route.ts');
hook.deregister();
test('owner can change independent external sources without renaming routes, granting access or writing during reads',async()=>{
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID='mock-book';
  const req=(body,origin='https://pdc.example')=>new Request('http://internal/api/admin/page-integrations',{method:'POST',headers:{origin,'x-forwarded-host':'pdc.example','Content-Type':'application/json'},body:JSON.stringify(body)});
  const view=id=>viewer.GET(new Request('https://pdc.example'),{params:Promise.resolve({id})});
  assert.deepEqual((await (await view('swift-ai')).json()).page,swiftIntegration);
  assert.equal(writes,0);
  const change={id:'swift-ai',url:'https://next.example/new'};
  owner=false;
  for(const fn of [admin.GET,admin.POST,admin.PATCH])assert.equal((await fn(req(change))).status,403);
  owner=true;
  assert.equal((await admin.PATCH(req(change,'https://other.example'))).status,403);
  for(const url of ['','http://external.example','javascript:void(0)','https://user:pass@external.example','https://pdc.example/ai-assistant'])
    assert.equal((await admin.PATCH(req({...change,url}))).status,400);
  assert.equal(writes,0);
  assert.equal((await admin.PATCH(req(change))).status,200);
  assert.equal((await (await view('swift-ai')).json()).page.url,change.url);
  const created=await admin.POST(req({name:'Engineering',url:'https://engineering.example/'}));assert.equal(created.status,201);
  const {page}=await created.json();assert.equal((await view(page.id)).status,403);
  member=true;assert.equal((await (await view(page.id)).json()).page.name,'Engineering');
  assert.equal((await admin.PATCH(req({...page,url:'https://new.example/engineering'}))).status,200);
  assert.equal((await (await view('swift-ai')).json()).page.url,change.url);
  assert.equal(integrationPath(page.id),'/connected-pages/'+page.id);
  assert.equal((await view('missing')).status,404);
  assert.equal((await admin.PATCH(req({...page,id:'missing'}))).status,404);
  assert.equal(grid.length,3);
});
