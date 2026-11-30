import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import test from "node:test";
import {tables,requirementDate} from "../src/lib/new-requirement.ts";

let writes=[];
const parent=["r1","p1","PM","Review","Discuss","Pending",46000,46001,""];
const fake={
  values:{batchGetByDataFilter:async()=>({data:{valueRanges:tables.map((t,i)=>({
    dataFilters:[{gridRange:{sheetId:t.id}}],valueRange:{values:[t.columns,...(i?[]:[parent])]}
  }))}})},
  batchUpdate:async({requestBody})=>{writes.push(requestBody.requests);}
};
globalThis.requirementTestApi=fake;
const hooks=registerHooks({resolve(s,c,next){
  const virtual=source=>({shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(source)});
  if(s==="googleapis")return virtual("export const google={sheets:()=>({spreadsheets:globalThis.requirementTestApi}),auth:{GoogleAuth:class {}}}");
  if(s==="@/lib/auth-guard")return virtual("export const requireEditor=async()=>({ok:true}),requireViewer=requireEditor;");
  if(s.startsWith("@/"))return next(new URL("../src/"+s.slice(2)+".ts",import.meta.url).href,c);
  return next(s,c);
}});
const {PATCH}=await import("../src/app/api/new-requirement/route.ts");
hooks.deregister();
const patch=fields=>PATCH(new Request("http://localhost/api/new-requirement",{method:"PATCH",body:JSON.stringify({id:"r1",changes:[],...fields})}));
test("edit due and status alone or together with notes; reject stale or invalid edits before any write",async()=>{
  const date="2026-11-25";
  parent[7]=requirementDate(date)[0];
  assert.equal((await patch({due:{before:date,after:"TBD"}})).status,200);
  assert.deepEqual(writes[0].map(r=>r.updateCells.rows[0].values[0].userEnteredValue),[undefined,{stringValue:"TBD"}]);
  parent[7]="";parent[8]="TBD";
  assert.equal((await patch({due:{before:"TBD",after:date},status:{before:"Pending",after:"Landing"},action:{before:"Discuss",after:"Ready"},changes:[{dimension:"Tech",before:"",after:"Reviewed"}]})).status,200);
  assert.deepEqual(writes[1].slice(0,4).map(r=>[r.updateCells.start.columnIndex,r.updateCells.rows[0].values[0].userEnteredValue]),[[5,{stringValue:"Landing"}],[7,{numberValue:requirementDate(date)[0]}],[8,undefined],[4,{stringValue:"Ready"}]]);
  assert.ok(writes[1][4].appendCells);
  assert.equal((await patch({status:{before:"Pending",after:"Ongoing"}})).status,200);
  assert.equal((await patch({status:{before:"Landing",after:"Ongoing"}})).status,409);
  assert.equal((await patch({due:{before:date,after:"TBD"}})).status,409);
  assert.equal((await patch({status:{before:"Pending",after:"Cancelled"}})).status,400);
  assert.equal((await patch({due:{before:"TBD",after:"2026-02-30"}})).status,400);
  assert.equal(writes.length,3);
});
