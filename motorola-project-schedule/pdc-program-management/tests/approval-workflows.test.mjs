import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const root = new URL('../src/', import.meta.url);
const hook = registerHooks({resolve(s,c,next) {
  if (s === 'googleapis') return next('data:text/javascript,' + encodeURIComponent('export const google={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:globalThis.testApprovalSheets})}'),c);
  if (s.startsWith('@/')) return next(new URL(s.slice(2)+'.ts',root).href,c);
  if (s.startsWith('.') && c.parentURL?.startsWith(root.href) && !s.endsWith('.ts')) return next(new URL(s+'.ts',c.parentURL).href,c);
  return next(s,c);
}});
const { approvalKey, validPackageScopes } = await import('../src/lib/approval-packages.ts');
const { REQUEST_HEADERS, approveSelected, listAccessRequests, getAccessProfile, invalidateAccessCache } = await import('../src/lib/access-approval.ts');
hook.deregister();

test('bulk approvals and upgrade lifecycle',async()=>{
  const email='fixture@motorola.com', reviewer='owner@example.test', scopes=[{page:'roadmap',permission:'view'},{page:'schedule-hw',permission:'edit'}];
  assert.ok(validPackageScopes(scopes));
  for (const scope of [{page:'*',permission:'edit'},{page:'prototype',permission:'edit'},{page:'function-tpm',permission:'view'}]) assert.equal(validPackageScopes([scope]),false);
  assert.equal(validPackageScopes([scopes[0],scopes[0]]),false);
  const row=(page,perm,status)=>['now','Test',email,'','Testing',status,page,perm,'user','','','shared-id'];
  const rows=[[...REQUEST_HEADERS],row('roadmap','view','Approved'),row('roadmap','edit','Pending'),row('schedule','view','Pending')];
  const writes=[];
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID='fixture';
  globalThis.testApprovalSheets={
    get:async()=>({data:{sheets:['Requests','Permission Packages'].map((title,sheetId)=>({properties:{title,sheetId}}))}}),
    values:{get:async({range})=>({data:{values:range.startsWith('Requests!')?rows:[['package_id','name','permissions_json'],['pkg','Test package',JSON.stringify(scopes)]]}}),
      batchUpdate:async({requestBody:{data}})=>{writes.push(data);for(const {range,values} of data){const [,col,n]=range.match(/Requests!([FJ])(\d+)/);rows[n-1].splice(col==='F'?5:9,values[0].length,...values[0]);}}},
    batchUpdate:async({requestBody:{requests}})=>{writes.push(requests);for(const {appendCells,updateCells} of requests){
      const values=(appendCells??updateCells).rows[0].values.map(c=>c.userEnteredValue.stringValue);
      if(appendCells)rows.push(values);else rows[updateCells.start.rowIndex].splice(updateCells.start.columnIndex,values.length,...values);
    }},
  };
  try {
    assert.equal((await getAccessProfile(email)).permissions.roadmap,'view');
    const keys=(await listAccessRequests()).slice(1).map(approvalKey);
    rows[2][5]='Denied';
    await assert.rejects(approveSelected(keys,reviewer,'super_admin'),/changed/);
    assert.equal(writes.length,0);invalidateAccessCache();
    assert.equal((await getAccessProfile(email)).permissions.roadmap,'view');
    rows[2][5]='Pending';
    await approveSelected(keys,reviewer,'super_admin');
    assert.equal(writes.length,1);assert.equal(rows[3][9],reviewer);
    assert.equal((await getAccessProfile(email)).permissions.roadmap,'edit');
    await assert.rejects(approveSelected(keys,reviewer,'super_admin'),/changed/);
  } finally {delete globalThis.testApprovalSheets;delete process.env.ACCESS_REQUESTS_SPREADSHEET_ID;}
});
