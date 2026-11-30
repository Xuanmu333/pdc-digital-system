import assert from "node:assert/strict";
import test from "node:test";
import {registerHooks} from "node:module";
import {tables} from "../src/lib/new-requirement.ts";

let allowed=true,reads=0;const batches=[];
const rows=[[["a"],["b"]],[["b","Tech","Keep"],["a","Tech","Original"],["a","Cost","Before"]]];
globalThis.impactTestGuard=async()=>allowed?{ok:true}:{ok:false,response:new Response(null,{status:403})};
globalThis.impactTestGoogle={auth:{GoogleAuth:class{}},sheets:()=>({spreadsheets:{
  values:{batchGetByDataFilter:async()=>{reads++;return {data:{valueRanges:tables.map((t,i)=>({dataFilters:[{gridRange:{sheetId:t.id}}],valueRange:{values:[t.columns,...rows[i]]}}))}}}},
  batchUpdate:async req=>batches.push(req.requestBody.requests),
}})};
const mocks={googleapis:"export const google=globalThis.impactTestGoogle","@/lib/auth-guard":"export const requireEditor=globalThis.impactTestGuard,requireViewer=requireEditor"};
const h=registerHooks({resolve(s,c,next){if(Object.hasOwn(mocks,s))return {url:"mock:"+s,shortCircuit:true};if(["@/lib/new-requirement","@/lib/read-cache"].includes(s))return next(new URL("../src/lib/"+s.slice(6)+".ts",import.meta.url).href,c);return next(s,c)},load(url,c,next){return url.startsWith("mock:")?{format:"module",source:mocks[url.slice(5)],shortCircuit:true}:next(url,c)}});
const {PATCH}=await import("../src/app/api/new-requirement/route.ts");h.deregister();
const change=(dimension,before,after)=>({dimension,before,after});
const patch=(id,...changes)=>PATCH(new Request("https://example.test",{method:"PATCH",body:JSON.stringify({id,changes})}));
test("update, clear and add only changed impact dimensions in one write",async()=>{
  const res=await patch("a",change("Tech","Original","Updated"),change("Cost","Before",""),change("Resource","","Review"));
  assert.equal(res.status,200);assert.deepEqual((await res.json()).assessments,{Tech:"Updated",Cost:"",Resource:"Review"});
  const [update,clear,append]=batches[0];assert.deepEqual(update.updateCells.start,{sheetId:750002,rowIndex:2,columnIndex:2});
  assert.equal(clear.updateCells.start.rowIndex,3);assert.deepEqual(clear.updateCells.rows[0].values,[{}]);
  assert.deepEqual(append.appendCells.rows[0].values.map(c=>c.userEnteredValue.stringValue),["a","Resource","Review"]);
});
test("save conclusion alone or with impacts atomically; reject stale and malformed changes",async()=>{
  rows[0][1][4]="Prior";
  const edit=(action,changes=[])=>PATCH(new Request("https://example.test",{method:"PATCH",body:JSON.stringify({id:"b",changes,action})}));
  const clear=await edit({before:"Prior",after:""});
  assert.equal(clear.status,200);assert.equal((await clear.json()).action,"");
  const [cell]=batches.at(-1);assert.deepEqual(cell.updateCells.start,{sheetId:750001,rowIndex:2,columnIndex:4});
  assert.deepEqual(cell.updateCells.rows[0].values,[{}]);
  const both=await edit({before:"Prior",after:"Follow up"},[change("Tech","Keep","Updated")]);
  assert.equal(both.status,200);assert.deepEqual(batches.at(-1).map(r=>r.updateCells.start.sheetId),[750001,750002]);
  const n=batches.length;assert.equal((await edit({before:"Older",after:"X"},[change("Tech","Keep","Updated")])).status,409);
  assert.equal((await edit({before:"Prior",after:"X"},[change("Tech","Older","Updated")])).status,409);
  assert.equal((await edit({before:"Prior",after:42})).status,400);assert.equal(batches.length,n);
});
test("reject stale data, unsupported edits, missing records and readers without writing",async()=>{
  const n=batches.length;assert.equal((await patch("a",change("Tech","Stale","X"))).status,409);
  assert.equal((await patch("a",change("status","","X"))).status,400);
  assert.equal((await patch("missing",change("Tech","","X"))).status,404);
  allowed=false;const before=reads;assert.equal((await patch("a",change("Tech","Original","X"))).status,403);
  assert.equal(reads,before);assert.equal(batches.length,n);
});
