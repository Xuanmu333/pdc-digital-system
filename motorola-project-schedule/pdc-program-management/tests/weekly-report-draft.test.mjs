import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";

const mocks={
  "@/lib/auth-guard":"export const requireViewer = async () => globalThis.draftAccount ? {ok:true,session:{email:globalThis.draftAccount}} : {ok:false,response:new Response(null,{status:401})}",
  "@/lib/function-data-sheets":"export const getFunctionSheets = () => ({spreadsheets:globalThis.draftApi})",
};
const hook=registerHooks({resolve(s,c,next){
  if(mocks[s])return {url:"data:text/javascript,"+encodeURIComponent(mocks[s]),shortCircuit:true};
  if(s==="@/lib/weekly-email")return next(new URL("../src/lib/weekly-email.ts",import.meta.url).href,c);
  if(s.startsWith("./")&&!s.endsWith(".ts")&&c.parentURL?.includes("/src/lib/"))return next(s+".ts",c);
  return next(s,c);
}});
const {GET,PUT}=await import("../src/app/api/weekly-report-draft/route.ts");
hook.deregister();

test("personal draft survives reopening; other viewers cannot read or overwrite it",async()=>{
  process.env.ACCESS_REQUESTS_SPREADSHEET_ID="test-workbook";
  let rows;
  globalThis.draftApi={
    get:async()=>({data:{sheets:rows?[{properties:{title:"weekly_report_email_drafts"}}]:[]}}),
    batchUpdate:async({requestBody})=>{rows=[requestBody.requests[1].updateCells.rows[0].values.map(v=>v.userEnteredValue.stringValue)]},
    values:{get:async()=>({data:{values:rows}}),append:async arg=>rows.push(...arg.requestBody.values),
      update:async arg=>{if(arg.range.endsWith("!D1:F1"))rows[0].push(...arg.requestBody.values[0]);else rows[Number(arg.range.match(/!A(\d+)/)[1])-1]=arg.requestBody.values[0]}},
  };
  const save=(owner,to,cc="",opts={})=>PUT(new Request("https://example.invalid",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({owner,to,cc,...opts})}));
  const a="a@example.invalid",b="b@example.invalid",dest='"Demo; Group" <team@example.invalid>';
  assert.equal((await GET()).status,401);
  globalThis.draftAccount=a.toUpperCase();
  assert.deepEqual(await (await GET()).json(),{owner:a,to:"",cc:"",drafts:[]});
  assert.equal(rows,undefined);
  assert.equal((await save(a,dest,"copy@example.invalid; "+dest)).status,200);
  globalThis.draftAccount=b;
  assert.deepEqual(await (await GET()).json(),{owner:b,to:"",cc:"",drafts:[]});
  assert.equal((await save(a,"")).status,409);
  assert.equal((await save(b,"invalid")).status,400);
  assert.equal((await save(b,"other@example.invalid")).status,200);
  globalThis.draftAccount=a;
  assert.equal((await (await GET()).json()).drafts[0].cc,"copy@example.invalid");
  assert.equal((await save(a,"","")).status,200);
  assert.equal((await (await GET()).json()).to,"");
  globalThis.draftAccount=b;
  assert.equal((await (await GET()).json()).to,"other@example.invalid");

  // Existing three-column account drafts remain readable without any migration on GET.
  rows=[["user_email","to_recipients","cc_recipients"],[a,dest,"copy@example.invalid"],[b,"other@example.invalid",""]];
  globalThis.draftAccount=a;
  assert.deepEqual((await (await GET()).json()).drafts,[{id:"default",name:"My draft",to:dest,cc:"copy@example.invalid",updatedAt:""}]);
  const second=(await (await save(a,"iot@example.invalid","",{id:null,name:"IoT"})).json()).draft;
  assert.ok(second.id);assert.equal(rows[0].length,6);
  assert.deepEqual((await (await GET()).json()).drafts.map(d=>d.name),["IoT","My draft"]);
  assert.equal((await save(a,"","",{id:null,name:"iot"})).status,409);
  assert.equal((await save(a,"latest@example.invalid","",{id:second.id,name:"IoT team"})).status,200);
  const drafts=(await (await GET()).json()).drafts;
  assert.equal(drafts.length,2);assert.equal(drafts[0].name,"IoT team");assert.equal(drafts[1].to,dest);
  globalThis.draftAccount=b;
  assert.equal((await save(b,"","",{id:second.id,name:"IoT team"})).status,404);
  assert.equal((await (await GET()).json()).drafts.length,1);
});
